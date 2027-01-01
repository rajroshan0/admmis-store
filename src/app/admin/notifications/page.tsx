import NeedsCodes from "@/components/admin/NeedsCodes";
import OfferSender from "@/components/admin/OfferSender";
import PageTitle from "@/components/admin/PageTitle";
import { showDate } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";
import { stockOf } from "@/lib/card";
import { getCategories, getProducts } from "@/lib/data";
import type { SentOffer } from "@/lib/pushOffers";
import { pushMissing } from "@/lib/pushServer";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("push_offers").select("id, title, body, link, created_at, devices, arrived").order("created_at", { ascending: false }).limit(20);
  const title = <PageTitle title="Notifications" sub="Send an offer to the phones of customers who said yes. Order news and chat answers go out by themselves." />;
  if (pushMissing(error)) return <div>{title}<NeedsCodes file="018_notifications.sql" what="Then customers can turn on notifications." /></div>;

  const count = (offers: boolean) => {
    const query = createAdminClient().from("push_devices").select("id", { count: "exact", head: true });
    return offers ? query.eq("offers", true) : query;
  };
  const [{ count: all }, { count: wanting }, categories, products] = await Promise.all([count(false), count(true), getCategories(), getProducts({ sort: "new", limit: 200 })]);
  const sent = (data ?? []) as SentOffer[];

  return (
    <div className="max-w-3xl space-y-6">
      {title}
      <dl className="grid grid-cols-2 gap-3">
        {[["Devices with notifications on", all], ["Want offers", wanting]].map(([label, n]) => (
          <div key={label} className="card p-4"><dt className="text-sm text-ink-soft">{label}</dt><dd className="text-2xl font-semibold">{n ?? 0}</dd></div>
        ))}
      </dl>
      <OfferSender
        devices={wanting ?? 0}
        categories={categories.map((c) => ({ link: `/shop?category=${c.slug}`, name: c.name_en }))}
        products={products.filter((p) => p.images[0] && stockOf(p) > 0).map((p) => ({ link: `/product/${p.slug}`, name: p.name_en, image: p.images[0] }))}
      />
      <section>
        <h2 className="mb-3 text-lg font-semibold">Sent offers</h2>
        {sent.length === 0 ? <p className="text-sm text-ink-soft">None yet.</p> : (
          <ul className="card divide-y divide-line">
            {sent.map((o) => (
              <li key={o.id} className="p-4 text-sm">
                <p className="font-semibold">{o.title}</p>
                <p className="text-ink-soft">{o.body}</p>
                <p className="mt-1 text-xs text-ink-soft">{showDate(o.created_at, true)} · {o.arrived === null ? `Sending to ${o.devices}…` : `Sent to ${o.arrived} of ${o.devices} devices`}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
