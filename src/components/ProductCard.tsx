import Image from "next/image";
import Link from "next/link";
import FavouriteButton from "@/components/FavouriteButton";
import { StarIcon } from "@/components/Icons";
import ProductImage from "@/components/ProductImage";
import { LOW_STOCK, optionsOf, stockOf } from "@/lib/card";
import { studioCopy } from "@/lib/looks";
import { reviewsCopy } from "@/lib/reviewsCopy";
import { tryOnHref } from "@/lib/tryon";
import { discountPercent, formatNPR, productName } from "@/shared/format";
import { translate } from "@/shared/i18n";
import type { Lang, Product } from "@/shared/types";

const MAX_DOTS = 5;

export default function ProductCard({
  product,
  lang,
  priority = false,
  tryOn = false,
}: {
  product: Product;
  lang: Lang;
  priority?: boolean;
  /** True when customers can use try-on. The button then shows on clothes that support it. */
  tryOn?: boolean;
}) {
  const name = productName(product, lang);
  const off = discountPercent(product.price, product.compare_at_price);
  const stock = stockOf(product);
  const isNew = Date.now() - new Date(product.created_at).getTime() < 14 * 24 * 3600 * 1000;
  const { colors, sizes } = optionsOf(product);
  const studio = tryOn ? tryOnHref(product) : null;
  const second = product.images[1];

  // One label at most, so the clothes stay visible.
  const label =
    stock === 0
      ? { text: translate(lang, "product.sold_out"), style: "bg-ink text-paper" }
      : off > 0
        ? { text: translate(lang, "product.off", { n: off }), style: "bg-brand text-white" }
        : isNew
          ? { text: translate(lang, "product.new"), style: "bg-marigold text-night" }
          : null;

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white transition focus-within:shadow-card hover:shadow-card">
      <div className="relative aspect-[4/5] overflow-hidden bg-sand">
        <ProductImage
          src={product.images[0]}
          alt=""
          initial={name}
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
          priority={priority}
          className={`transition duration-500 group-hover:scale-105 ${stock === 0 ? "opacity-60" : ""}`}
        />
        {/* Only downloaded when a mouse points at the card. */}
        {second && stock > 0 && <Image src={second} alt="" fill sizes="25vw" className="card-second object-cover" />}
        {label && (
          <span className={`absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-xs font-bold ${label.style}`}>{label.text}</span>
        )}
        <FavouriteButton productId={product.id} name={name} />
        {studio && (
          <Link
            href={studio}
            aria-label={`${studioCopy(lang).tryOn}: ${name}`}
            className="absolute bottom-0 right-0 z-10 flex min-h-[44px] items-end p-2.5"
          >
            <span className="rounded-full bg-white/95 px-3.5 py-2 text-xs font-semibold text-ink shadow-card transition hover:bg-ink hover:text-paper">
              {studioCopy(lang).tryOn}
            </span>
          </Link>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <h3 className="line-clamp-2 text-[15px] font-medium leading-snug">
          {/* The whole card opens the product; the try-on button sits above this link. */}
          <Link href={`/product/${product.slug}`} className="after:absolute after:inset-0 after:rounded-2xl">
            {name}
          </Link>
        </h3>
        {product.rating && (
          <p className="mt-1.5 flex items-center gap-1 text-xs">
            <StarIcon width={15} height={15} className="text-marigold-dark" />
            <span aria-hidden="true"><b>{product.rating.average.toFixed(1)}</b>/5.0 <span className="text-ink-soft">({product.rating.count})</span></span>
            <span className="sr-only">
              {reviewsCopy(lang).stars.replace("{n}", product.rating.average.toFixed(1))}, {product.rating.count === 1 ? reviewsCopy(lang).countOne : reviewsCopy(lang).count.replace("{n}", String(product.rating.count))}
            </span>
          </p>
        )}
        {(colors.length > 0 || sizes.length > 0) && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-soft">
            {colors.length > 0 && (
              <span className="flex items-center gap-1.5">
                <span className="sr-only">
                  {translate(lang, "product.color")}: {colors.map((c) => c.name.toLowerCase()).join(", ")}
                </span>
                <span aria-hidden="true" className="flex items-center gap-1.5">
                  {colors.slice(0, MAX_DOTS).map((c) =>
                    c.dot ? (
                      <span key={c.name} className="h-3.5 w-3.5 rounded-full border border-ink/25" style={{ backgroundColor: c.dot }} />
                    ) : (
                      <span key={c.name} className="capitalize">{c.name.toLowerCase()}</span>
                    ),
                  )}
                  {colors.length > MAX_DOTS && <span>+{colors.length - MAX_DOTS}</span>}
                </span>
              </span>
            )}
            {sizes.length > 0 && (
              <span>
                <span className="sr-only">{translate(lang, "product.size")}: </span>
                {sizes.join(" · ")}
              </span>
            )}
          </div>
        )}
        <div className="mt-auto pt-2">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-semibold">{formatNPR(product.price)}</span>
            {product.compare_at_price && product.compare_at_price > product.price && (
              <span className="text-sm text-ink-mute line-through">{formatNPR(product.compare_at_price)}</span>
            )}
          </p>
          {stock > 0 && stock <= LOW_STOCK && (
            <p className="mt-0.5 text-xs font-semibold text-brand-dark">{translate(lang, "product.low_stock", { n: stock })}</p>
          )}
        </div>
      </div>
    </article>
  );
}
