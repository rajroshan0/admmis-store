import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin";

/** The sizes and colours already used in the shop, most used first, so nobody types them again. */
export async function getUsedOptions(supabase: SupabaseClient) {
  const rows = await fetchAll<{ size: string | null; color: string | null }>((a, b) =>
    supabase.from("product_variants").select("size, color").order("id").range(a, b));
  const ranked = (words: (string | null)[]) => {
    const counts = new Map<string, { word: string; n: number }>();
    for (const word of words.flatMap((w) => w?.trim() || [])) {
      const seen = counts.get(word.toLowerCase());
      counts.set(word.toLowerCase(), { word: seen?.word ?? word, n: (seen?.n ?? 0) + 1 });
    }
    return [...counts.values()].sort((a, b) => b.n - a.n).map((c) => c.word);
  };
  return { sizes: ranked(rows.map((r) => r.size)), colors: ranked(rows.map((r) => r.color)) };
}
