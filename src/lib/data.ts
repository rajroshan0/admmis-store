import "server-only";
import { unstable_cache } from "next/cache";
import { createClient as createPublicClient, type SupabaseClient } from "@supabase/supabase-js";
import { esewaReady } from "@/lib/esewa";
import { createClient } from "@/lib/supabase/server";
import type { Category, Product, StoreSettings } from "@/shared/types";

const PRODUCT_SELECT =
  "*, product_variants(id, product_id, size, color, stock), categories(id, slug, name_en, name_ne)";

export const DEFAULT_SETTINGS: StoreSettings = {
  shipping_fee: 150,
  free_shipping_over: 5000,
  cod_enabled: true,
  esewa_enabled: true,
};

export async function getSettings(client?: SupabaseClient): Promise<StoreSettings> {
  const supabase = client ?? (await createClient());
  const { data } = await supabase
    .from("store_settings")
    .select("shipping_fee, free_shipping_over, cod_enabled, esewa_enabled")
    .eq("id", 1)
    .maybeSingle();
  const settings = data ?? DEFAULT_SETTINGS;
  return { ...settings, esewa_enabled: settings.esewa_enabled && esewaReady() };
}

export async function getCategories(client?: SupabaseClient): Promise<Category[]> {
  const supabase = client ?? (await createClient());
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export type ProductSort = "new" | "price_asc" | "price_desc";

export interface ProductQuery {
  q?: string;
  categorySlug?: string;
  sort?: ProductSort;
  featured?: boolean;
  limit?: number;
  excludeId?: string;
  categoryId?: string;
}

/** Strip characters that have meaning inside a PostgREST filter string. */
function sanitizeSearch(q: string): string {
  return q.replace(/[%,()*\\:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

export async function getProducts(opts: ProductQuery = {}, client?: SupabaseClient): Promise<Product[]> {
  const supabase = client ?? (await createClient());
  let query = supabase.from("products").select(PRODUCT_SELECT).eq("is_active", true);

  let categoryId = opts.categoryId;
  if (opts.categorySlug) {
    const { data: cat } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", opts.categorySlug)
      .maybeSingle();
    if (!cat) return [];
    categoryId = cat.id;
  }
  if (categoryId) query = query.eq("category_id", categoryId);
  if (opts.featured) query = query.eq("is_featured", true);
  if (opts.excludeId) query = query.neq("id", opts.excludeId);

  const q = opts.q ? sanitizeSearch(opts.q) : "";
  if (q) {
    query = query.or(
      `name_en.ilike.%${q}%,name_ne.ilike.%${q}%,description_en.ilike.%${q}%`,
    );
  }

  switch (opts.sort) {
    case "price_asc":
      query = query.order("price", { ascending: true });
      break;
    case "price_desc":
      query = query.order("price", { ascending: false });
      break;
    default:
      query = query.order("created_at", { ascending: false });
  }
  if (opts.limit) query = query.limit(opts.limit);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return withRatings((data ?? []) as unknown as Product[]);
}

const createVisitor = () =>
  createPublicClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** Stars per product from the reviews shown in the shop, remembered for a minute. */
const getRatings = unstable_cache(
  async () => {
    const visitor = createVisitor();
    const sums: Record<string, { stars: number; count: number }> = {};
    const page = 1000;
    for (let from = 0; ; from += page) {
      const { data, error } = await visitor.from("reviews").select("product_id, rating").eq("status", "shown")
        .order("id").range(from, from + page - 1);
      // Cards simply have no stars when reviews can't be read.
      if (error) return sums;
      for (const r of data) {
        const sum = (sums[r.product_id] ??= { stars: 0, count: 0 });
        sum.stars += r.rating;
        sum.count += 1;
      }
      if (data.length < page) return sums;
    }
  },
  ["ratings"],
  { revalidate: 60 },
);

export async function withRatings(products: Product[]): Promise<Product[]> {
  const ratings = await getRatings();
  return products.map((p) => {
    const sum = ratings[p.id];
    return sum ? { ...p, rating: { average: Math.round((sum.stars / sum.count) * 10) / 10, count: sum.count } } : p;
  });
}

/**
 * Everything the home page shows, remembered for a minute so visitors don't wait for the database.
 * It reads as a signed-out visitor, so nothing private can end up in the shared copy.
 */
export const getHomeData = unstable_cache(
  async () => {
    const visitor = createVisitor();
    const [categories, featured, newest, settings] = await Promise.all([
      getCategories(visitor),
      getProducts({ featured: true, limit: 12 }, visitor),
      getProducts({ sort: "new", limit: 40 }, visitor),
      getSettings(visitor),
    ]);
    return { categories, featured, newest, settings };
  },
  ["home"],
  { revalidate: 60 },
);

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as Product) ?? null;
}

export function totalStock(p: Pick<Product, "product_variants">): number {
  return (p.product_variants ?? []).reduce((sum, v) => sum + v.stock, 0);
}
