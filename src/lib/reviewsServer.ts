import "server-only";
import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { createVisitor, withRatings } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { REVIEW_COLUMNS, type Review } from "@/lib/reviews";
import type { Product } from "@/shared/types";

export interface ProductReviews {
  shown: Review[];
  /** The signed-in customer's own review, shown or not. */
  mine: Review | null;
  canReview: boolean;
  liked: string[];
  userId: string | null;
  /** True for admins while migrations/007_favourites_reviews.sql has not been run. */
  setupNote: boolean;
}

/** What everybody may read, remembered for a minute. */
const getShownReviews = unstable_cache(
  async (productId: string): Promise<Review[]> => {
    const { data, error } = await createVisitor().from("reviews").select(REVIEW_COLUMNS).eq("product_id", productId).eq("status", "shown")
      .order("like_count", { ascending: false }).order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error(error.message);
    return data as Review[];
  },
  ["shown-reviews"],
  { revalidate: 60 },
);

export async function getReviews(productId: string): Promise<ProductReviews> {
  // Visitors who are not signed in don't wait for the database. Customers always see their own review and likes at once.
  if (!(await cookies()).getAll().some((c) => /^sb-.+-auth-token/.test(c.name))) {
    const shown = await getShownReviews(productId).catch(() => []);
    return { shown, mine: null, canReview: false, liked: [], userId: null, setupNote: false };
  }
  const supabase = await createClient();
  const [user, { data, error }] = await Promise.all([
    getSessionUser(),
    supabase.from("reviews").select(REVIEW_COLUMNS).eq("product_id", productId).eq("status", "shown")
      .order("like_count", { ascending: false }).order("created_at", { ascending: false }).limit(100),
  ]);
  const shown = (data ?? []) as Review[];
  const none = { shown, mine: null, canReview: false, liked: [], userId: user?.id ?? null, setupNote: false };
  if (!user) return none;
  if (error) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    return { ...none, setupNote: profile?.role === "admin" && ["PGRST205", "42P01"].includes(error.code) };
  }
  const [{ data: mine }, { data: bought }, { data: likes }] = await Promise.all([
    supabase.from("reviews").select(REVIEW_COLUMNS).eq("product_id", productId).eq("user_id", user.id).maybeSingle(),
    supabase.rpc("has_bought", { p_product: productId }),
    shown.length > 0
      ? supabase.from("review_likes").select("review_id").eq("user_id", user.id).in("review_id", shown.map((r) => r.id))
      : Promise.resolve({ data: [] as { review_id: string }[] }),
  ]);
  return { shown, mine: mine as Review | null, canReview: bought === true, liked: (likes ?? []).map((l) => l.review_id), userId: user.id, setupNote: false };
}

/** The customer's favourites, newest first. */
export async function getFavourites(userId: string): Promise<Product[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("favourites")
    .select("created_at, products(*, product_variants(id, product_id, size, color, stock), categories(id, slug, name_en, name_ne))")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(200);
  if (error) return [];
  return withRatings((data as unknown as { products: Product | null }[]).flatMap((f) => (f.products?.is_active ? [f.products] : [])));
}
