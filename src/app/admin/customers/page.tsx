import Link from "next/link";
import PageTitle from "@/components/admin/PageTitle";
import { fetchAll } from "@/lib/admin";
import { isSale, showDate } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";
import { formatNPR } from "@/shared/format";
import type { Order } from "@/shared/types";

export const metadata = { title: "Customers" };

interface Profile {
  id: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  created_at: string;
}

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { supabase } = await requireAdmin();
  const q = String((await searchParams).q ?? "").trim().toLowerCase().slice(0, 60);
  const [profiles, orders] = await Promise.all([
    fetchAll<Profile>((a, b) => supabase.from("profiles").select("id, full_name, phone, role, created_at").order("created_at", { ascending: false }).order("id").range(a, b)),
    fetchAll<Order>((a, b) => supabase.from("orders")
      .select("id, user_id, status, payment_method, payment_status, total, shipping_name, shipping_phone, shipping_city, created_at")
      .order("created_at", { ascending: false }).order("id").range(a, b)),
  ]);

  const byCustomer = new Map<string, Order[]>();
  for (const o of orders) byCustomer.set(o.user_id, [...(byCustomer.get(o.user_id) ?? []), o]);
  const customers = profiles
    .map((p) => {
      const list = byCustomer.get(p.id) ?? [];
      const bought = list.filter(isSale);
      return {
        id: p.id,
        name: p.full_name?.trim() || list[0]?.shipping_name || "No name yet",
        phone: p.phone?.trim() || list[0]?.shipping_phone || "",
        city: list[0]?.shipping_city ?? "",
        orders: bought.length,
        spent: bought.reduce((sum, o) => sum + o.total, 0),
        last: list[0]?.created_at ?? null,
        admin: p.role === "admin",
      };
    })
    .filter((c) => !q || `${c.name} ${c.phone} ${c.city}`.toLowerCase().includes(q))
    .sort((a, b) => b.spent - a.spent);
  const again = customers.filter((c) => c.orders > 1).length;

  return (
    <div>
      <PageTitle title="Customers" sub={`${customers.length} ${customers.length === 1 ? "person" : "people"}, ${again} bought more than once. Best customers first.`}>
        <form action="/admin/customers">
          <input type="search" name="q" defaultValue={q} placeholder="Name, phone or city" aria-label="Find a customer" className="input w-56 rounded-full" />
        </form>
      </PageTitle>
      <ul className="card divide-y divide-line">
        {customers.length === 0 && <li className="p-8 text-center text-ink-soft">No customers found.</li>}
        {customers.slice(0, 300).map((c) => (
          <li key={c.id}>
            <Link href={`/admin/customers/${c.id}`} className="flex items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-sand/40">
              <span className="min-w-0">
                <span className="block truncate text-base font-medium">{c.name}{c.admin && <span className="text-sm font-normal text-ink-soft"> (admin)</span>}</span>
                <span className="block truncate text-ink-soft">{[c.phone, c.city].filter(Boolean).join(", ") || "No phone yet"}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-semibold">{formatNPR(c.spent)}</span>
                <span className="block text-ink-soft">{c.orders} {c.orders === 1 ? "order" : "orders"}{c.last && `, ${showDate(c.last)}`}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {customers.length > 300 && <p className="mt-3 text-sm text-ink-soft">Showing the first 300. Use the search to find others.</p>}
    </div>
  );
}
