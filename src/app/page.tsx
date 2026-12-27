import Link from "next/link";
import CategoryBrowse from "@/components/CategoryBrowse";
import FestiveBanner from "@/components/FestiveBanner";
import Marquee from "@/components/Marquee";
import ProductCard from "@/components/ProductCard";
import StudioHero from "@/components/StudioHero";
import { CashIcon, PhoneIcon, SwapIcon, TruckIcon } from "@/components/Icons";
import { getCategories, getProducts, getSettings, totalStock } from "@/lib/data";
import { heroImagePath } from "@/lib/hero";
import { getT } from "@/lib/lang";
import { GARMENTS, studioCopy } from "@/lib/looks";
import { offer } from "@/lib/offer";
import { isPersonalTryOnEnabled, tryOnLimits } from "@/lib/personalTryonServer";
import { wearerOf } from "@/lib/tryon";
import { tryOnCopy } from "@/lib/tryonCopy";
import { formatNPR, pickLang, productName } from "@/shared/format";
import type { Product } from "@/shared/types";

/** Products with a photo and stock come first; otherwise the order is unchanged. */
function readyFirst(products: Product[]): Product[] {
  const score = (p: Product) => (p.images.length > 0 ? 2 : 0) + (totalStock(p) > 0 ? 1 : 0);
  return [...products].sort((a, b) => score(b) - score(a));
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ try?: string }> }) {
  const { lang, t } = await getT();
  const [categories, allFeatured, allNewest, settings] = await Promise.all([
    getCategories(),
    getProducts({ featured: true, limit: 12 }),
    getProducts({ sort: "new", limit: 40 }),
    getSettings(),
  ]);

  const featured = readyFirst(allFeatured).slice(0, 4);
  const newest = readyFirst(allNewest);
  const heroPhoto = heroImagePath();

  // The rail: garments with their own cut-out first, then any other Women or Men product with a photo and stock.
  const rail = [...new Map([...allNewest, ...allFeatured].map((p) => [p.slug, p])).values()].flatMap((product) => {
    const cutOut = GARMENTS.findIndex((g) => g.slug === product.slug);
    const wearer = wearerOf(product.categories?.slug);
    if (!wearer || (cutOut < 0 && (!product.images[0] || totalStock(product) === 0))) return [];
    const colors = (product.product_variants ?? []).flatMap((v) => (v.stock > 0 && v.color ? [v.color.trim()] : []));
    return [{
      ...(GARMENTS[cutOut] ?? { slug: product.slug, rail: product.images[0], width: 7, height: 9, card: true }),
      id: product.id,
      name: productName(product, lang),
      price: formatNPR(product.price),
      soldOut: totalStock(product) === 0,
      wearer,
      // Try-on needs a product photo to copy the garment from.
      colors: product.images[0] ? [...new Set(colors)] : [],
      order: cutOut < 0 ? GARMENTS.length : cutOut,
    }];
  });
  const garments = rail.sort((a, b) => a.order - b.order).slice(0, 12);
  const tryOnReady = isPersonalTryOnEnabled();
  const asked = (await searchParams).try;
  const categoryHref = (slug: string) =>
    categories.some((c) => c.slug === slug) ? `/shop?category=${slug}` : "/shop";

  const freeOver = formatNPR(settings.free_shipping_over);
  const trust = [
    { icon: CashIcon, title: t("home.trust_cod"), sub: t("home.trust_cod_sub") },
    { icon: PhoneIcon, title: t("home.trust_esewa"), sub: t("home.trust_esewa_sub") },
    { icon: TruckIcon, title: t("home.trust_delivery"), sub: t("home.trust_delivery_sub", { amount: freeOver }) },
    { icon: SwapIcon, title: t("home.trust_returns"), sub: t("home.trust_returns_sub") },
  ];

  const stripItems = [
    ...(offer.active ? [pickLang(lang, offer.strip.en, offer.strip.ne)] : []),
    t("home.trust_esewa"),
    t("home.trust_cod"),
    `${t("home.trust_delivery")} · ${t("home.trust_delivery_sub", { amount: freeOver })}`,
    t("home.trust_returns"),
  ];

  return (
    <>
      <StudioHero
        title={t("home.hero_title")}
        sub={t("home.hero_sub")}
        cta={t("home.hero_cta")}
        garments={garments}
        labels={studioCopy(lang)}
        shopHref={{ woman: categoryHref("women"), man: categoryHref("men"), couple: offer.href }}
        // Hidden on the live site until it is switched on (see AI try-on in .env.example)
        tryOn={
          tryOnReady || process.env.NODE_ENV === "development"
            ? {
                enabled: tryOnReady,
                limit: tryOnLimits().userLimit,
                labels: tryOnCopy(lang),
                open: asked === "woman" || asked === "man" || asked === "couple" ? asked : null,
              }
            : null
        }
      />
      <Marquee items={stripItems} />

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
              <ProductCard key={p.id} product={p} lang={lang} priority={i < 2} />
            ))}
          </div>
        </section>
      )}

      {offer.active && heroPhoto && (
        <FestiveBanner lang={lang} photo={heroPhoto} cta={t("home.hero_cta")} offLabel={t("offer.off")} />
      )}

      {/* Shop by category: compact chips that filter the grid (first chip = newest arrivals) */}
      <CategoryBrowse
        lang={lang}
        categories={categories}
        products={newest}
        labels={{ heading: t("home.categories"), newest: t("home.new"), viewAll: t("home.view_all"), empty: t("home.empty") }}
      />

      {/* Trust strip */}
      <section className="mt-16 bg-sand sm:mt-24">
        <div className="container-page grid grid-cols-2 gap-x-4 gap-y-6 py-9 lg:grid-cols-4">
          {trust.map(({ icon: Icon, title, sub }) => (
            <div key={title} className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-brand">
                <Icon />
              </span>
              <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-xs text-ink-soft">{sub}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
