import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin";
import { isSale } from "@/lib/adminShared";
import { moneyBack, type GoodsReturn } from "@/lib/returns";
import { returnsSince } from "@/lib/returnsServer";
import { salesMissing, type ShopSale } from "@/lib/sell";
import type { Order } from "@/shared/types";

export type Place = "online" | "shop";
export const readPlace = (text: unknown): Place | null => (text === "online" || text === "shop" ? text : null);

/** One website order or one sale in the shop, in the same shape. */
export interface AnySale {
  place: Place;
  /** False for cancelled and refunded ones, and for eSewa orders that were never paid. */
  counts: boolean;
  cancelled: boolean;
  created_at: string;
  subtotal: number;
  discount: number;
  /** What the customer paid at first. */
  paid: number;
  /** Given back later. Less than 0 when an exchange cost more. */
  back: number;
  /** What it adds to the report: paid less given back, or 0 when it doesn't count. */
  amount: number;
  items: { product_id?: string | null; name: string; size: string | null; color: string | null; unit_price: number; quantity: number }[];
  returns: GoodsReturn[];
  order?: Order;
  sale?: ShopSale;
}

/** Everything sold since a moment, on the website and in the shop, oldest first. What came back belongs to the sale it came from. */
export async function allSales(supabase: SupabaseClient, from: Date, place: Place | null): Promise<AnySale[]> {
  const since = from.toISOString();
  const [orders, orderReturns, sales, saleReturns] = await Promise.all([
    place === "shop" ? [] : fetchAll<Order>((a, b) => supabase.from("orders").select("*, order_items(product_id, name, size, color, quantity, unit_price)")
      .gte("created_at", since).order("created_at").order("id").range(a, b)),
    place === "shop" ? [] : returnsSince(supabase, from, "order_id"),
    place === "online" ? [] : shopSales(supabase, since),
    place === "online" ? [] : returnsSince(supabase, from, "sale_id"),
  ]);
  const returnsOf = new Map<string, GoodsReturn[]>();
  for (const r of [...orderReturns, ...saleReturns]) {
    const id = (r.order_id ?? r.sale_id)!;
    returnsOf.set(id, [...(returnsOf.get(id) ?? []), r]);
  }
  const make = (s: Order | ShopSale, rest: Pick<AnySale, "place" | "counts" | "cancelled" | "items" | "order" | "sale">): AnySale => {
    const returns = returnsOf.get(s.id) ?? [], back = moneyBack(returns);
    return { ...rest, created_at: s.created_at, subtotal: s.subtotal, discount: s.discount, paid: s.total, back, amount: rest.counts ? s.total - back : 0, returns };
  };
  return [
    ...orders.map((o) => make(o, { place: "online", counts: isSale(o), cancelled: o.status === "cancelled", items: o.order_items ?? [], order: o })),
    ...sales.map((s) => make(s, { place: "shop", counts: !s.cancelled_at, cancelled: Boolean(s.cancelled_at), items: s.shop_sale_items, sale: s })),
  ].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** None until 012_shop_sales.sql has been run. */
async function shopSales(supabase: SupabaseClient, since: string): Promise<ShopSale[]> {
  const { error } = await supabase.from("shop_sales").select("id").limit(1);
  if (error && salesMissing(error)) return [];
  return fetchAll<ShopSale>((a, b) => supabase.from("shop_sales")
    .select("id, sale_number, seller_name, payment_method, subtotal, discount, total, cancelled_at, created_at, shop_sale_items(product_id, name, size, color, unit_price, quantity)")
    .gte("created_at", since).order("created_at").order("id").range(a, b));
}
