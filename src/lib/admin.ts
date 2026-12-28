import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TeamMember } from "@/lib/adminShared";

type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/** Supabase returns at most 1,000 rows at a time; this reads every page. The query must have a fixed order. */
export async function fetchAll<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return rows;
  }
}

/** Everyone with admin access. */
export async function getTeam(supabase: SupabaseClient): Promise<TeamMember[]> {
  const { data } = await supabase.from("profiles").select("id, full_name, phone").eq("role", "admin").order("created_at");
  return (data ?? []).map((p, i) => ({ id: p.id, name: p.full_name?.trim() || p.phone?.trim() || `Admin ${i + 1}` }));
}

/** What you pay for each product. Empty until the database file has been run. */
export async function getCosts(supabase: SupabaseClient): Promise<Map<string, number>> {
  const { data } = await supabase.from("product_costs").select("product_id, cost").limit(1000);
  return new Map((data ?? []).map((c) => [c.product_id as string, c.cost as number]));
}
