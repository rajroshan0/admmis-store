import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { SHOP_TAG } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

/** Called after an admin or a seller changed a product, price or stock, so customers see it at once. */
export async function POST() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "not_allowed" }, { status: 401 });
  const supabase = await createClient();
  const [{ data: profile }, { data: staff }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase.from("shop_staff").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  if (profile?.role !== "admin" && !staff) return NextResponse.json({ error: "not_allowed" }, { status: 403 });
  revalidateTag(SHOP_TAG);
  return NextResponse.json({ ok: true });
}
