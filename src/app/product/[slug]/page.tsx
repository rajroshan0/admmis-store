import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import AddToCart from "@/components/AddToCart";
import { CommentIcon, ReturnIcon, TruckIcon } from "@/components/Icons";
import FavouriteButton from "@/components/FavouriteButton";
import ProductCard from "@/components/ProductCard";
import { ProductColor } from "@/components/ProductColor";
import Reviews from "@/components/reviews/Reviews";
import { average } from "@/lib/reviews";
import { getReviews } from "@/lib/reviewsServer";
import { isTryOnShown } from "@/lib/personalTryonServer";
import ProductGallery from "@/components/ProductGallery";
import { getProductBySlug, getProducts } from "@/lib/data";
import { getT } from "@/lib/lang";
import { shopChatCopy } from "@/lib/shopChatCopy";
import { absoluteUrl } from "@/lib/site";
import { discountPercent, formatNPR, pickLang, productDescription, productName } from "@/shared/format";
import { releaseUnpaidOrders } from "@/lib/payments";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug).catch(() => null);
  if (!product) return { title: "Product not found" };
  const description = (product.description_en ?? "").slice(0, 160);
  return {
    title: product.name_en,
    description,
    openGraph: {
      title: product.name_en,
      description,
      images: product.images[0] ? [product.images[0]] : undefined,
    },
  };
}

export default async function ProductPage({ params, searchParams }: {
  params: Params;
  searchParams: Promise<{ color?: string | string[] }>;
}) {
  after(releaseUnpaidOrders);
  const [{ slug }, { color }] = await Promise.all([params, searchParams]);
  const wanted = typeof color === "string" ? color : undefined;
  const { lang, t } = await getT();
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  // "You may also like": same category first, topped up with newest items so there are always 4.
  const [sameCategory, everything, reviews] = await Promise.all([
    product.category_id ? getProducts({ categoryId: product.category_id, excludeId: product.id, limit: 4 }) : [],
    getProducts({ sort: "new", excludeId: product.id, limit: 28 }),
    getReviews(product.id),
  ]);
  const related = [...sameCategory, ...everything.filter((p) => !sameCategory.some((s) => s.id === p.id))].slice(0, 4);
  // ...then the rest of the shop continues below, without repeating anything already shown.
  const more = everything.filter((p) => !related.some((r) => r.id === p.id)).slice(0, 12);

  const name = productName(product, lang);
  const description = productDescription(product, lang);
  const off = discountPercent(product.price, product.compare_at_price);
  const inStock = (product.product_variants ?? []).some((v) => v.stock > 0);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name_en,
    description: product.description_en ?? undefined,
    image: product.images,
    ...(reviews.shown.length > 0 && {
      aggregateRating: { "@type": "AggregateRating", ratingValue: average(reviews.shown), reviewCount: reviews.shown.length },
    }),
    offers: {
      "@type": "Offer",
      priceCurrency: "NPR",
      price: product.price,
      availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: absoluteUrl(`/product/${product.slug}`),
    },
  };

  return (
    <div className="container-page py-6 sm:py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <nav className="mb-5 text-sm text-ink-soft" aria-label="Breadcrumb">
        <Link href="/shop" className="hover:text-brand">
          ← {t("product.back")}
        </Link>
        {product.categories && (
          <>
            <span className="mx-2">/</span>
            <Link href={`/shop?category=${product.categories.slug}`} className="hover:text-brand">
              {pickLang(lang, product.categories.name_en, product.categories.name_ne)}
            </Link>
          </>
        )}
      </nav>

      <ProductColor key={`${product.id}-${wanted}`} start={wanted ?? null}>
      <div className="grid gap-8 md:grid-cols-2 lg:gap-14">
        <ProductGallery productId={product.id} name={name} images={product.images} photoColors={product.image_colors} />

        {/* Details */}
        <div>
          <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">{name}</h1>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-3xl font-semibold">{formatNPR(product.price)}</span>
            {product.compare_at_price && product.compare_at_price > product.price && (
              <>
                <span className="text-lg text-ink-mute line-through">{formatNPR(product.compare_at_price)}</span>
                <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-sm font-semibold text-brand-dark">
                  {t("product.off", { n: off })}
                </span>
              </>
            )}
          </p>

          <AddToCart product={product} wantedColor={wanted} />
          <FavouriteButton productId={product.id} name={name} wide />
          <Link href={`/ai-fashion/shop?about=${product.slug}`} rel="nofollow" className="btn-ghost mt-3 w-full"><CommentIcon width={20} height={20} />{shopChatCopy(lang).askPhoto}</Link>
          <ul className="mt-5 space-y-2 text-sm text-ink-soft">
            <li className="flex items-center gap-2.5"><TruckIcon width={20} height={20} className="shrink-0" />{t("delivery.time")}</li>
            <li className="flex items-center gap-2.5"><ReturnIcon width={20} height={20} className="shrink-0" /><Link href="/legal/returns" className="underline underline-offset-4 hover:text-brand">{t("delivery.returns")}</Link></li>
          </ul>

          {description && (
            <section className="mt-8 border-t border-line pt-6">
              <h2 className="font-sans text-sm font-semibold uppercase tracking-wider text-ink-mute">
                {t("product.details")}
              </h2>
              <p className="mt-3 whitespace-pre-line leading-relaxed text-ink-soft">{description}</p>
            </section>
          )}
        </div>
      </div>
      </ProductColor>

      <Reviews key={product.id} productId={product.id} slug={product.slug} data={reviews} />
      {reviews.setupNote && (
        <p className="mt-3 rounded-xl bg-marigold-light px-4 py-3 text-sm">
          <b>One step left:</b> run <code>supabase/migrations/007_favourites_reviews.sql</code> in Supabase → SQL Editor to switch on
          reviews and favourites. Customers don’t see this note.
        </p>
      )}

      {related.length > 0 && (
        <section className="mt-16">
          <h2 className="text-2xl font-semibold">{t("product.related")}</h2>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} lang={lang} tryOn={isTryOnShown()} />
            ))}
          </div>
        </section>
      )}

      {more.length > 0 && (
        <section className="mt-14">
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-2xl font-semibold">{t("product.more")}</h2>
            <Link href="/shop" className="text-sm font-semibold text-brand hover:underline">
              {t("home.view_all")}
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {more.map((p) => (
              <ProductCard key={p.id} product={p} lang={lang} tryOn={isTryOnShown()} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
