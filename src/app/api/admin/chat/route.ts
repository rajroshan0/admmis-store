import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { MAX_MESSAGE } from "@/lib/shopChat";
import { MAX_PHOTO, readChat, storeChatPhoto, tellCustomer } from "@/lib/shopChatServer";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function admin() {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return data?.role === "admin" ? supabase : null;
}

export async function GET(request: NextRequest) {
  const supabase = await admin();
  if (!supabase) return answer({ error: "signed_out" }, 401);
  const customer = z.string().uuid().safeParse(request.nextUrl.searchParams.get("customer"));
  const after = z.string().datetime({ offset: true }).safeParse(request.nextUrl.searchParams.get("after"));
  if (!customer.success) return answer({ error: "invalid" }, 400);
  const { messages, error } = await readChat(supabase, customer.data, after.success ? after.data : undefined);
  return error ? answer({ error: "failed" }, 503) : answer({ messages });
}

/** An answer with text, a photo, or both. */
export async function POST(request: NextRequest) {
  const supabase = await admin();
  if (!supabase) return answer({ error: "signed_out" }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO + 100_000) return answer({ error: "bad_photo" }, 413);
  const form = await request.formData().catch(() => null);
  const body = z.object({ customer: z.string().uuid(), key: z.string().uuid(), text: z.string().trim().max(MAX_MESSAGE) })
    .safeParse({ customer: form?.get("customer"), key: form?.get("key"), text: form?.get("text") ?? "" });
  const file = form?.get("photo");
  if (!body.success || (!body.data.text && !(file instanceof File))) return answer({ error: "invalid" }, 400);
  const { customer, key, text } = body.data;
  try {
    let photo: string | null = null;
    if (file instanceof File) {
      // Asked first, so no photo is stored for somebody who never wrote.
      const { data: chat } = await supabase.from("shop_chats").select("user_id").eq("user_id", customer).maybeSingle();
      if (!chat) return answer({ error: "invalid" }, 400);
      photo = await storeChatPhoto(customer, key, Buffer.from(await file.arrayBuffer()));
      if (!photo) return answer({ error: "bad_photo" }, 400);
    }
    const { data, error } = await supabase.rpc("answer_customer", { p_customer: customer, p_key: key, p_body: text, p_photo: photo });
    if (error) throw new Error(error.message);
    if ((data as { email: boolean }).email) tellCustomer(customer, key);
    return answer({ ok: true });
  } catch (error) {
    console.error("Chat answer not saved:", (error as Error)?.message);
    return answer({ error: "failed" }, 503);
  }
}
