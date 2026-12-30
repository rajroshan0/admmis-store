import Link from "next/link";
import { notFound } from "next/navigation";
import StaffSwitch from "@/components/admin/StaffSwitch";
import Notes, { type Note } from "@/components/admin/Notes";
import { getTeam } from "@/lib/admin";
import { isSale, showDate } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";
import { formatNPR, isValidNepalMobile } from "@/shared/format";
import type { Order } from "@/shared/types";

export const metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireAdmin();
  const [{ data: profile }, { data }, { data: notes }, team, staff] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
    supabase.from("orders").select("*, order_items(*)").eq("user_id", id).order("created_at", { ascending: false }).limit(200),
    supabase.from("admin_notes").select("id, body, author, created_at").eq("customer_id", id).order("created_at"),
    getTeam(supabase),
    supabase.from("shop_staff").select("user_id").eq("user_id", id).maybeSingle(),
  ]);
  if (!profile) notFound();
  const orders = (data ?? []) as unknown as Order[];
  const bought = orders.filter(isSale);
  const phone = profile.phone?.trim() || orders[0]?.shipping_phone || "";
  const address = [profile.address, profile.city, profile.district].filter(Boolean).join(", ")
    || (orders[0] ? [orders[0].shipping_address, orders[0].shipping_city, orders[0].shipping_district].filter(Boolean).join(", ") : "");

  return (
    <div className="max-w-3xl space-y-5">
      <Link href="/admin/customers" className="text-sm text-ink-soft hover:text-brand">← All customers</Link>
      <div>
        <h1 className="text-3xl font-semibold">{profile.full_name?.trim() || orders[0]?.shipping_name || "No name yet"}</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {bought.length} {bought.length === 1 ? "order" : "orders"}, {formatNPR(bought.reduce((sum, o) => sum + o.total, 0))} spent. Joined {showDate(profile.created_at)}.
        </p>
        {address && <p className="mt-1 text-sm">{address}</p>}
        {phone && (
          <p className="mt-3 flex flex-wrap items-center gap-2">
            <a href={`tel:${phone}`} className="btn-primary">Call {phone}</a>
            {isValidNepalMobile(phone) && <a href={`https://wa.me/977${phone.replace(/\D/g, "").slice(-10)}`} target="_blank" rel="noreferrer" className="btn-ghost">WhatsApp</a>}
          </p>
        )}
      </div>
      {/* Left out until 012_shop_sales.sql has been run. Admins can always sell. */}
      {!staff.error && profile.role !== "admin" && <StaffSwitch key={String(Boolean(staff.data))} userId={id} on={Boolean(staff.data)} />}
      <Notes about={{ customer_id: id }} notes={(notes ?? []) as Note[]} team={team} />
      <section>
        <h2 className="mb-2 text-lg font-semibold">Orders</h2>
        {orders.length === 0 ? <p className="text-sm text-ink-soft">No orders yet.</p> : (
          <ul className="card divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders/${o.id}`} className="flex justify-between gap-4 px-4 py-3 text-sm hover:bg-sand/40">
                  <span className="min-w-0">
                    <span className="block font-medium">#{o.order_number}, {showDate(o.created_at)}</span>
                    <span className="block text-ink-soft">{(o.order_items ?? []).map((i) => `${i.name} × ${i.quantity}`).join(", ")}</span>
                  </span>
                  <span className="shrink-0 text-right"><span className="block font-semibold">{formatNPR(o.total)}</span><span className="block capitalize text-ink-soft">{o.status}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
