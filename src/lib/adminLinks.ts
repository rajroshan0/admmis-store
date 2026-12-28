import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Linked } from "@/components/admin/LinkedTo";

/** Reads ?order= or ?product= from the address, so a new task or approval can point at it. */
export async function linkedFrom(supabase: SupabaseClient, sp: { order?: string; product?: string }): Promise<Linked> {
  const uuid = (v?: string) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
  const [order, product] = [uuid(sp.order), uuid(sp.product)];
  return {
    order: order ? (await supabase.from("orders").select("id, order_number").eq("id", order).maybeSingle()).data : null,
    product: product ? (await supabase.from("products").select("id, name_en").eq("id", product).maybeSingle()).data : null,
  };
}
