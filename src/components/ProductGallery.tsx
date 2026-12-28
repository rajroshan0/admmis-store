"use client";

import { useState } from "react";
import FavouriteButton from "@/components/FavouriteButton";
import ProductImage from "@/components/ProductImage";

/** The big product photo, with small ones below it. Tapping a small one shows it big. */
export default function ProductGallery({ productId, name, images }: { productId: string; name: string; images: string[] }) {
  const [active, setActive] = useState(0);
  const label = (i: number) => (i === 0 ? name : `${name} ${i + 1}`);
  return (
    <div>
      <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-line bg-sand">
        <ProductImage key={images[active]} src={images[active]} alt={label(active)} initial={name} sizes="(min-width: 768px) 50vw, 100vw" priority />
        <FavouriteButton productId={productId} name={name} />
      </div>
      {images.length > 1 && (
        <div className="mt-3 grid grid-cols-5 gap-2 sm:gap-3">
          {images.map((src, i) => (
            <button
              key={src} type="button" aria-label={label(i)} aria-pressed={i === active} onClick={() => setActive(i)}
              className={`relative aspect-[4/5] overflow-hidden rounded-xl border-2 bg-sand transition ${i === active ? "border-ink" : "border-line hover:border-ink-mute"}`}
            >
              <ProductImage src={src} alt="" sizes="12vw" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
