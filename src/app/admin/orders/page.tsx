import Link from "next/link";
import { after } from "next/server";
import PageTitle from "@/components/admin/PageTitle";
import { requireAdmin } from "@/lib/auth";
import { formatNPR } from "@/shared/format";
import type { Order, OrderStatus } from "@/shared/types";
import { releaseUnpaidOrders } from "@/lib/payments";

const STATUSES: OrderStatus[] = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"];

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { supabase } = await requireAdmin();
  after(releaseUnpaidOrders);
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as OrderStatus) ? (sp.status as OrderStatus) : null;
  const q = (sp.q ?? "").replace(/[^\p{L}\p{M}\p{N} +-]/gu, " ").trim().slice(0, 60);

  let query = supabase
    .from("orders")
    .select("id, order_number, status, payment_method, payment_status, total, shipping_name, shipping_phone, shipping_city, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (status) query = query.eq("status", status);
  // A short number is an order number; anything else is part of a name or phone number.
  if (/^\d{1,7}$/.test(q)) query = query.eq("order_number", Number(q));
  else if (q) query = query.or(`shipping_name.ilike.%${q}%,shipping_phone.ilike.%${q}%`);
  const { data } = await query;
  const orders = (data ?? []) as unknown as Order[];

  return (
    <div>
      <PageTitle title="Orders" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href="/admin/orders" className={`chip ${!status ? "chip-active" : ""}`}>All</Link>
        {STATUSES.map((s) => (
          <Link key={s} href={`/admin/orders?status=${s}`} className={`chip capitalize ${status === s ? "chip-active" : ""}`}>
            {s}
          </Link>
        ))}
        <form className="ml-auto" action="/admin/orders">
          <input name="q" defaultValue={q} placeholder="Number, name or phone" aria-label="Find an order" className="input !min-h-[40px] w-56 rounded-full" />
        </form>
      </div>

      <ul className="card divide-y divide-line">
        {orders.length === 0 && <li className="px-4 py-10 text-center text-ink-soft">No orders found.</li>}
        {orders.map((o) => (
          <li key={o.id}>
            <Link href={`/admin/orders/${o.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-4 py-3 text-sm hover:bg-sand/40 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_6rem]">
              <span className="min-w-0">
                <span className="block text-base font-semibold">#{o.order_number}</span>
                <span className="block text-ink-soft">{new Date(o.created_at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", dateStyle: "medium", timeStyle: "short" })}</span>
              </span>
              <span className="order-3 min-w-0 md:order-none">
                <span className="block truncate font-medium">{o.shipping_name}</span>
                <span className="block truncate text-ink-soft">{o.shipping_phone}, {o.shipping_city}</span>
              </span>
              <span className="order-4 text-right md:order-none md:text-left">
                <span className="block font-medium capitalize">{o.status}</span>
                <span className="block text-ink-soft">{o.payment_method === "cod" ? "Cash" : "eSewa"}, {o.payment_status}</span>
              </span>
              <span className="text-right text-base font-semibold">{formatNPR(o.total)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
