import Link from "next/link";
import CategoryBrowse from "@/components/CategoryBrowse";
import FestiveBanner from "@/components/FestiveBanner";
import Marquee from "@/components/Marquee";
import WinterOffer from "@/components/WinterOffer";
import ProductCard from "@/components/ProductCard";
import ShopLocation from "@/components/ShopLocation";
import StudioHero from "@/components/StudioHero";
import { CashIcon, PhoneIcon, SwapIcon, TruckIcon } from "@/components/Icons";
import { getHomeData, getProductBySlug } from "@/lib/data";
import { soldOutLast, stockOf } from "@/lib/card";
import { heroImagePath } from "@/lib/hero";
import { getT } from "@/lib/lang";
import { GARMENTS, studioCopy } from "@/lib/looks";
import { offer } from "@/lib/offer";
import { isPersonalTryOnEnabled, isTryOnShown, tryOnLimits } from "@/lib/personalTryonServer";
import { tryOnColors, wearerOf } from "@/lib/tryon";
import { tryOnCopy } from "@/lib/tryonCopy";
import { formatNPR, pickLang, productName } from "@/shared/format";

const ROW = 4;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ try?: string; item?: string }> }) {
  const [{ lang, t }, { categories, featured: allFeatured, newest: allNewest, front }] = await Promise.all([
    getT(),
    getHomeData(),
  ]);

  // Products without a photo are left out here; they are still in the shop.
  const newest = soldOutLast(allNewest.filter((p) => p.images[0]));
  const best = allFeatured.filter((p) => p.images[0] && stockOf(p) > 0).slice(0, ROW);
  // Featured gets its own row only when there are enough other products to fill the next section.
  const others = newest.filter((p) => stockOf(p) > 0 && !best.some((b) => b.id === p.id));
  const featured = best.length === ROW && others.length >= ROW ? best : [];
  const heroPhoto = heroImagePath();

  const { try: asked, item } = await searchParams;
  const listed = [...front, ...allNewest, ...allFeatured];
  // A card's "Try on" button can ask for a product that isn't in the lists above.
  const wanted = item && !listed.some((p) => p.slug === item) ? await getProductBySlug(String(item)) : null;

  // The rail: clothes chosen under Admin, Front page. Then garments with their own cut-out first, then any other Women or Men product with a photo and stock.
  const rail = [...new Map([...(wanted ? [wanted] : []), ...listed].map((p) => [p.slug, p])).values()].flatMap((product) => {
    const cutOut = GARMENTS.findIndex((g) => g.slug === product.slug);
    const wearer = wearerOf(product.categories?.slug);
    const chosen = Boolean(product.landing_order);
    if (!wearer || (chosen && stockOf(product) === 0) || (cutOut < 0 && (!product.images[0] || stockOf(product) === 0))) return [];
    return [{
      ...(GARMENTS[cutOut] ?? { slug: product.slug, rail: product.images[0], width: 7, height: 9, card: true }),
      // Pictures made in the admin area replace the ones above.
      ...(product.studio_rail && { rail: product.studio_rail, width: 8.5, height: 11, card: false, ownHanger: false }),
      ...(product.studio_worn && { worn: product.studio_worn }),
      id: product.id,
      name: productName(product, lang),
      price: formatNPR(product.price),
      soldOut: stockOf(product) === 0,
      wearer,
      colors: tryOnColors(product),
      chosen,
      order: chosen ? product.landing_order! - 100 : cutOut >= 0 ? cutOut : product.slug === item || product.studio_worn ? GARMENTS.length : GARMENTS.length + 1,
    }];
  });
  const garments = rail.sort((a, b) => a.order - b.order).slice(0, 12);
  // Somebody pressed "Try on" for this one, so it always gets a place.
  const asking = rail.find((g) => g.slug === item);
  if (asking && !garments.includes(asking)) garments[garments.length - 1] = asking;
  const tryOnReady = isPersonalTryOnEnabled();
  const tryOnShown = isTryOnShown();
  const categoryHref = (slug: string) =>
    categories.some((c) => c.slug === slug) ? `/shop?category=${slug}` : "/shop";

  const trust = [
    { icon: CashIcon, title: t("home.trust_cod"), sub: t("home.trust_cod_sub") },
    { icon: PhoneIcon, title: t("home.trust_esewa"), sub: t("home.trust_esewa_sub") },
    { icon: TruckIcon, title: t("home.trust_delivery") },
    { icon: SwapIcon, title: t("home.trust_returns"), sub: t("home.trust_returns_sub") },
  ];

  const stripItems = [
    ...(offer.active ? [pickLang(lang, offer.strip.en, offer.strip.ne)] : []),
    t("home.trust_esewa"),
    t("home.trust_cod"),
    t("home.trust_delivery"),
    t("home.trust_returns"),
  ];

  return (
    <>
      <StudioHero
        title={t("home.hero_title")}
        eyebrow={t("home.hero_eyebrow")}
        accent={t("home.hero_accent")}
        cta={t("home.hero_explore")}
        garments={garments}
        labels={studioCopy(lang)}
        shopHref={{ woman: categoryHref("women"), man: categoryHref("men"), couple: offer.href }}
        // Hidden on the live site until it is switched on (see AI try-on in .env.example)
        tryOn={
          tryOnShown
            ? {
                enabled: tryOnReady,
                limit: tryOnLimits().userLimit,
                labels: tryOnCopy(lang),
                open: asked === "woman" || asked === "man" || asked === "couple" ? asked : null,
                item: item ? String(item) : null,
              }
            : null
        }
      />
      {offer.snowYear ? <WinterOffer lang={lang} /> : <Marquee items={stripItems} />}

      {/* Featured */}
      {featured.length > 0 && (
        <section className="container-page pt-14 sm:pt-20">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-3xl font-bold sm:text-4xl">{t("home.featured")}</h2>
            <Link href="/shop" className="text-sm font-semibold text-brand hover:underline">
              {t("home.view_all")}
            </Link>
          </div>
          <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {featured.map((p, i) => (
              <ProductCard key={p.id} product={p} lang={lang} priority={i < 2} tryOn={tryOnShown} />
            ))}
          </div>
        </section>
      )}

      {offer.active && heroPhoto && featured.length > 0 && (
        <FestiveBanner lang={lang} photo={heroPhoto} cta={t("home.hero_cta")} offLabel={t("offer.off")} />
      )}

      {/* Shop by category: compact chips that filter the grid (first chip = newest arrivals) */}
      <CategoryBrowse
        lang={lang}
        categories={categories}
        products={newest}
        above={featured.map((p) => p.id)}
        tryOn={tryOnShown}
        labels={{ heading: t("home.categories"), newest: t("home.new"), viewAll: t("home.view_all"), empty: t("home.empty") }}
      />

      {offer.active && heroPhoto && featured.length === 0 && (
        <FestiveBanner lang={lang} photo={heroPhoto} cta={t("home.hero_cta")} offLabel={t("offer.off")} />
      )}

      {/* Trust strip */}
      <section className="mt-16 bg-sand sm:mt-24">
        <div className="container-page grid grid-cols-2 gap-x-4 gap-y-6 py-9 lg:grid-cols-4">
          {trust.map(({ icon: Icon, title, sub }) => (
            <div key={title} className={`flex gap-3 ${sub ? "items-start" : "items-center"}`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-brand">
                <Icon />
              </span>
              <div>
                <p className="text-sm font-semibold">{title}</p>
                {sub && <p className="text-xs text-ink-soft">{sub}</p>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <ShopLocation lang={lang} />
    </>
  );
}
