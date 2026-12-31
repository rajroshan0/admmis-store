import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin";
import { codesMissing } from "@/lib/itemCode";
import { absoluteUrl } from "@/lib/site";

interface Row {
  id: string;
  images: string[];
  name_en: string;
  slug: string;
  price: number;
  compare_at_price: number | null;
  is_active: boolean;
  categories: { name_en: string } | null;
  product_variants: { code?: string; size: string | null; color: string | null; stock: number }[];
}

/** What the Sheet shows of a product on the page "Change prices". The id finds the line again. */
export const priceLine = (p: Pick<Row, "id" | "name_en" | "categories" | "price" | "compare_at_price" | "is_active"> & { cost: number | null }) => [
  p.id, p.name_en, p.categories?.name_en ?? "", p.price, p.compare_at_price ?? "", p.cost ?? "", p.cost === null ? "" : p.price - p.cost, p.is_active ? "Yes" : "Hidden",
];

const HEADER = ["Code", "Product", "Category", "Size", "Colour", "Price", "Old price", "Stock", "On the website", "Link"];

/** Every product with its price, one line for each size and colour, and one line per product for the page where prices are changed. */
export async function productList(supabase: SupabaseClient) {
  // The codes are there after 011_item_codes.sql has been run.
  const { error } = await supabase.from("product_variants").select("code").limit(1);
  if (error && !codesMissing(error)) throw new Error(error.message);
  const products = await fetchAll<Row>((a, b) => supabase.from("products")
    .select(`id, images, name_en, slug, price, compare_at_price, is_active, categories(name_en), product_variants(${error ? "" : "code, "}size, color, stock)`)
    .order("name_en").order("id").range(a, b));
  const rows = products.flatMap((p) => {
    const old = p.compare_at_price && p.compare_at_price > p.price ? p.compare_at_price : "";
    // A product without any size or colour can't be bought, but its price is still on the list.
    const pieces = p.product_variants.length > 0 ? p.product_variants : [{ code: "", size: null, color: null, stock: 0 }];
    return [...pieces].sort((a, b) => (a.code ?? "").localeCompare(b.code ?? "", "en", { numeric: true })).map((v) => [
      v.code ?? "", p.name_en, p.categories?.name_en ?? "", v.size ?? "", v.color ?? "", p.price, old, v.stock,
      p.is_active ? "Yes" : "Hidden", p.is_active ? absoluteUrl(`/product/${p.slug}`) : "",
    ]);
  });
  const [costs, { data: categories, error: noCategories }] = await Promise.all([
    fetchAll<{ product_id: string; cost: number }>((a, b) => supabase.from("product_costs").select("product_id, cost").order("product_id").range(a, b)),
    supabase.from("categories").select("name_en").order("sort_order"),
  ]);
  if (noCategories) throw new Error(noCategories.message);
  const costOf = new Map(costs.map((c) => [c.product_id, c.cost]));
  return {
    header: HEADER,
    rows,
    prices: products.map((p) => priceLine({ ...p, cost: costOf.get(p.id) ?? null })),
    categories: (categories ?? []).map((c) => c.name_en as string),
  };
}
