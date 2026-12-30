import Link from "next/link";
import PageTitle from "@/components/admin/PageTitle";
import { fetchAll, getTeam } from "@/lib/admin";
import { isSale, nameOf, nepalDay, nepalDayStart, showDate, variantName } from "@/lib/adminShared";
import { shopEmailReady } from "@/lib/billEmail";
import { moneyBack } from "@/lib/returns";
import { returnsSince } from "@/lib/returnsServer";
import { requireAdmin } from "@/lib/auth";
import { formatNPR } from "@/shared/format";
import type { Order } from "@/shared/types";

interface Line {
  id: string;
  href: string;
  main: string;
  side: string;
  alert?: boolean;
}

function Panel({ title, href, all, lines, empty }: { title: string; href: string; all: string; lines: Line[]; empty: string }) {
  return (
    <section className="card flex flex-col">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Link href={href} className="text-sm font-medium text-brand hover:underline">{all}</Link>
      </div>
      {lines.length === 0 ? (
        <p className="px-4 pb-5 pt-2 text-sm text-ink-soft">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {lines.map((l) => (
            <li key={l.id}>
              <Link href={l.href} className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-sand/40">
                <span className="min-w-0 truncate">{l.main}</span>
                <span className={`shrink-0 ${l.alert ? "font-semibold text-brand-dark" : "text-ink-soft"}`}>{l.side}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const SHOWN = 6;

export default async function AdminOverview() {
  const { supabase } = await requireAdmin();
  const today = nepalDay();
  const [recent, pending, refunds, tasks, approvals, low, products, team, returns] = await Promise.all([
    fetchAll<Order>((from, to) =>
      supabase.from("orders").select("id, status, payment_method, payment_status, total, created_at")
        .gte("created_at", nepalDayStart(29).toISOString()).order("created_at").order("id").range(from, to),
    ),
    supabase.from("orders").select("id, order_number, shipping_name, total, payment_method, payment_status, created_at")
      .eq("status", "pending").order("created_at").limit(SHOWN),
    supabase.from("orders").select("id, order_number, shipping_name, total").eq("status", "cancelled").eq("payment_status", "paid").limit(SHOWN),
    supabase.from("tasks").select("id, title, due_date, urgent, assignee").neq("status", "done")
      .order("urgent", { ascending: false }).order("due_date", { ascending: true, nullsFirst: false }).limit(SHOWN),
    supabase.from("approvals").select("id, title, amount, asked_by").eq("status", "waiting").order("created_at").limit(SHOWN),
    supabase.from("product_variants").select("id, size, color, stock, products!inner(id, name_en, is_active)")
      .lte("stock", 3).eq("products.is_active", true).order("stock").limit(SHOWN),
    supabase.from("products").select("id, name_en, images").eq("is_active", true).order("created_at", { ascending: false }).limit(1000),
    getTeam(supabase),
    returnsSince(supabase, nepalDayStart(29), "order_id"),
  ]);

  const sales = recent.filter(isSale).map((o) => ({ ...o, total: o.total - moneyBack(returns.filter((r) => r.order_id === o.id)) }));
  const since = (days: number) => {
    const start = nepalDayStart(days - 1).getTime();
    return sales.filter((o) => Date.parse(o.created_at) >= start);
  };
  const stats = [1, 7, 30].map((days) => {
    const list = since(days);
    return {
      label: days === 1 ? "Online sales today" : `Online, ${days} days`,
      value: formatNPR(list.reduce((sum, o) => sum + o.total, 0)),
      orders: list.length,
    };
  });
  const noPhoto = (products.data ?? []).filter((p) => p.images.length === 0);

  return (
    <div>
      <PageTitle title="Overview" sub={showDate(new Date().toISOString())}>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/products/new" className="btn-primary">Add product</Link>
          <Link href="/admin/tasks" className="btn-ghost">Add task</Link>
        </div>
      </PageTitle>

      <dl className="mb-6 grid grid-cols-3 divide-x divide-line rounded-2xl bg-sand/70">
        {stats.map((s) => (
          <div key={s.label} className="px-3 py-4 sm:px-5">
            <dt className="text-xs text-ink-soft sm:text-sm">{s.label}</dt>
            <dd className="mt-1 text-base font-semibold sm:text-2xl">{s.value}</dd>
            <dd className="text-xs text-ink-soft sm:text-sm">{s.orders} {s.orders === 1 ? "order" : "orders"}</dd>
          </div>
        ))}
      </dl>

      {!shopEmailReady() && (
        <p className="mb-5 rounded-2xl bg-marigold-light px-4 py-3 text-sm">
          <b>New-order emails are off.</b> Look here for new orders. To get an email for each one, follow <code>docs/bill-email.md</code>.
        </p>
      )}

      {(refunds.data ?? []).length > 0 && (
        <div className="mb-5 rounded-2xl bg-brand-light px-4 py-3 text-sm text-brand-dark">
          <p className="font-semibold">Cancelled but already paid. Check if these need a refund:</p>
          <p className="mt-1 flex flex-wrap gap-x-4">
            {(refunds.data ?? []).map((o) => (
              <Link key={o.id} href={`/admin/orders/${o.id}`} className="underline">#{o.order_number} {o.shipping_name}, {formatNPR(o.total)}</Link>
            ))}
          </p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Panel
          title="Orders to confirm" href="/admin/orders?status=pending" all="All waiting" empty="No orders are waiting."
          lines={(pending.data ?? []).map((o) => ({
            id: o.id, href: `/admin/orders/${o.id}`, main: `#${o.order_number} ${o.shipping_name}`,
            side: `${formatNPR(o.total)}${o.payment_method === "esewa" && o.payment_status !== "paid" ? " · not paid" : ""}`,
          }))}
        />
        <Panel
          title="Tasks" href="/admin/tasks" all="All tasks" empty="Nothing to do. Add a task to share work."
          lines={(tasks.data ?? []).map((t) => ({
            id: t.id, href: "/admin/tasks", main: `${t.urgent ? "Urgent: " : ""}${t.title}`,
            side: t.due_date ? (t.due_date < today ? "Late" : t.due_date === today ? "Today" : showDate(t.due_date)) : t.assignee ? nameOf(team, t.assignee) : "",
            alert: Boolean(t.due_date && t.due_date <= today),
          }))}
        />
        <Panel
          title="Waiting for approval" href="/admin/approvals" all="All approvals" empty="Nothing is waiting for a yes or no."
          lines={(approvals.data ?? []).map((a) => ({
            id: a.id, href: "/admin/approvals", main: a.title, side: a.amount ? formatNPR(a.amount) : nameOf(team, a.asked_by),
          }))}
        />
        <Panel
          title="Low stock" href="/admin/stock" all="Stock and prices" empty="Nothing is running low."
          lines={(low.data ?? []).map((v) => {
            const p = v.products as unknown as { id: string; name_en: string };
            return { id: v.id, href: `/admin/stock#${p.id}`, main: `${p.name_en}, ${variantName(v)}`, side: v.stock === 0 ? "Sold out" : `${v.stock} left`, alert: v.stock === 0 };
          })}
        />
        {noPhoto.length > 0 && (
          <Panel
            title={`${noPhoto.length} without a photo`} href="/admin/products" all="All products" empty=""
            lines={noPhoto.slice(0, SHOWN).map((p) => ({ id: p.id, href: `/admin/products/${p.id}`, main: p.name_en, side: "Add photos" }))}
          />
        )}
      </div>
    </div>
  );
}
