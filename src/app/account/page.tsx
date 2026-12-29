import type { Metadata } from "next";
import Link from "next/link";
import AccountLooks from "@/components/AccountLooks";
import AccountTabs from "@/components/account/AccountTabs";
import { AboutForm, AddressForm, StyleForm } from "@/components/account/ProfileForms";
import ProfileHeader from "@/components/account/ProfileHeader";
import SettingsPanel from "@/components/account/SettingsPanel";
import { formatDate, orderStage, StatusBadge } from "@/components/OrderBits";
import ProductCard from "@/components/ProductCard";
import ProductImage from "@/components/ProductImage";
import { getAccount, getProfileDetails, getPurchases, getRecommendations } from "@/lib/account";
import { accountCopy } from "@/lib/accountCopy";
import { isAiFashionEnabled, isAiFashionShown } from "@/lib/aiFashionServer";
import { requireUser } from "@/lib/auth";
import { profileCopy } from "@/lib/profileCopy";
import { shop } from "@/lib/shop";
import { site } from "@/lib/site";
import { getFavourites } from "@/lib/reviewsServer";
import { reviewsCopy } from "@/lib/reviewsCopy";
import { getT } from "@/lib/lang";
import { isPersonalTryOnEnabled, isTryOnShown } from "@/lib/personalTryonServer";
import { productHref } from "@/lib/tryon";
import { tryOnCopy } from "@/lib/tryonCopy";
import { formatNPR } from "@/shared/format";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser("/account");
  const { lang, t } = await getT();
  const labels = accountCopy(lang);
  const words = reviewsCopy(lang);
  const text = profileCopy(lang);
  const [account, details, purchases, favourites] = await Promise.all([
    getAccount(user.id), getProfileDetails(user.id), getPurchases(user.id), getFavourites(user.id),
  ]);
  const recommended = await getRecommendations(purchases);
  const { name, phone, address, city, district } = account;

  const things = (
    <div className="space-y-12">
      <section id="favourites" className="scroll-mt-24">
        <h2 className="text-2xl font-semibold">{words.favourites}</h2>
        {favourites.length === 0 ? (
          <p className="mt-3 text-ink-soft">{words.noFavourites}</p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
            {favourites.map((p) => <ProductCard key={p.id} product={p} lang={lang} tryOn={isTryOnShown()} />)}
          </div>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-x-4">
          <h2 className="text-2xl font-semibold">{labels.bought}</h2>
          <Link href="/cart#orders" className="studio-link text-brand-dark">{labels.allOrders}</Link>
        </div>
        {purchases.length === 0 ? (
          <div className="mt-3">
            <p className="text-ink-soft">{labels.nothing}</p>
            <Link href="/shop" className="btn-primary mt-4">{labels.shop}</Link>
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {purchases.slice(0, 8).map((p) => (
              <li key={p.id} className="flex gap-4 py-4">
                <div className="relative h-28 w-[5.6rem] shrink-0 overflow-hidden rounded-xl bg-sand">
                  <ProductImage src={p.image ?? p.product?.images[0]} alt={p.name} sizes="90px" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <p className="font-semibold">{p.name}</p>
                    <StatusBadge status={orderStage(p)} lang={lang} />
                  </div>
                  <p className="mt-0.5 text-sm text-ink-soft">
                    {[p.size, p.color, p.quantity > 1 && labels.quantity.replace("{n}", String(p.quantity))].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-sm">
                    {formatNPR(p.unit_price * p.quantity)} <span className="text-ink-soft">· {formatDate(p.date, lang)}</span>
                  </p>
                  <p className="flex flex-wrap gap-x-4">
                    <Link href={`/orders/${p.order_id}`} className="studio-link">
                      {labels.order.replace("{n}", String(p.orderNumber))}
                    </Link>
                    {p.product && (
                      <Link href={productHref(p.product.slug, p.color)} className="studio-link text-brand-dark">{labels.again}</Link>
                    )}
                    {p.product && p.status === "delivered" && (
                      <Link href={`/product/${p.product.slug}#reviews`} className="studio-link text-brand-dark">{words.write}</Link>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {isPersonalTryOnEnabled() && <AccountLooks labels={labels} text={tryOnCopy(lang)} />}

      {recommended.length > 0 && (
        <section>
          <h2 className="text-2xl font-semibold">{purchases.length > 0 ? labels.forYou : labels.newIn}</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {recommended.map((p) => (
              <ProductCard key={p.id} product={p} lang={lang} tryOn={isTryOnShown()} />
            ))}
          </div>
        </section>
      )}
    </div>
  );

  return (
    <div className="ai-page">
      <div className="container-page pb-12 pt-6 sm:pt-8">
        <ProfileHeader
          userId={user.id}
          name={name}
          username={details?.username ?? ""}
          about={details?.about ?? ""}
          since={labels.since.replace("{date}", formatDate(user.created_at, lang))}
          photo={{ path: account.avatarPath, url: account.avatarUrl }}
          cover={details && { path: details.coverPath, url: details.coverUrl }}
          labels={labels}
          text={text}
        />
        {!details && process.env.NODE_ENV === "development" && (
          <p className="mt-4 rounded-2xl bg-marigold-light px-4 py-3 text-sm font-medium">{labels.setup}</p>
        )}
        <AccountTabs
          title={t("account.title")}
          labels={text.tabs}
          things={things}
          profile={
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <AboutForm userId={user.id} email={user.email ?? ""} name={name} phone={phone} details={details} text={text} />
              <div className="space-y-5">
                {details && <StyleForm userId={user.id} details={details} text={text} />}
                {account.canSaveAll && <AddressForm userId={user.id} place={{ address, city, district }} text={text} />}
              </div>
            </div>
          }
          settings={
            <SettingsPanel
              userId={user.id}
              personalize={details && details.personalize}
              aiChat={isAiFashionEnabled()}
              aiHref={isAiFashionShown() ? "/ai-fashion" : "/?try=couple"}
              support={{
                phone: site.supportPhone,
                phoneShown: site.supportPhone === shop.phone ? shop.phoneShown : site.supportPhone,
                email: site.supportEmail,
                hours: shop[lang].hours,
              }}
              text={text}
            />
          }
        />
      </div>
    </div>
  );
}
