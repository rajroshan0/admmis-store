/** Selling in the physical shop. Used in the browser and on the server. */
import { isValidNepalMobile } from "@/shared/format";

export const PAYMENTS = ["cash", "esewa", "card", "other"] as const;
export type ShopPayment = (typeof PAYMENTS)[number];

export interface ShopItem {
  code: string;
  name: string;
  size: string | null;
  color: string | null;
  price: number;
  old_price: number | null;
  stock: number;
  image: string | null;
}

export interface ShopSaleItem {
  id: string;
  product_id?: string | null;
  code: string;
  name: string;
  size: string | null;
  color: string | null;
  unit_price: number;
  quantity: number;
}

export interface ShopSale {
  id: string;
  sale_number: number;
  receipt_key: string;
  sold_by: string | null;
  seller_name: string;
  payment_method: ShopPayment;
  subtotal: number;
  discount: number;
  total: number;
  cancelled_at: string | null;
  created_at: string;
  shop_sale_items: ShopSaleItem[];
}

export const SALE_COLUMNS =
  "id, sale_number, receipt_key, sold_by, seller_name, payment_method, subtotal, discount, total, cancelled_at, created_at, shop_sale_items(id, product_id, code, name, size, color, unit_price, quantity)";

/** Rupees off, from "200" or "10" percent. Null when it is not a whole number or more than the sale. */
export function discountOf(text: string, unit: "rs" | "percent", subtotal: number): number | null {
  if (!text.trim()) return 0;
  if (!/^\d{1,8}$/.test(text.trim())) return null;
  const n = Number(text);
  const off = unit === "percent" ? (n > 100 ? null : Math.floor((subtotal * n) / 100)) : n;
  return off === null || off > subtotal ? null : off;
}

/** The number WhatsApp needs: Nepali mobiles as they are, other countries with a + in front. */
export function whatsappNumber(input: string): string | null {
  if (isValidNepalMobile(input)) return `977${input.replace(/\D/g, "").slice(-10)}`;
  const abroad = input.trim().replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(abroad) && !abroad.startsWith("+977") ? abroad.slice(1) : null;
}

/** One plain address. Signs that could add more people or change the message are refused. */
export const isEmail = (text: string) => /^[^\s@?&,;<>"%]+@[^\s@?&,;<>"%]+\.[a-z]{2,}$/i.test(text);

/** The new tables are missing until 012_shop_sales.sql has been run. */
export const salesMissing = (error: { code?: string } | null) => ["PGRST205", "42P01", "PGRST202", "42883"].includes(error?.code ?? "");
