import Link from "next/link";
import PageTitle from "@/components/admin/PageTitle";
import SalesChart, { type Bar } from "@/components/admin/SalesChart";
import { getCosts } from "@/lib/admin";
import { nepalDay, nepalDayStart } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";
import { allSales, readPlace, type AnySale } from "@/lib/salesReport";
import { formatNPR } from "@/shared/format";

export const metadata = { title: "Reports" };

const RANGES = [{ days: 7, label: "7 days" }, { days: 30, label: "30 days" }, { days: 91, label: "3 months" }, { days: 364, label: "12 months" }];
const PLACES = [{ place: null, label: "All sales" }, { place: "online", label: "Online" }, { place: "shop", label: "In the shop" }] as const;
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Days for short ranges, weeks for three months, four-week blocks for a year. */
function bars(sales: AnySale[], days: number): Bar[] {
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
      bar.total += o.amount;
      bar.orders++;
    }
  }
  return list;
}

function Ranking({ title, rows }: { title: string; rows: { name: string; note: string; amount: number }[] }) {
  return (
    <section className="min-w-0">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-ink-soft">No sales in this time.</p> : (
        <ol className="card divide-y divide-line text-sm">
          {rows.slice(0, 8).map((r, i) => (
            <li key={i} className="flex justify-between gap-4 px-4 py-2.5">
              <span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="text-ink-soft">{r.note}</span></span>
              <span className="shrink-0 font-semibold">{formatNPR(r.amount)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ days?: string; from?: string }> }) {
  const { supabase } = await requireAdmin();
  const { days: asked, from } = await searchParams;
  const { days } = RANGES.find((r) => r.days === Number(asked)) ?? RANGES[1];
  const place = readPlace(from);
  const address = (page: string, d: number, p: string | null) => `${page}?days=${d}${p ? `&from=${p}` : ""}`;
  const [everything, costs] = await Promise.all([allSales(supabase, nepalDayStart(days - 1), place), getCosts(supabase)]);
  const sales = everything.filter((s) => s.counts);

  const products = new Map<string, { name: string; pieces: number; amount: number }>();
  const cities = new Map<string, { orders: number; amount: number }>();
  let goods = 0;
  let costKnown = 0;
  let spent = 0;
  let missing = 0;
  /** Adds pieces that were sold, or takes off pieces that came back. `amount` is after the discount. */
  const add = (i: { product_id?: string | null; name: string }, pieces: number, amount: number, costCounts = true) => {
    goods += pieces;
    const key = i.product_id ?? i.name;
    const p = products.get(key) ?? { name: i.name, pieces: 0, amount: 0 };
    products.set(key, { name: p.name, pieces: p.pieces + pieces, amount: p.amount + amount });
    const cost = i.product_id ? costs.get(i.product_id) : undefined;
    if (cost === undefined) missing += pieces;
    else {
      costKnown += amount;
      if (costCounts) spent += cost * pieces;
    }
  };
  for (const s of sales) {
    if (s.order) {
      const city = s.order.shipping_city.trim().toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
      const c = cities.get(city) ?? { orders: 0, amount: 0 };
      cities.set(city, { orders: c.orders + 1, amount: c.amount + s.amount });
    }
    for (const i of s.items) {
      const amount = i.unit_price * i.quantity;
      // A discount is shared over the items by price.
      add(i, i.quantity, amount - (s.subtotal > 0 ? (s.discount * amount) / s.subtotal : 0));
    }
    for (const r of s.returns) {
      for (const i of r.goods_return_items) {
        // A damaged piece that can't be sold again stays paid for.
        if (i.direction === "back") add(i, -i.quantity, -i.amount, r.restocked);
        else add(i, i.quantity, i.amount);
      }
    }
  }
  const sum = (list: AnySale[], of: (s: AnySale) => number) => list.reduce((n, s) => n + of(s), 0);
  const total = sum(sales, (s) => s.amount);
  const back = sum(sales, (s) => s.back);
  const online = sales.filter((s) => s.place === "online"), shop = sales.filter((s) => s.place === "shop");
  const figures = [
    { label: "Sales", value: formatNPR(total), note: `${count(sales.length, "sale")}${back > 0 ? `, after ${formatNPR(back)} given back` : ""}` },
    ...(place === null ? [
      { label: "Online", value: formatNPR(sum(online, (s) => s.amount)), note: `${count(online.length, "order")}, delivery included` },
      { label: "In the shop", value: formatNPR(sum(shop, (s) => s.amount)), note: count(shop.length, "sale") },
    ] : []),
    { label: "Average sale", value: formatNPR(sales.length ? total / sales.length : 0), note: `${count(goods, "piece")} sold` },
    {
      label: "Profit on clothes",
      value: goods > missing ? formatNPR(costKnown - spent) : "Not known yet",
      note: missing > 0 ? `${missing} sold ${missing === 1 ? "piece has" : "pieces have"} no cost price` : "Before delivery, ads and other costs",
    },
    { label: "Cancelled", value: String(everything.filter((s) => s.cancelled).length), note: `of ${everything.length}` },
  ];

  return (
    <div>
      <PageTitle title="Reports" sub={place === "online" ? "Orders from the website." : place === "shop" ? "Sales in the shop." : "Website orders and shop sales together."}>
        <a href={address("/admin/reports/export", days, place)} className="btn-ghost">Download for Excel</a>
      </PageTitle>
      <nav aria-label="What to show" className="mb-3 flex flex-wrap gap-2">
        {PLACES.map((p) => <Link key={p.label} href={address("/admin/reports", days, p.place)} aria-current={p.place === place ? "true" : undefined} className={`chip min-h-[44px] ${p.place === place ? "chip-active" : ""}`}>{p.label}</Link>)}
      </nav>
      <nav aria-label="How long" className="mb-5 flex flex-wrap gap-2">
        {RANGES.map((r) => <Link key={r.days} href={address("/admin/reports", r.days, place)} aria-current={r.days === days ? "true" : undefined} className={`chip min-h-[44px] ${r.days === days ? "chip-active" : ""}`}>{r.label}</Link>)}
      </nav>
      <dl className={`mb-6 grid grid-cols-2 gap-y-5 rounded-2xl bg-sand/70 p-4 ${place === null ? "sm:grid-cols-3" : "xl:grid-cols-4"}`}>
        {figures.map((f) => (
          <div key={f.label} className="pr-3">
            <dt className="text-sm text-ink-soft">{f.label}</dt>
            <dd className="text-xl font-semibold sm:text-2xl">{f.value}</dd>
            <dd className="text-sm text-ink-soft">{f.note}</dd>
          </div>
        ))}
      </dl>
      <SalesChart key={`${days}${place}`} bars={bars(sales, days)} title={`Sales per ${days <= 30 ? "day" : days <= 91 ? "week" : "4 weeks"}`} />
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <Ranking title="Best sellers" rows={[...products.values()].filter((p) => p.pieces > 0).sort((a, b) => b.amount - a.amount).map((p) => ({ name: p.name, note: `${p.pieces} sold`, amount: p.amount }))} />
        {place !== "shop" && <Ranking title="Where online orders go" rows={[...cities].sort((a, b) => b[1].amount - a[1].amount).map(([name, c]) => ({ name, note: count(c.orders, "order"), amount: c.amount }))} />}
      </div>
      <p className="mt-6 max-w-2xl text-sm text-ink-soft">
        Cancelled and refunded sales, and eSewa orders that were never paid, don’t count. Money given back is taken off the day of the sale it belongs to.
        Profit uses today’s cost prices. Report for {nepalDay()}, Nepal time.
      </p>
    </div>
  );
}
