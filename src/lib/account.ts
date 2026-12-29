import "server-only";
import { STYLES } from "@/lib/aiFashion";
import { WHO, type ProfileDetails, type StylePreferences } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { getProducts, totalStock } from "@/lib/data";
import type { OrderItem, OrderStatus, PaymentStatus, Product } from "@/shared/types";

export const PROFILE_BUCKET = "profile-images";

export interface Address {
  address: string;
  city: string;
  district: string;
}

export interface Account extends Address {
  name: string;
  phone: string;
  avatarPath: string | null;
  avatarUrl: string | null;
  /** False until migrations/005_account_profile.sql has been run: photo and address can't be saved yet. */
  canSaveAll: boolean;
}

/** The signed-in customer's saved details. An empty address falls back to their latest order. */
export async function getAccount(userId: string): Promise<Account> {
  const supabase = await createClient();
  const [{ data: profile }, { data: lastOrder }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase.from("orders").select("shipping_address, shipping_city, shipping_district")
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const saved = profile?.address || profile?.city;
  const avatarPath: string | null = profile?.avatar_path ?? null;
  const signed = avatarPath ? await supabase.storage.from(PROFILE_BUCKET).createSignedUrl(avatarPath, 3600) : null;
  return {
    name: profile?.full_name ?? "",
    phone: profile?.phone ?? "",
    address: (saved ? profile?.address : lastOrder?.shipping_address) ?? "",
    city: (saved ? profile?.city : lastOrder?.shipping_city) ?? "",
    district: (saved ? profile?.district : lastOrder?.shipping_district) ?? "",
    avatarPath,
    avatarUrl: signed?.data?.signedUrl ?? null,
    canSaveAll: !!profile && "avatar_path" in profile && "address" in profile,
  };
}

/** Null until migrations/010_profile_page.sql has been run: the page then leaves these parts out. */
export async function getProfileDetails(userId: string): Promise<ProfileDetails | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profile_details").select("*").eq("user_id", userId).maybeSingle();
  if (error) return null;
  const coverPath: string | null = data?.cover_path ?? null;
  const signed = coverPath ? await supabase.storage.from(PROFILE_BUCKET).createSignedUrl(coverPath, 3600) : null;
  return {
    coverPath,
    coverUrl: signed?.data?.signedUrl ?? null,
    username: data?.username ?? "",
    about: data?.about ?? "",
    birthDate: data?.birth_date ?? "",
    styles: STYLES.filter((s) => data?.styles?.includes(s)),
    shoppingFor: data?.shopping_for ?? null,
    personalize: data?.personalize ?? true,
  };
}

/** What AI Fashion may know about the customer's taste. Null when they said no, or chose nothing. */
export async function getStylePreferences(userId: string): Promise<StylePreferences | null> {
  const details = await getProfileDetails(userId);
  if (!details?.personalize || (details.styles.length === 0 && !details.shoppingFor)) return null;
  return { styles: details.styles, who: details.shoppingFor ? WHO[details.shoppingFor] : null };
}

export interface Purchase extends OrderItem {
  orderNumber: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  date: string;
  /** Null when the product is no longer sold. */
  product: { slug: string; images: string[]; category_id: string | null } | null;
}

/** Everything the customer has ordered, newest first. Cancelled orders are left out. */
export async function getPurchases(userId: string): Promise<Purchase[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .select("order_number, status, payment_status, created_at, order_items(*, products(slug, images, category_id))")
    .eq("user_id", userId)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  const orders = data as unknown as {
    order_number: number;
    status: OrderStatus;
    payment_status: PaymentStatus;
    created_at: string;
    order_items: (OrderItem & { products: Purchase["product"] })[];
  }[];
  return orders.flatMap((o) =>
    o.order_items.map(({ products, ...item }) => ({
      ...item,
      orderNumber: o.order_number,
      status: o.status,
      payment_status: o.payment_status,
      date: o.created_at,
      product: products,
    })),
  );
}

/** New products in stock that they don't own yet; categories they have bought from come first. */
export async function getRecommendations(purchases: Purchase[], limit = 4): Promise<Product[]> {
  const owned = new Set(purchases.map((p) => p.product_id));
  const liked = new Set(purchases.flatMap((p) => p.product?.category_id ?? []));
  const score = (p: Product) => (p.images.length > 0 ? 2 : 0) + (p.category_id && liked.has(p.category_id) ? 1 : 0);
  const newest = await getProducts({ sort: "new", limit: 40 });
  return newest
    .filter((p) => !owned.has(p.id) && totalStock(p) > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
}
