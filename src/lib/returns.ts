/** Returns and exchanges, for website orders and shop sales. Used in the browser and on the server. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { salesMissing, type ShopPayment } from "@/lib/sell";

export interface ReturnItem {
  id: string;
  /** "back" came from the customer, "out" was given instead. */
  direction: "back" | "out";
  line_id: string | null;
  product_id: string | null;
  name: string;
  size: string | null;
  color: string | null;
  quantity: number;
  /** For all pieces together, after the discount. */
  amount: number;
}

export interface GoodsReturn {
  id: string;
  sale_id: string | null;
  order_id: string | null;
  restocked: boolean;
  delivery: number;
  /** More than 0: given back to the customer. Less than 0: the customer paid this much more. */
  money: number;
  money_method: ShopPayment | null;
  created_at: string;
  goods_return_items: ReturnItem[];
}

export const RETURN_COLUMNS =
  "id, sale_id, order_id, restocked, delivery, money, money_method, created_at, goods_return_items(id, direction, line_id, product_id, name, size, color, quantity, amount)";

/** True until 013_returns.sql has been run. Supabase may name the missing link between the two tables instead. */
export const returnsMissing = (error: { code?: string } | null) => salesMissing(error) || error?.code === "PGRST200";

/** The returns of one sale or order, oldest first. `missing` until 013_returns.sql has been run. */
export async function returnsOf(supabase: SupabaseClient, of: { sale_id: string } | { order_id: string }): Promise<{ list: GoodsReturn[]; missing: boolean }> {
  const [column, id] = Object.entries(of)[0];
  const { data, error } = await supabase.from("goods_returns").select(RETURN_COLUMNS).eq(column, id).is("undone_at", null).order("created_at");
  if (error && !returnsMissing(error)) throw new Error(error.message);
  return { list: (data ?? []) as unknown as GoodsReturn[], missing: Boolean(error) };
}

export const moneyBack = (list: Pick<GoodsReturn, "money">[]) => list.reduce((sum, r) => sum + r.money, 0);

/** How many pieces of one line the customer still has. */
export const piecesLeft = (list: GoodsReturn[], line: { id: string; quantity: number }) =>
  line.quantity - list.flatMap((r) => r.goods_return_items).filter((i) => i.direction === "back" && i.line_id === line.id).reduce((n, i) => n + i.quantity, 0);

/** A piece that can be given instead. */
export interface Piece {
  code: string;
  name: string;
  size: string | null;
  color: string | null;
  stock: number;
}

/** Other sizes and colours of the products that were bought. */
export async function otherPieces(supabase: SupabaseClient, productIds: (string | null | undefined)[]): Promise<Piece[]> {
  const ids = [...new Set(productIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return [];
  const { data } = await supabase.from("product_variants").select("code, size, color, stock, products!inner(name_en)").in("product_id", ids).gt("stock", 0).order("code");
  return (data ?? []).map((v) => ({ code: v.code, size: v.size, color: v.color, stock: v.stock, name: (v.products as unknown as { name_en: string }).name_en }));
}
