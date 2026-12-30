import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { nepalDay, nepalDayStart, variantName } from "@/lib/adminShared";
import { dailySummary } from "@/lib/dailySummary";
import { productList } from "@/lib/productList";
import { allSales } from "@/lib/salesReport";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ secret: z.string().max(200), days: z.number().int().min(1).max(3660) });
const hash = (text: string) => createHash("sha256").update(text).digest();
const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const HEADER = ["Sale", "Date", "Time", "Where", "City", "Sold by", "Items", "Pieces", "Subtotal", "Discount", "Delivery", "Total", "Payment", "Payment status", "Status", "Given back", "Counts in the report"];

/**
 * Sales and products for the Google script (docs/google-bill-email.gs), which keeps the Google Sheet and sends the Telegram summary.
 * It asks with the same secret the website uses for emails. Customers' names, phones and addresses are never in the answer.
 */
export async function POST(request: Request) {
  const secret = process.env.BILL_EMAIL_SECRET?.trim();
  if (!secret) return answer({ error: "off" }, 503);
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return answer({ error: "invalid" }, 400);
  if (!timingSafeEqual(hash(body.data.secret), hash(secret))) return answer({ error: "wrong_secret" }, 401);
  try {
    const supabase = createAdminClient();
    // The summary also needs yesterday.
    const sales = await allSales(supabase, nepalDayStart(Math.max(body.data.days, 2) - 1), null);
    const time = (at: string) => new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit" });
    const rows = sales.map((s) => {
      const o = s.order, shop = s.sale;
      return [
        o ? `Online ${o.order_number}` : `Shop ${shop!.sale_number}`, nepalDay(s.created_at), time(s.created_at), o ? "Online" : "Shop",
        o?.shipping_city ?? "", shop?.seller_name ?? "",
        s.items.map((i) => `${i.name}${i.size || i.color ? ` (${variantName(i)})` : ""} x ${i.quantity}`).join("; "),
        s.items.reduce((n, i) => n + i.quantity, 0), s.subtotal, s.discount, o?.shipping_fee ?? 0, s.paid,
        ...(o ? [o.payment_method, o.payment_status, o.status] : [shop!.payment_method, "paid", s.cancelled ? "cancelled" : "sold"]),
        s.back, s.amount,
      ];
    });
    const [summary, products] = await Promise.all([dailySummary(supabase, sales), productList(supabase)]);
    return answer({ header: HEADER, rows, products, summary });
  } catch (error) {
    console.error("Sales feed failed:", (error as Error)?.message);
    return answer({ error: "failed" }, 500);
  }
}
