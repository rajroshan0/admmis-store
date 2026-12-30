import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin";
import { RETURN_COLUMNS, returnsMissing, type GoodsReturn } from "@/lib/returns";

/** Every return from a moment on, of website orders or of shop sales. None until 013_returns.sql has been run. */
export async function returnsSince(supabase: SupabaseClient, from: Date, of: "order_id" | "sale_id", until?: Date): Promise<GoodsReturn[]> {
  const { error } = await supabase.from("goods_returns").select("id").limit(1);
  if (error && returnsMissing(error)) return [];
  return fetchAll<GoodsReturn>((a, b) => {
    const query = supabase.from("goods_returns").select(RETURN_COLUMNS).not(of, "is", null).is("undone_at", null).gte("created_at", from.toISOString());
    return (until ? query.lt("created_at", until.toISOString()) : query).order("created_at").order("id").range(a, b);
  });
}
