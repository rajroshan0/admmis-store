"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckIcon } from "@/components/Icons";
import ProductImage from "@/components/ProductImage";
import { useCart } from "@/components/CartProvider";
import { useLang } from "@/components/LangProvider";
import type { StylistAnswer } from "@/lib/aiFashion";
import type { AiFashionCopy } from "@/lib/aiFashionCopy";
import { bySize, LOW_STOCK, stockOf } from "@/lib/card";
import { photoOf } from "@/lib/colorPhotos";
import { productHref } from "@/lib/tryon";
import { formatNPR, productName } from "@/shared/format";
import type { Product } from "@/shared/types";

/** The real products of an outfit, with the total and the stylist's tips. */
export default function OutfitCards({ answer, labels }: { answer: StylistAnswer; labels: AiFashionCopy }) {
  return (
    <>
      {answer.items.length > 0 && (
        <>
          <ul className="ai-cards mt-4">
            {answer.items.map(({ product, color }) => (
              <OutfitCard key={product.id} product={product} color={color} labels={labels} />
            ))}
          </ul>
          <p className="mt-3 flex items-baseline justify-between gap-4 rounded-xl bg-sand px-4 py-3">
            <span className="text-sm font-medium">{labels.total}</span>
            <span className="text-lg font-bold">{formatNPR(answer.total)}</span>
          </p>
        </>
      )}
      {answer.tips.length > 0 && (
        <div className="mt-4">
          <h3 className="font-sans text-sm font-semibold">{labels.tips}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-soft marker:text-brand">
            {answer.tips.map((tip) => <li key={tip}>{tip}</li>)}
          </ul>
        </div>
      )}
      {answer.colours.length > 0 && (
        <p className="mt-3 text-sm">
          <span className="font-semibold">{labels.colours}:</span> <span className="text-ink-soft">{answer.colours.join(", ")}</span>
        </p>
      )}
    </>
  );
}

function OutfitCard({ product, color, labels }: { product: Product; color: string | null; labels: AiFashionCopy }) {
  const { t, lang } = useLang();
  const cart = useCart();
  const name = productName(product, lang);
  const options = (product.product_variants ?? []).filter((v) => v.stock > 0 && (!color || v.color?.trim() === color));
  const sizes = [...new Set(options.flatMap((v) => v.size ?? []))].sort(bySize);
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0] : null);
  const [added, setAdded] = useState(false);
  const variant = sizes.length > 0 ? options.find((v) => v.size === size) : options[0];
  const inCart = cart.lines.find((l) => l.variantId === variant?.id)?.quantity ?? 0;
  const stock = stockOf(product);

  function add() {
    if (!variant) return;
    cart.add({
      variantId: variant.id, productId: product.id, slug: product.slug, name_en: product.name_en, name_ne: product.name_ne,
      price: product.price, size: variant.size, color: variant.color, image: photoOf(product, variant.color) ?? product.images[0] ?? null, quantity: 1, maxStock: variant.stock,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  }

  return (
    <li className="flex gap-3 rounded-2xl border border-line bg-white p-3 sm:gap-4">
      <Link href={productHref(product.slug, color)} tabIndex={-1} aria-hidden="true" className="relative h-32 w-24 shrink-0 overflow-hidden rounded-xl bg-sand">
        <ProductImage src={photoOf(product, color) ?? product.images[0]} alt="" initial={name} sizes="6rem" />
      </Link>
      <div className="min-w-0 flex-1">
        <h3 className="font-sans text-[15px] font-semibold leading-snug">{name}</h3>
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{formatNPR(product.price)}</span>
          {product.compare_at_price && product.compare_at_price > product.price && (
            <span className="text-sm text-ink-mute line-through">{formatNPR(product.compare_at_price)}</span>
          )}
          <span className={`text-xs font-semibold ${stock === 0 || stock <= LOW_STOCK ? "text-brand-dark" : "text-ok"}`}>
            {stock === 0 ? t("product.sold_out") : stock <= LOW_STOCK ? t("product.low_stock", { n: stock }) : t("product.in_stock")}
          </span>
        </p>
        {color && <p className="text-sm text-ink-soft">{t("product.color")}: {color}</p>}
        {sizes.length > 1 && (
          <div role="group" aria-label={`${t("product.size")}: ${name}`} className="mt-2 flex flex-wrap gap-1.5">
            {sizes.map((s) => (
              <button key={s} type="button" aria-pressed={s === size} onClick={() => setSize(s)} className={`chip !min-h-[36px] min-w-[2.75rem] justify-center !px-3 ${s === size ? "chip-active" : ""}`}>
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {stock > 0 && (
            <button type="button" onClick={add} disabled={!variant || inCart >= variant.stock} className="btn-primary !px-4">
              {added && <CheckIcon width={18} height={18} />}
              <span aria-live="polite">{added ? t("product.added") : variant ? t("product.add") : labels.pickSize}</span>
            </button>
          )}
          <Link href={productHref(product.slug, color)} aria-label={`${labels.view}: ${name}`} className="studio-link text-brand-dark">{labels.view}</Link>
        </div>
      </div>
    </li>
  );
}
