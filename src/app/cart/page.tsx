import type { Metadata } from "next";
import { after } from "next/server";
import CartAddress from "@/components/CartAddress";
import CartView from "@/components/CartView";
import { isOpen } from "@/components/OrderBits";
import OrderCard, { ORDER_CARD_COLUMNS } from "@/components/OrderCard";
import ProductCard from "@/components/ProductCard";
import { getAccount } from "@/lib/account";
import { getSessionUser } from "@/lib/auth";
import { getProducts, getSettings, totalStock } from "@/lib/data";
import { getT } from "@/lib/lang";
import { isTryOnShown } from "@/lib/personalTryonServer";
import { reviewsCopy } from "@/lib/reviewsCopy";
import { getFavourites } from "@/lib/reviewsServer";
import { createClient } from "@/lib/supabase/server";
import type { Order } from "@/shared/types";
import { releaseUnpaidOrders } from "@/lib/payments";

export const metadata: Metadata = { title: "Cart" };

const GRID = 8;

async function getOrders(userId: string): Promise<Order[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("orders").select(ORDER_CARD_COLUMNS)
    // Admins may read every order; this page is only for your own.
    .eq("user_id", userId).order("created_at", { ascending: false });
  return (data ?? []) as unknown as Order[];
}

/** The cart, the customer's orders, and products to carry on with. */
export default async function CartPage({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  after(releaseUnpaidOrders);
  const [{ t, lang }, { payment }, settings, user, newest] = await Promise.all([
    getT(), searchParams, getSettings(), getSessionUser(), getProducts({ sort: "new", limit: 40 }),
  ]);
  const [account, orders, favourites] = user
    ? await Promise.all([getAccount(user.id), getOrders(user.id), getFavourites(user.id)])
    : [null, [], []];
  const open = orders.filter(isOpen);
  const past = orders.filter((o) => !isOpen(o));
  const liked = new Set(favourites.map((p) => p.id));
  const others = newest.filter((p) => !liked.has(p.id) && totalStock(p) > 0)
    .sort((a, b) => Number(b.images.length > 0) - Number(a.images.length > 0));
  const tryOn = isTryOnShown();

  const cards = (list: Order[]) => <ul className="space-y-4">{list.map((o) => <li key={o.id}><OrderCard order={o} lang={lang} /></li>)}</ul>;
  // Favourites first, then other products to fill the grid.
  const products = [...favourites, ...others].slice(0, Math.max(GRID, favourites.length));

  return (
    <div className="container-page py-8 sm:py-12">
      <h1 className="mb-6 text-3xl font-semibold sm:text-4xl">{t(user ? "cart.title_orders" : "cart.title")}</h1>
      {payment === "invalid" && <p role="status" className="mb-6 rounded-xl bg-brand-light px-4 py-3 text-sm font-medium text-brand-dark">{t("orders.payment_pending")}</p>}
      {user && account?.canSaveAll && (
        <CartAddress
          userId={user.id}
          details={{ name: account.name, phone: account.phone, address: account.address, city: account.city, district: account.district }}
        />
      )}
      <CartView settings={settings} isLoggedIn={!!user} />
      {user && (
        <section id="orders" className="mt-14 max-w-3xl scroll-mt-24">
          <h2 className="mb-4 text-2xl font-semibold">{t("nav.orders")}</h2>
          {orders.length === 0 ? <p className="text-ink-soft">{t("orders.empty")}</p> : open.length === 0 && <p className="text-ink-soft">{t("orders.no_active")}</p>}
          {cards(open)}
          {past.length > 0 && (
            <details className="mt-4">
              <summary className="flex min-h-[44px] w-fit cursor-pointer items-center font-semibold text-brand-dark">{t("orders.history_title")} ({past.length})</summary>
              <div className="mt-2">{cards(past)}</div>
            </details>
          )}
        </section>
      )}
      {products.length > 0 && (
        <section className="mt-14">
          <h2 className="text-2xl font-semibold">{favourites.length > 0 ? reviewsCopy(lang).favouritesAndMore : t("product.related")}</h2>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {products.map((p) => <ProductCard key={p.id} product={p} lang={lang} tryOn={tryOn} />)}
          </div>
        </section>
      )}
    </div>
  );
}
