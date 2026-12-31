import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { MAX_MESSAGE } from "@/lib/shopChat";
import { chatMissing, dropChatPhoto, MAX_PHOTO, readChat, storeChatPhoto, tellShop } from "@/lib/shopChatServer";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const askSchema = z.object({ key: z.string().uuid(), text: z.string().trim().max(MAX_MESSAGE), product: z.string().uuid().nullish() });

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

/** A question with text, a photo, or both. */
export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return answer({ error: "signed_out" }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO + 100_000) return answer({ error: "bad_photo" }, 413);
  const form = await request.formData().catch(() => null);
  const body = askSchema.safeParse({ key: form?.get("key"), text: form?.get("text") ?? "", product: form?.get("product") });
  const file = form?.get("photo");
  if (!body.success || (!body.data.text && !(file instanceof File))) return answer({ error: "invalid" }, 400);
  const { key, text, product } = body.data;
  const supabase = await createClient();

  let photo: string | null = null;
  if (file instanceof File) {
    // Asked before the photo is stored: is there room for one more, and is this message new?
    const since = new Date(Date.now() - 600_000).toISOString();
    const [{ count }, { data: known }] = await Promise.all([
      supabase.from("shop_chat_messages").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("from_shop", false).gt("created_at", since),
      supabase.from("shop_chat_messages").select("id").eq("id", key).eq("user_id", user.id).eq("from_shop", false).maybeSingle(),
    ]);
    if (known) return answer({ ok: true });
    if ((count ?? 0) >= 15) return answer({ error: "too_many" }, 429);
    try {
      photo = await storeChatPhoto(user.id, key, Buffer.from(await file.arrayBuffer()));
    } catch (error) {
      console.error("Customer photo not stored:", (error as Error)?.message);
      return answer({ error: "failed" }, 503);
    }
    if (!photo) return answer({ error: "bad_photo" }, 400);
  }

  const { data: isNew, error } = await supabase.rpc("ask_shop", { p_key: key, p_body: text, p_product: product ?? null, ...(photo && { p_photo: photo }) });
  if (error) {
    // Only when the database surely said no. After a lost answer the message may exist, and it needs its photo.
    if (photo && (error.code === "P0001" || chatMissing(error))) await dropChatPhoto(photo);
    if (error.message.includes("too_many")) return answer({ error: "too_many" }, 429);
    if (chatMissing(error)) return answer({ error: "closed" }, 503);
    if (error.code !== "P0001") console.error("Question not saved:", error.message);
    return answer({ error: "failed" }, error.code === "P0001" ? 400 : 503);
  }
  if (isNew) tellShop(user.id, key);
  return answer({ ok: true });
}
