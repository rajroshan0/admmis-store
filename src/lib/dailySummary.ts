import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { nepalDay, nepalDayStart } from "@/lib/adminShared";
import { moneyBack } from "@/lib/returns";
import { returnsSince } from "@/lib/returnsServer";
import type { AnySale } from "@/lib/salesReport";
import { PAYMENTS } from "@/lib/sell";
import { sellCopy } from "@/lib/sellCopy";
import { site } from "@/lib/site";
import { formatNPR } from "@/shared/format";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Today's sales in a few lines, for the owner's phone. It names no customer. `sales` must reach back to yesterday. */
export async function dailySummary(supabase: SupabaseClient, sales: AnySale[]): Promise<string> {
  const start = nepalDayStart();
  const [shopReturns, orderReturns, { count: waiting }, { data: low, error }] = await Promise.all([
    returnsSince(supabase, start, "sale_id"),
    returnsSince(supabase, start, "order_id"),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("product_variants").select("stock, products!inner(is_active)").lte("stock", 3).eq("products.is_active", true).limit(1000),
  ]);
  if (error) throw new Error(error.message);
  const today = nepalDay(), yesterday = nepalDay(start.getTime() - 1);
  const good = sales.filter((s) => s.counts);
  const on = (day: string, place?: AnySale["place"]) => good.filter((s) => nepalDay(s.created_at) === day && (!place || s.place === place));
  const sum = (list: AnySale[]) => list.reduce((n, s) => n + s.paid, 0);

  // The same sums as on the Shop sales page: what should be in the cash box, after today's returns.
  const shop = on(today, "shop"), online = on(today, "online");
  const words = sellCopy("en").payments;
  const money = PAYMENTS.map((p) => ({
    name: words[p],
    amount: sum(shop.filter((s) => s.sale?.payment_method === p)) - moneyBack(shopReturns.filter((r) => r.money_method === p)),
  })).filter((m) => m.amount !== 0);

  const pieces = new Map<string, number>();
  for (const i of on(today).flatMap((s) => s.items)) pieces.set(i.name, (pieces.get(i.name) ?? 0) + i.quantity);
  const best = [...pieces].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const back = moneyBack([...shopReturns, ...orderReturns]);
  const returned = shopReturns.length + orderReturns.length;
  const soldOut = (low ?? []).filter((v) => v.stock === 0).length, few = (low ?? []).length - soldOut;
  const date = start.toLocaleDateString("en-GB", { timeZone: "Asia/Kathmandu", weekday: "long", day: "numeric", month: "long" });

  return [
    `${site.name}, ${date}`,
    "",
    on(today).length === 0 ? "No sales today." : `Sold today: ${formatNPR(sum(on(today)))}`,
    ...(on(today).length > 0 ? [`In the shop: ${formatNPR(sum(shop))} (${count(shop.length, "sale")})`, `Online: ${formatNPR(sum(online))} (${count(online.length, "order")})`] : []),
    ...(returned > 0 ? [`Returns and exchanges: ${returned}${back > 0 ? `, ${formatNPR(back)} given back` : back < 0 ? `, ${formatNPR(-back)} paid extra` : ""}`] : []),
    ...(money.length > 0 ? ["", "Shop money, after returns:", ...money.map((m) => `${m.name}: ${m.amount < 0 ? "−" : ""}${formatNPR(Math.abs(m.amount))}`)] : []),
    ...(best.length > 0 ? ["", "Best sellers:", ...best.map(([name, n]) => `${n} × ${name}`)] : []),
    "",
    `Online orders to confirm: ${waiting ?? 0}`,
    `Sizes and colours sold out: ${soldOut}, almost sold out: ${few}`,
    "",
    // Orders that came in after yesterday's message are in here.
    `Yesterday in full: ${formatNPR(sum(on(yesterday)))} (${count(on(yesterday).length, "sale")})`,
  ].join("\n");
}
