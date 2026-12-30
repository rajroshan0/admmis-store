import Link from "next/link";
import { notFound } from "next/navigation";
import AdminOrderControls from "@/components/AdminOrderControls";
import NeedsCodes from "@/components/admin/NeedsCodes";
import Notes, { type Note } from "@/components/admin/Notes";
import Tracking from "@/components/admin/Tracking";
import ReturnForm from "@/components/returns/ReturnForm";
import ReturnList from "@/components/returns/ReturnList";
import { getTeam } from "@/lib/admin";
import { settleQuietly } from "@/lib/payments";
import { otherPieces, piecesLeft, returnsOf } from "@/lib/returns";
import { returnsCopy } from "@/lib/returnsCopy";
import { requireAdmin } from "@/lib/auth";
import { formatNPR } from "@/shared/format";
import type { Order } from "@/shared/types";

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireAdmin();
  const load = () => supabase.from("orders").select("*, order_items(*)").eq("id", id).maybeSingle();
  let { data } = await load();
  if (!data) notFound();
  if (data.payment_method === "esewa" && ["unpaid", "failed"].includes(data.payment_status) && (await settleQuietly(data))) {
    data = (await load()).data ?? data;
  }
  const o = data as unknown as Order;
  const [{ data: tracking }, { data: notes }, team, { data: payments }] = await Promise.all([
    supabase.from("order_tracking").select("courier, tracking_code").eq("order_id", id).maybeSingle(),
    supabase.from("admin_notes").select("id, body, author, created_at").eq("order_id", id).order("created_at"),
    getTeam(supabase),
    supabase.from("payment_attempts").select("paid_ref").eq("order_id", id).not("paid_ref", "is", null),
  ]);
  const { list: returns, missing } = await returnsOf(supabase, { order_id: id });
  const words = returnsCopy("en");
  const items = o.order_items ?? [];
  const lines = items.map((i) => ({ id: i.id, name: i.name, size: i.size, color: i.color, left: piecesLeft(returns, i) })).filter((l) => l.left > 0);
  const arrived = o.status === "delivered" && ["paid", "refunded"].includes(o.payment_status);
  const pieces = arrived && !missing ? await otherPieces(supabase, items.map((i) => i.product_id)) : [];
  const paidTwice = (payments ?? []).length > 1;
  const needsRefund = o.status === "cancelled" && o.payment_status === "paid";

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/orders" className="text-sm text-ink-soft hover:text-brand">← All orders</Link>
      <div>
        <h1 className="text-3xl font-semibold">Order #{o.order_number}</h1>
        <p className="text-sm text-ink-soft">
          {new Date(o.created_at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", dateStyle: "long", timeStyle: "short" })}
        </p>
      </div>

      {needsRefund && (
        <p className="rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-dark">
          This order is cancelled but was paid via eSewa. Refund it from your eSewa merchant portal, then set payment to <b>refunded</b>.
        </p>
      )}

      {paidTwice && (
        <p className="rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-dark">
          The customer paid for this order more than once (eSewa refs: {(payments ?? []).map((p) => p.paid_ref).join(", ")}). Refund the extra payment from your eSewa merchant portal.
        </p>
      )}

      <AdminOrderControls orderId={o.id} status={o.status} paymentStatus={o.payment_status} />
      <Tracking orderId={o.id} courier={tracking?.courier ?? ""} code={tracking?.tracking_code ?? ""} />

      <section className="card divide-y divide-line">
        {(o.order_items ?? []).map((i) => (
          <div key={i.id} className="flex justify-between gap-4 p-4 text-sm">
            <div>
              <p className="font-medium">{i.name}</p>
              <p className="text-ink-soft">{[i.size, i.color].filter(Boolean).join(" · ")} × {i.quantity}</p>
            </div>
            <p className="font-medium">{formatNPR(i.unit_price * i.quantity)}</p>
          </div>
        ))}
        <div className="space-y-1 p-4 text-sm">
          <div className="flex justify-between"><span className="text-ink-soft">Subtotal</span><span>{formatNPR(o.subtotal)}</span></div>
          {o.discount > 0 && <div className="flex justify-between text-ok"><span>Discount{o.promo_code ? ` (${o.promo_code})` : ""}</span><span>−{formatNPR(o.discount)}</span></div>}
          <div className="flex justify-between"><span className="text-ink-soft">Delivery</span><span>{o.shipping_fee === 0 ? "Free" : formatNPR(o.shipping_fee)}</span></div>
          <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><span>Total</span><span>{formatNPR(o.total)}</span></div>
        </div>
      </section>

      {o.status === "delivered" && (
        <div>
          {missing ? <NeedsCodes file="013_returns.sql" what="It adds returns and exchanges." />
            : !arrived ? <p className="text-sm text-ink-soft">For a return or exchange, first set the payment to <b>paid</b>.</p>
              : lines.length > 0 && <ReturnForm key={returns.length} of={{ order: id }} lines={lines} pieces={pieces} deliveryFee={returns.some((r) => r.delivery > 0) ? 0 : o.shipping_fee} words={words} />}
          <ReturnList list={returns} words={words} admin />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="card p-4 text-sm">
          <h3 className="mb-2 font-sans text-sm font-semibold">Deliver to</h3>
          <p className="font-medium"><Link href={`/admin/customers/${o.user_id}`} className="hover:underline">{o.shipping_name}</Link></p>
          <p><a href={`tel:${o.shipping_phone}`} className="text-brand">{o.shipping_phone}</a></p>
          <p className="text-ink-soft">{[o.shipping_address, o.shipping_city, o.shipping_district].filter(Boolean).join(", ")}</p>
          {o.notes && <p className="mt-2 italic text-ink-soft">“{o.notes}”</p>}
        </section>
        <section className="card p-4 text-sm">
          <h3 className="mb-2 font-sans text-sm font-semibold">Payment</h3>
          <p className="font-medium uppercase">{o.payment_method}</p>
          <p className="text-ink-soft">Status: {o.payment_status}</p>
          {o.esewa_ref_id && <p className="text-ink-soft">eSewa ref: {o.esewa_ref_id}</p>}
          {o.paid_at && <p className="text-ink-soft">Paid: {new Date(o.paid_at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu" })}</p>}
        </section>
      </div>

      <Notes about={{ order_id: o.id }} notes={(notes ?? []) as Note[]} team={team} />
      <div className="flex flex-wrap gap-2">
        <Link href={`/admin/tasks?order=${o.id}`} className="btn-ghost">Add a task for this order</Link>
        <Link href={`/admin/approvals?order=${o.id}`} className="btn-ghost">Ask for approval</Link>
      </div>
    </div>
  );
}
