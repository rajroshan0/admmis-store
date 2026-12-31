import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { MAX_MESSAGE } from "@/lib/shopChat";
import { chatMissing, readChat, tellShop } from "@/lib/shopChatServer";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const askSchema = z.object({ key: z.string().uuid(), text: z.string().trim().min(1).max(MAX_MESSAGE), product: z.string().uuid().nullish() });

/** The customer's own chat. Reading it also notes that they have seen the answers. */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return answer({ error: "signed_out" }, 401);
  const after = z.string().datetime({ offset: true }).safeParse(request.nextUrl.searchParams.get("after"));
  const supabase = await createClient();
  const { messages, error } = await readChat(supabase, user.id, after.success ? after.data : undefined);
  if (error) return answer({ error: chatMissing(error) ? "closed" : "failed" }, 503);
  await supabase.rpc("chat_seen");
  return answer({ messages });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return answer({ error: "signed_out" }, 401);
  const body = askSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return answer({ error: "invalid" }, 400);
  const supabase = await createClient();
  const { data: isNew, error } = await supabase.rpc("ask_shop", { p_key: body.data.key, p_body: body.data.text, p_product: body.data.product ?? null });
  if (error) {
    if (error.message.includes("too_many")) return answer({ error: "too_many" }, 429);
    if (chatMissing(error)) return answer({ error: "closed" }, 503);
    if (error.code !== "P0001") console.error("Question not saved:", error.message);
    return answer({ error: "failed" }, error.code === "P0001" ? 400 : 503);
  }
  if (isNew) tellShop(user.id, body.data.key);
  return answer({ ok: true });
}
