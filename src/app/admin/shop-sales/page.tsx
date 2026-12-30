import Link from "next/link";
import NeedsCodes from "@/components/admin/NeedsCodes";
import PageTitle from "@/components/admin/PageTitle";
import StaffLimit from "@/components/admin/StaffLimit";
import { fetchAll } from "@/lib/admin";
import { nepalDay, variantName } from "@/lib/adminShared";
import { moneyBack } from "@/lib/returns";
import { returnsSince } from "@/lib/returnsServer";
import { requireAdmin } from "@/lib/auth";
import { PAYMENTS, SALE_COLUMNS, salesMissing, type ShopSale } from "@/lib/sell";
import { sellCopy } from "@/lib/sellCopy";
import { formatNPR } from "@/shared/format";

export const metadata = { title: "Shop sales" };

const DAY = 86_400_000;

/** Everything sold in the physical shop on one day, to compare with the cash box in the evening. */
export default async function ShopSalesPage({ searchParams }: { searchParams: Promise<{ day?: string | string[] }> }) {
  const { supabase } = await requireAdmin();
  const today = nepalDay();
  const { day: asked } = await searchParams;
  const day = typeof asked === "string" && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) && asked <= today ? asked : today;
  const start = Date.parse(`${day}T00:00:00+05:45`);
  const { error } = await supabase.from("shop_sales").select("id").limit(1);
  if (error && !salesMissing(error)) throw new Error(error.message);
  if (error) {
    return (
      <div>
        <PageTitle title="Shop sales" />
        <NeedsCodes file="012_shop_sales.sql" what="It adds selling in the shop." />
      </div>
    );
  }
  const [sales, { data: rules }, { data: staff }, returns] = await Promise.all([
    fetchAll<ShopSale>((a, b) => supabase.from("shop_sales").select(SALE_COLUMNS)
      .gte("created_at", new Date(start).toISOString()).lt("created_at", new Date(start + DAY).toISOString())
      .order("created_at", { ascending: false }).order("id").range(a, b)),
    supabase.from("shop_rules").select("staff_discount").eq("id", 1).maybeSingle(),
    supabase.from("shop_staff").select("user_id").order("created_at"),
    returnsSince(supabase, new Date(start), "sale_id", new Date(start + DAY)),
  ]);
  const ids = (staff ?? []).map((s) => s.user_id as string);
  const { data: people } = ids.length > 0 ? await supabase.from("profiles").select("id, full_name, phone").in("id", ids) : { data: [] };

  const good = sales.filter((s) => !s.cancelled_at);
  const sum = (list: ShopSale[], of: (s: ShopSale) => number) => list.reduce((n, s) => n + of(s), 0);
  const pieces = sum(good, (s) => s.shop_sale_items.reduce((n, i) => n + i.quantity, 0));
  const sellers = [...new Set(good.map((s) => s.sold_by ?? s.seller_name))].map((who) => {
    const list = good.filter((s) => (s.sold_by ?? s.seller_name) === who);
    return { who, name: list[0].seller_name, count: list.length, total: sum(list, (s) => s.total), discount: sum(list, (s) => s.discount) };
  });
  const words = sellCopy("en");
  const other = (by: number) => nepalDay(start + by * DAY + DAY / 2);
  const shown = new Date(start).toLocaleDateString("en-GB", { timeZone: "Asia/Kathmandu", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const time = (at: string) => new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit" });

  return (
    <div>
      <PageTitle title="Shop sales" sub={day === today ? `Today, ${shown}` : shown}>
        <Link href="/sell" className="btn-primary">Sell</Link>
      </PageTitle>
      <nav aria-label="Day" className="mb-5 flex flex-wrap gap-2">
        <Link href={`/admin/shop-sales?day=${other(-1)}`} className="chip min-h-[44px]">← Day before</Link>
        {day < today && <Link href={`/admin/shop-sales?day=${other(1)}`} className="chip min-h-[44px]">Day after →</Link>}
        {day < today && <Link href="/admin/shop-sales" className="chip min-h-[44px]">Today</Link>}
      </nav>

      <dl className="mb-6 grid grid-cols-2 gap-x-3 gap-y-5 rounded-2xl bg-sand/70 p-4 sm:grid-cols-3 xl:grid-cols-6">
        {[
          { label: "Sold", value: formatNPR(sum(good, (s) => s.total)), note: `${good.length} ${good.length === 1 ? "sale" : "sales"}, ${pieces} ${pieces === 1 ? "piece" : "pieces"}` },
          ...PAYMENTS.map((p) => {
            const list = good.filter((s) => s.payment_method === p);
            const back = moneyBack(returns.filter((r) => r.money_method === p));
            const more = back === 0 ? "" : back > 0 ? `, ${formatNPR(back)} given back` : `, ${formatNPR(-back)} extra from exchanges`;
            return { label: words.payments[p], value: formatNPR(sum(list, (s) => s.total) - back), note: `${list.length} ${list.length === 1 ? "sale" : "sales"}${more}` };
          }),
          { label: "Discounts", value: formatNPR(sum(good, (s) => s.discount)), note: "Already taken off" },
        ].map((f) => (
          <div key={f.label}>
            <dt className="text-sm text-ink-soft">{f.label}</dt>
            <dd className="text-lg font-semibold sm:text-xl">{f.value}</dd>
            <dd className="text-sm text-ink-soft">{f.note}</dd>
          </div>
        ))}
      </dl>

      {sales.length === 0 ? <p className="card p-8 text-center text-ink-soft">Nothing was sold in the shop on this day.</p> : (
        <ul className="card divide-y divide-line">
          {sales.map((s) => (
            <li key={s.id}>
              <Link href={`/sell/sale/${s.id}`} className="flex justify-between gap-4 px-4 py-3 text-sm hover:bg-sand/40">
                <span className="min-w-0">
                  <span className="block font-medium">Sale {s.sale_number}, {time(s.created_at)}, {s.seller_name}</span>
                  <span className="block text-ink-soft">{s.shop_sale_items.map((i) => `${i.name} (${variantName(i)}) × ${i.quantity}`).join(", ")}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`block font-semibold ${s.cancelled_at ? "text-ink-mute line-through" : ""}`}>{formatNPR(s.total)}</span>
                  <span className="block text-ink-soft">{s.cancelled_at ? "Cancelled" : `${words.payments[s.payment_method]}${s.discount > 0 ? `, ${formatNPR(s.discount)} off` : ""}`}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {returns.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-lg font-semibold">Returns and exchanges on this day</h2>
          <ul className="card divide-y divide-line text-sm">
            {returns.map((r) => (
              <li key={r.id}>
                <Link href={`/sell/sale/${r.sale_id}`} className="flex justify-between gap-4 px-4 py-3 hover:bg-sand/40">
                  <span className="min-w-0">
                    <span className="block font-medium">{r.goods_return_items.some((i) => i.direction === "out") ? "Exchange" : "Return"}, {time(r.created_at)}</span>
                    <span className="block text-ink-soft">{r.goods_return_items.map((i) => `${i.direction === "out" ? "Given: " : ""}${i.name} (${variantName(i)}) × ${i.quantity}`).join(", ")}</span>
                  </span>
                  <span className="shrink-0 font-semibold">{r.money === 0 ? "No money" : r.money > 0 ? `−${formatNPR(r.money)}` : `+${formatNPR(-r.money)}`}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sellers.length > 1 && (
        <section className="mt-8">
          <h2 className="mb-2 text-lg font-semibold">By seller</h2>
          <ul className="card divide-y divide-line text-sm">
            {sellers.map((s) => (
              <li key={s.who} className="flex justify-between gap-4 px-4 py-2.5">
                <span><span className="block font-medium">{s.name}</span><span className="text-ink-soft">{s.count} {s.count === 1 ? "sale" : "sales"}, {formatNPR(s.discount)} in discounts</span></span>
                <span className="font-semibold">{formatNPR(s.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card mt-8 max-w-xl p-5">
        <h2 className="text-lg font-semibold">Shop staff</h2>
        {ids.length === 0 ? (
          <p className="mt-1 text-sm text-ink-soft">Nobody yet. Ask the person to sign up on the website, then open their name under Customers and let them sell.</p>
        ) : (
          <ul className="mt-2 text-sm">
            {ids.map((id) => {
              const p = people?.find((x) => x.id === id);
              return <li key={id}><Link href={`/admin/customers/${id}`} className="studio-link !text-sm">{p?.full_name?.trim() || p?.phone?.trim() || "No name yet"}</Link></li>;
            })}
          </ul>
        )}
        <StaffLimit saved={rules?.staff_discount ?? 10} />
      </section>
    </div>
  );
}
