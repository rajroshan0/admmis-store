import { NextResponse } from "next/server";
import { chatPhotoLink } from "@/lib/shopChatServer";
import { createClient } from "@/lib/supabase/server";

/** A photo from a chat. The database only finds it for the customer it was sent to, and for admins. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const missing = NextResponse.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return missing;
  const { data } = await (await createClient()).from("shop_chat_messages").select("photo").eq("id", id).maybeSingle();
  const link = data?.photo ? await chatPhotoLink(data.photo as string) : null;
  if (!link) return missing;
  return NextResponse.redirect(link, { status: 302, headers: { "Cache-Control": "private, max-age=1800" } });
}
