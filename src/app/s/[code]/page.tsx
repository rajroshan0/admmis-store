import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { readCode } from "@/lib/itemCode";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Opens when a price label is scanned: the item's shop page for customers, the Sell page for staff, and the details for admins. */
export default async function LabelPage({ params }: { params: Promise<{ code: string }> }) {
  const code = readCode((await params).code);
  if (!code) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const [{ data: profile }, { data: staff }] = await Promise.all([
      supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
      supabase.from("shop_staff").select("user_id").eq("user_id", user.id).maybeSingle(),
    ]);
    if (profile?.role === "admin") redirect(`/admin/scan?code=${code}`);
    if (staff) redirect(`/sell?add=${code}`);
  }
  const { data } = await supabase.from("product_variants").select("color, products!inner(slug, is_active)")
    .eq("code", code).eq("products.is_active", true).maybeSingle();
  const item = data as unknown as { color: string | null; products: { slug: string } } | null;
  if (!item?.products) notFound();
  redirect(`/product/${item.products.slug}${item.color ? `?color=${encodeURIComponent(item.color)}` : ""}`);
}
