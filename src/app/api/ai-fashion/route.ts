import { NextResponse } from "next/server";
import { z } from "zod";
import { getStylePreferences } from "@/lib/account";
import { MAX_QUESTION, STYLES, type StylistMessage } from "@/lib/aiFashion";
import { aiFashionLimits, askStylist, isAiFashionEnabled, lookQuestion, showAnswer, storedAnswer, type Turn } from "@/lib/aiFashionServer";
import { getProducts } from "@/lib/data";
import { getLang } from "@/lib/lang";
import { getUserForRequest, quotaDayInKathmandu } from "@/lib/personalTryonServer";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const words = z.string().trim().max(MAX_QUESTION);
const requestSchema = z.union([
  z.object({ kind: z.literal("chat"), question: words.min(2) }),
  z.object({
    kind: z.literal("look"),
    who: z.enum(["woman", "man", "couple"]),
    styles: z.array(z.enum(STYLES)).max(STYLES.length),
    budget: z.number().int().min(100).max(1_000_000).nullable(),
    text: words,
  }),
]);

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Today's chat and what is left of the daily allowance. */
export async function GET() {
  if (!isAiFashionEnabled()) return refuse("feature_not_enabled", 503);
  const user = await getUserForRequest();
  if (!user) return refuse("not_authenticated", 401);
  const { data, error } = await createAdminClient().from("ai_fashion_messages")
    .select("id,kind,question,answer,status,created_at").eq("user_id", user.id).eq("quota_day", quotaDayInKathmandu())
    .order("created_at", { ascending: true });
  if (error) return refuse("unavailable", 503);

  const fresh = Date.now() - 3 * 60 * 1000;
  const used = (kind: string) => data.filter((m) =>
    m.kind === kind && (m.status === "done" || (m.status === "reserved" && new Date(m.created_at).getTime() > fresh))).length;
  const limits = aiFashionLimits();
  const answered = data.flatMap((m) => {
    const answer = m.kind === "chat" && m.status === "done" && m.question ? storedAnswer.safeParse(m.answer) : null;
    return answer?.success ? [{ id: m.id as string, question: m.question as string, answer: answer.data }] : [];
  });
  const products = answered.some((m) => m.answer.items.length > 0) ? await getProducts() : [];
  const messages: StylistMessage[] = answered.map((m) => ({ ...m, answer: showAnswer(m.answer, products) }));
  return NextResponse.json({
    messages,
    chat: { left: Math.max(0, limits.chat - used("chat")), limit: limits.chat },
    look: { left: Math.max(0, limits.look - used("look")), limit: limits.look },
  });
}

export async function POST(request: Request) {
  if (!isAiFashionEnabled()) return refuse("feature_not_enabled", 503);
  const user = await getUserForRequest();
  if (!user) return refuse("not_authenticated", 401);
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse("invalid_request", 400);
  const input = parsed.data;
  const look = input.kind === "look" ? input : undefined;
  const question = input.kind === "look" ? lookQuestion(input) : input.question;

  const admin = createAdminClient();
  const day = quotaDayInKathmandu();
  const limits = aiFashionLimits();
  const { data: place, error } = await admin.rpc("reserve_ai_fashion", {
    p_user_id: user.id, p_kind: input.kind, p_question: question, p_quota_day: day,
    p_user_limit: limits[input.kind], p_global_limit: limits.shop,
  });
  if (error || !place) {
    console.error("AI Fashion not started", { reason: error?.code });
    return refuse("unavailable", 503);
  }
  if (place.error) return refuse(place.error, 429);

  try {
    // "Create my look" already sends the choices made in its form.
    const taste = look ? null : await getStylePreferences(user.id);
    const history = input.kind === "chat" ? await recentTurns(user.id, day) : [];
    const { stored, answer } = await askStylist({ question, history, lang: await getLang(), look, taste });
    const { error: saveError } = await admin.from("ai_fashion_messages").update({ status: "done", answer: stored })
      .eq("id", place.id).eq("user_id", user.id);
    if (saveError) throw new Error("save_failed");
    return NextResponse.json({ message: { id: place.id, question, answer }, left: place.remaining });
  } catch (reason) {
    await admin.from("ai_fashion_messages").update({ status: "failed" }).eq("id", place.id).eq("user_id", user.id);
    // Only a short code: never the customer's words or the provider's answer.
    const code = reason instanceof Error && /^[a-z0-9_]{3,48}$/.test(reason.message) ? reason.message : "failed";
    console.error("AI Fashion answer failed", { reason: code });
    return refuse("no_answer", 502);
  }
}

/** Clears the words of the customer's chat. The daily count stays. */
export async function DELETE() {
  if (!isAiFashionEnabled()) return refuse("feature_not_enabled", 503);
  const user = await getUserForRequest();
  if (!user) return refuse("not_authenticated", 401);
  const { error } = await createAdminClient().from("ai_fashion_messages")
    .update({ question: null, answer: null }).eq("user_id", user.id).neq("status", "reserved");
  return error ? refuse("unavailable", 503) : NextResponse.json({ deleted: true });
}

/** The last few answers, so "show me that in blue" makes sense. */
async function recentTurns(userId: string, day: string): Promise<Turn[]> {
  const { data } = await createAdminClient().from("ai_fashion_messages").select("question,answer")
    .eq("user_id", userId).eq("quota_day", day).eq("kind", "chat").eq("status", "done")
    .order("created_at", { ascending: false }).limit(3);
  return (data ?? []).reverse().flatMap((m) => {
    const answer = storedAnswer.safeParse(m.answer);
    return m.question && answer.success ? [{ question: m.question as string, reply: answer.data.reply }] : [];
  });
}
