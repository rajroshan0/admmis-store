"use client";

import Link from "next/link";
import { useState } from "react";
import ProductImage from "@/components/ProductImage";
import { stockOf } from "@/lib/card";
import { colorsWithoutPhoto } from "@/lib/colorPhotos";
import { wornPhoto } from "@/lib/frontPage";
import { wearerOf } from "@/lib/tryon";
import { formatNPR } from "@/shared/format";
import type { Product } from "@/shared/types";
import { VIEW_COOKIE, type View } from "@/lib/productView";

const missesLanding = (p: Product) =>
  wearerOf(p.categories?.slug) !== null && !wornPhoto(p);

const FILTERS: { label: string; test: (p: Product) => boolean }[] = [
  { label: "All", test: () => true },
  { label: "Sold out", test: (p) => stockOf(p) === 0 },
  { label: "Hidden", test: (p) => !p.is_active },
  { label: "No photo", test: (p) => p.images.length === 0 },
  { label: "No landing page photo", test: missesLanding },
  // Only once the shop can remember the colour of a photo.
  { label: "Colour without a photo", test: (p) => !!p.image_colors && p.images.length > 0 && colorsWithoutPhoto(p).length > 0 },
];

const VIEWS: { view: View; label: string; icon: React.ReactNode }[] = [
  { view: "grid", label: "Pictures", icon: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" /> },
  { view: "list", label: "List", icon: <path d="M4 6h16M4 12h16M4 18h16" /> },
];

/** All products as pictures or as a list. The choice is remembered on this device. */
export default function ProductBrowser({ products, start }: { products: Product[]; start: View }) {
  const [view, setView] = useState(start);
  const [filter, setFilter] = useState(0);
  const [q, setQ] = useState("");

  function show(next: View) {
    setView(next);
    document.cookie = `${VIEW_COOKIE}=${next}; path=/admin; max-age=31536000; samesite=lax`;
  }

  const word = q.trim().toLowerCase();
  const list = products.filter((p) => FILTERS[filter].test(p) && (!word || `${p.name_en} ${p.name_ne ?? ""} ${p.categories?.name_en ?? ""}`.toLowerCase().includes(word)));
  const stockText = (p: Product) => (stockOf(p) === 0 ? "Sold out" : `${stockOf(p)} in stock`);

  return (
    <div>
      <div className="mb-3 flex gap-2">
        <input type="search" className="input min-w-0 flex-1 rounded-full sm:max-w-xs" placeholder="Find a product" aria-label="Find a product" value={q} onChange={(e) => setQ(e.target.value)} />
        <div role="group" aria-label="View" className="ml-auto flex shrink-0 rounded-full border border-line bg-white p-0.5">
          {VIEWS.map((v) => (
            <button key={v.view} type="button" aria-pressed={view === v.view} onClick={() => show(v.view)} className={`flex min-h-[40px] items-center gap-2 rounded-full px-4 text-sm font-medium ${view === v.view ? "bg-ink text-paper" : "hover:bg-sand"}`}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{v.icon}</svg>
              <span className="max-sm:sr-only">{v.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Show" className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((f, i) => {
          const n = products.filter(f.test).length;
          return (i === 0 || n > 0) && (
            <button key={f.label} type="button" aria-pressed={i === filter} onClick={() => setFilter(i)} className={`chip min-h-[44px] ${i === filter ? "chip-active" : ""}`}>{f.label} {n}</button>
          );
        })}
      </div>

      {list.length === 0 && <p className="card p-8 text-center text-ink-soft">{products.length === 0 ? "No products yet. Add your first one." : "No products found."}</p>}
      {view === "grid" ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {list.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/products/${p.id}`} className="card block h-full overflow-hidden hover:border-ink">
                <div className={`relative aspect-[4/5] bg-sand ${p.is_active ? "" : "opacity-50"}`}>
                  <ProductImage src={p.images[0]} alt="" initial={p.name_en} sizes="16rem" />
                </div>
                <div className="p-3 text-sm">
                  <p className="font-medium leading-snug">{p.name_en}</p>
                  <p className="mt-1 font-semibold">{formatNPR(p.price)}</p>
                  <p className={stockOf(p) === 0 ? "font-semibold text-brand-dark" : "text-ink-soft"}>{stockText(p)}{!p.is_active && ", hidden"}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul className={list.length > 0 ? "card divide-y divide-line" : ""}>
          {list.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/products/${p.id}`} className="flex items-center gap-4 p-4 hover:bg-sand/30">
                <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg bg-sand">
                  <ProductImage src={p.images[0]} alt="" initial={p.name_en} sizes="56px" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.name_en}</p>
                  <p className="text-sm text-ink-soft">{p.categories?.name_en ?? "No category"}, {formatNPR(p.price)}</p>
                </div>
                <div className="text-right text-sm">
                  <p className={stockOf(p) === 0 ? "font-semibold text-brand-dark" : ""}>{stockText(p)}</p>
                  {!p.is_active && <p className="text-ink-soft">Hidden</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
