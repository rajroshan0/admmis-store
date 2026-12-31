import "server-only";
import { cache } from "react";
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

/** Everything remembered under this name is read again after a price, product or stock was changed. See api/shop/refresh. */
export const SHOP_TAG = "products";

export const createVisitor = () =>
  createPublicClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export const getCategories = unstable_cache(
  async (): Promise<Category[]> => {
    const { data, error } = await createVisitor().from("categories").select("*").order("sort_order", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  },
  ["categories"],
  { revalidate: 60, tags: [SHOP_TAG] },
);

/**
 * All products customers can see, newest first, remembered for a minute so pages don't wait for the database.
 * It reads as a signed-out visitor, so nothing private can end up in the shared copy. Orders and shop sales never use it:
 * the database checks price and stock again.
 */
const getCatalog = cache(unstable_cache(
  async (): Promise<Product[]> => {
    const visitor = createVisitor();
    const all: Product[] = [];
    const page = 500;
    for (let from = 0; ; from += page) {
      const { data, error } = await visitor.from("products").select(PRODUCT_SELECT).eq("is_active", true)
        .order("created_at", { ascending: false }).order("id").range(from, from + page - 1);
      if (error) throw new Error(error.message);
      all.push(...((data ?? []) as unknown as Product[]));
      if ((data ?? []).length < page) return all;
    }
  },
  ["catalog"],
  { revalidate: 60, tags: [SHOP_TAG] },
));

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

export async function getProducts(opts: ProductQuery = {}): Promise<Product[]> {
  const q = (opts.q ?? "").replace(/\s+/g, " ").trim().slice(0, 60).toLowerCase();
  const found = (await getCatalog()).filter((p) =>
    (!opts.categorySlug || p.categories?.slug === opts.categorySlug)
    && (!opts.categoryId || p.category_id === opts.categoryId)
    && (!opts.featured || p.is_featured)
    && p.id !== opts.excludeId
    && (!q || [p.name_en, p.name_ne, p.description_en].some((text) => text?.toLowerCase().includes(q))));
  if (opts.sort === "price_asc") found.sort((a, b) => a.price - b.price);
  if (opts.sort === "price_desc") found.sort((a, b) => b.price - a.price);
  return withRatings(opts.limit ? found.slice(0, opts.limit) : found);
}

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

/** Everything the home page shows. */
export async function getHomeData() {
  const [categories, featured, newest, catalog] = await Promise.all([
    getCategories(),
    getProducts({ featured: true, limit: 12 }),
    getProducts({ sort: "new", limit: 40 }),
    getCatalog(),
  ]);
  // Chosen for the models in the admin area, however old they are.
  return { categories, featured, newest, front: catalog.filter((p) => p.landing_order) };
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  return (await getCatalog()).find((p) => p.slug === slug) ?? null;
}

export function totalStock(p: Pick<Product, "product_variants">): number {
  return (p.product_variants ?? []).reduce((sum, v) => sum + v.stock, 0);
}
