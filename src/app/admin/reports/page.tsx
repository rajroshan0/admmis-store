import Link from "next/link";
import PageTitle from "@/components/admin/PageTitle";
import SalesChart, { type Bar } from "@/components/admin/SalesChart";
import { fetchAll, getCosts } from "@/lib/admin";
import { isSale, nepalDay, nepalDayStart } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";
import { formatNPR } from "@/shared/format";
import type { Order } from "@/shared/types";

export const metadata = { title: "Reports" };

const RANGES = [{ days: 7, label: "7 days" }, { days: 30, label: "30 days" }, { days: 91, label: "3 months" }, { days: 364, label: "12 months" }];

/** Days for short ranges, weeks for three months, four-week blocks for a year. */
function bars(sales: Order[], days: number): Bar[] {
  const size = days <= 30 ? 1 : days <= 91 ? 7 : 28;
  const start = nepalDayStart(days - 1).getTime();
  const label = (at: number) => new Date(at).toLocaleDateString("en-GB", { timeZone: "Asia/Kathmandu", day: "numeric", month: "short" });
  const list: Bar[] = Array.from({ length: Math.ceil(days / size) }, (_, i) => {
    const from = start + i * size * 86_400_000;
    return { label: size === 1 ? label(from) : `${label(from)} to ${label(from + (size - 1) * 86_400_000)}`, short: label(from), total: 0, orders: 0 };
  });
  for (const o of sales) {
    const bar = list[Math.floor((Date.parse(o.created_at) - start) / (size * 86_400_000))];
    if (bar) {
      bar.total += o.total;
      bar.orders++;
    }
  }
  return list;
}

function Ranking({ title, rows }: { title: string; rows: { name: string; note: string; amount: number }[] }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-ink-soft">No sales in this time.</p> : (
        <ol className="card divide-y divide-line text-sm">
          {rows.slice(0, 8).map((r) => (
            <li key={r.name} className="flex justify-between gap-4 px-4 py-2.5">
              <span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="text-ink-soft">{r.note}</span></span>
              <span className="shrink-0 font-semibold">{formatNPR(r.amount)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { supabase } = await requireAdmin();
  const asked = Number((await searchParams).days);
  const { days } = RANGES.find((r) => r.days === asked) ?? RANGES[1];
  const [orders, costs] = await Promise.all([
    fetchAll<Order>((a, b) => supabase.from("orders")
      .select("id, status, payment_method, payment_status, subtotal, discount, total, shipping_city, created_at, order_items(product_id, name, unit_price, quantity)")
      .gte("created_at", nepalDayStart(days - 1).toISOString()).order("created_at").order("id").range(a, b)),
    getCosts(supabase),
  ]);
  const sales = orders.filter(isSale);

  const products = new Map<string, { name: string; pieces: number; amount: number }>();
  const cities = new Map<string, { orders: number; amount: number }>();
  let goods = 0;
  let costKnown = 0;
  let spent = 0;
  let missing = 0;
  for (const o of sales) {
    const city = o.shipping_city.trim().toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    const c = cities.get(city) ?? { orders: 0, amount: 0 };
    cities.set(city, { orders: c.orders + 1, amount: c.amount + o.total });
    for (const i of o.order_items ?? []) {
      const amount = i.unit_price * i.quantity;
      goods += i.quantity;
      const key = i.product_id ?? i.name;
      const p = products.get(key) ?? { name: i.name, pieces: 0, amount: 0 };
      products.set(key, { name: p.name, pieces: p.pieces + i.quantity, amount: p.amount + amount });
      const cost = i.product_id ? costs.get(i.product_id) : undefined;
      if (cost === undefined) missing += i.quantity;
      else {
        // An order's discount is shared over its items by price.
        costKnown += amount - (o.subtotal > 0 ? (o.discount * amount) / o.subtotal : 0);
        spent += cost * i.quantity;
      }
    }
  }
  const total = sales.reduce((sum, o) => sum + o.total, 0);
  const figures = [
    { label: "Sales", value: formatNPR(total), note: `${sales.length} ${sales.length === 1 ? "order" : "orders"}, delivery included` },
    { label: "Average order", value: formatNPR(sales.length ? total / sales.length : 0), note: `${goods} ${goods === 1 ? "piece" : "pieces"} sold` },
    {
      label: "Profit on clothes",
      value: goods > missing ? formatNPR(costKnown - spent) : "Not known yet",
      note: missing > 0 ? `${missing} sold ${missing === 1 ? "piece has" : "pieces have"} no cost price` : "Before delivery, ads and other costs",
    },
    { label: "Cancelled", value: String(orders.filter((o) => o.status === "cancelled").length), note: `of ${orders.length} orders` },
  ];

  return (
    <div>
      <PageTitle title="Reports" sub="Website orders only. Sales made in the shop are under Shop sales.">
        <a href={`/admin/reports/export?days=${days}`} className="btn-ghost">Download for Excel</a>
      </PageTitle>
      <div className="mb-5 flex flex-wrap gap-2">
        {RANGES.map((r) => <Link key={r.days} href={`/admin/reports?days=${r.days}`} aria-current={r.days === days ? "true" : undefined} className={`chip min-h-[44px] ${r.days === days ? "chip-active" : ""}`}>{r.label}</Link>)}
      </div>
      <dl className="mb-6 grid grid-cols-2 gap-y-5 rounded-2xl bg-sand/70 p-4 xl:grid-cols-4">
        {figures.map((f) => (
          <div key={f.label} className="pr-3">
            <dt className="text-sm text-ink-soft">{f.label}</dt>
            <dd className="text-xl font-semibold sm:text-2xl">{f.value}</dd>
            <dd className="text-sm text-ink-soft">{f.note}</dd>
          </div>
        ))}
      </dl>
      <SalesChart key={days} bars={bars(sales, days)} title={`Sales per ${days <= 30 ? "day" : days <= 91 ? "week" : "4 weeks"}`} />
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <Ranking title="Best sellers" rows={[...products.values()].sort((a, b) => b.amount - a.amount).map((p) => ({ name: p.name, note: `${p.pieces} sold`, amount: p.amount }))} />
        <Ranking title="Where orders go" rows={[...cities].sort((a, b) => b[1].amount - a[1].amount).map(([name, c]) => ({ name, note: `${c.orders} ${c.orders === 1 ? "order" : "orders"}`, amount: c.amount }))} />
      </div>
      <p className="mt-6 max-w-2xl text-sm text-ink-soft">
        Cancelled and refunded orders, and eSewa orders that were never paid, don’t count as sales. Profit uses today’s cost prices. Report for {nepalDay()}, Nepal time.
      </p>
    </div>
  );
}
