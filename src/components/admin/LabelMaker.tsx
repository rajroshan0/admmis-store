"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import PriceLabel from "@/components/admin/PriceLabel";
import ProductImage from "@/components/ProductImage";
import { variantName } from "@/lib/adminShared";
import type { LabelItem } from "@/lib/itemCode";
import { createClient } from "@/lib/supabase/client";
import { discountPercent, formatNPR } from "@/shared/format";

export interface LabelProduct {
  id: string;
  name_en: string;
  price: number;
  compare_at_price: number | null;
  images: string[];
  is_active: boolean;
  product_variants: LabelItem[];
}

/** The first one is the shop's own label. */
const SIZES = [{ width: 76, height: 44 }, { width: 50, height: 30 }, { width: 40, height: 30 }, { width: 60, height: 40 }];
/** More than this at once makes the browser slow. */
const MOST = 300;

export default function LabelMaker({ products, siteUrl }: { products: LabelProduct[]; siteUrl: string }) {
  const router = useRouter();
  const [wanted, setWanted] = useState<Record<string, number>>({});
  const [find, setFind] = useState("");
  const [paper, setPaper] = useState(SIZES[0]);
  const [roll, setRoll] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const all = products.flatMap((product) => product.product_variants.map((item) => ({ product, item })));
  const old = all.filter(({ product, item }) => item.label_price !== null && item.label_price !== product.price && item.stock > 0);
  const chosen = all.filter(({ item }) => wanted[item.id] > 0);
  const count = chosen.reduce((sum, { item }) => sum + wanted[item.id], 0);
  const shown = products.filter((p) => `${p.name_en} ${p.product_variants.map((v) => v.code).join(" ")}`.toLowerCase().includes(find.trim().toLowerCase()));

  function set(items: LabelItem[], amount: (item: LabelItem) => number) {
    setMessage("");
    setAsking(false);
    setWanted((now) => ({ ...now, ...Object.fromEntries(items.map((i) => [i.id, Math.min(MOST, Math.max(0, amount(i)))])) }));
  }

  /** Remembers which price is on the labels, so a later price change can be pointed out. */
  async function printed() {
    setBusy(true);
    const supabase = createClient();
    let failed = false;
    for (const price of new Set(chosen.map((c) => c.product.price))) {
      const ids = chosen.filter((c) => c.product.price === price).map((c) => c.item.id);
      const { error } = await supabase.from("product_variants").update({ label_price: price }).in("id", ids);
      if (error) failed = true;
    }
    setBusy(false);
    if (failed) return setMessage("Could not save that. Check the internet and press Yes again.");
    setAsking(false);
    setWanted({});
    setMessage("Saved. If a price changes later, this page will tell you which labels to print again.");
    router.refresh();
  }

  const first = chosen[0] ?? all[0];
  const label = ({ product, item }: (typeof all)[number], key: string) => (
    <PriceLabel key={key} name={product.name_en} size={item.size} color={item.color} price={product.price} oldPrice={product.compare_at_price} code={item.code} paper={paper} siteUrl={siteUrl} />
  );

  if (all.length === 0) return <p className="card p-8 text-center text-ink-soft">Add a product with sizes or colours first.</p>;

  return (
    <div>
      {old.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-marigold-light px-4 py-3 text-sm">
          <span><b>{old.length} {old.length === 1 ? "label shows" : "labels show"} an old price.</b> The price changed after you printed {old.length === 1 ? "it" : "them"}.</span>
          <button type="button" className="btn-ghost" onClick={() => { setWanted({}); set(old.map((o) => o.item), (i) => i.stock); }}>Choose these</button>
        </div>
      )}

      <section className="card mb-5 grid gap-6 p-5 md:grid-cols-[1fr_auto]">
        <div className="space-y-4">
          <div role="group" aria-label="Print on">
            <p className="label">Print on</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={!roll} className={`chip min-h-[44px] ${roll ? "" : "chip-active"}`} onClick={() => setRoll(false)}>Normal A4 paper</button>
              <button type="button" aria-pressed={roll} className={`chip min-h-[44px] ${roll ? "chip-active" : ""}`} onClick={() => setRoll(true)}>Label printer</button>
            </div>
          </div>
          <div role="group" aria-label="Label size">
            <p className="label">Label size (mm)</p>
            <div className="flex flex-wrap gap-2">
              {SIZES.map((s) => (
                <button key={s.width} type="button" aria-pressed={s === paper} className={`chip min-h-[44px] ${s === paper ? "chip-active" : ""}`} onClick={() => setPaper(s)}>{s.width} × {s.height}</button>
              ))}
            </div>
          </div>
          <p className="text-sm text-ink-soft">
            {roll ? `In the print window, choose your label printer and the paper size ${paper.width} × ${paper.height} mm. ` : ""}Keep Scale at 100%, or the QR code may be too small to scan.
          </p>
          <p className="text-sm text-ink-soft">For a sale label, open the product and fill in its old price. The label then shows it crossed out.</p>
        </div>
        <div>
          <p className="label">How it looks</p>
          <div className="w-fit max-w-full overflow-x-auto rounded-lg border border-line bg-white">{label(first, "preview")}</div>
        </div>
      </section>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a product or code" aria-label="Find a product or code" className="input max-w-sm flex-1" />
        <button type="button" className="btn-ghost" onClick={() => set(shown.flatMap((p) => p.product_variants), (i) => i.stock)}>One label for each piece in stock</button>
      </div>

      {shown.length === 0 && <p className="card p-8 text-center text-ink-soft">No products found.</p>}
      <ul className="space-y-3">
        {shown.map((p) => (
          <li key={p.id} className="card p-4">
            <div className="flex items-center gap-3">
              <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-sand">
                <ProductImage src={p.images[0]} alt="" initial={p.name_en} sizes="48px" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-snug">{p.name_en}</p>
                <p className="text-sm text-ink-soft">{formatNPR(p.price)}{discountPercent(p.price, p.compare_at_price) > 0 && <> <s>{formatNPR(p.compare_at_price!)}</s> · Sale label</>}{!p.is_active && " · Hidden, so only staff can open its label"}</p>
              </div>
              {p.product_variants.length > 0 && <button type="button" className="studio-link shrink-0 !text-sm" onClick={() => set(p.product_variants, (i) => i.stock)}>Match stock</button>}
            </div>
            {p.product_variants.length === 0 && <p className="mt-2 text-sm text-ink-soft">No sizes or colours yet. Add them on the product page.</p>}
            <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
              {p.product_variants.map((v) => (
                <label key={v.id} className="flex items-center gap-3 text-sm">
                  <input
                    type="number" inputMode="numeric" min={0} max={MOST} aria-label={`Labels: ${p.name_en}, ${variantName(v)}`} placeholder="0"
                    value={wanted[v.id] || ""} onChange={(e) => set([v], () => Math.floor(Number(e.target.value)) || 0)}
                    className="input !min-h-[44px] !w-20 shrink-0 !px-2.5 tabular-nums"
                  />
                  <span className="min-w-0 leading-tight">
                    <span className="block font-medium">{variantName(v)}</span>
                    <span className="text-ink-soft">{v.code} · {v.stock} in stock</span>
                  </span>
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>

      {(count > 0 || message) && (
        <div className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-night p-3 pl-4 text-sm text-paper shadow-pop">
          <span role="status" className="min-w-0 flex-1">
            {message || (asking ? "Did the labels print well?" : count > MOST ? `${count} labels. Please print at most ${MOST} at a time.` : `${count} ${count === 1 ? "label" : "labels"}`)}
          </span>
          {asking ? (
            <>
              <button type="button" disabled={busy} onClick={() => { setAsking(false); setMessage(""); }} className="min-h-[44px] px-3 font-medium underline">No</button>
              <button type="button" disabled={busy} onClick={printed} className="btn-brand">{busy ? "Saving…" : "Yes"}</button>
            </>
          ) : count > 0 && (
            <>
              <button type="button" onClick={() => setWanted({})} className="min-h-[44px] px-3 font-medium underline">Clear</button>
              <button type="button" disabled={count > MOST} onClick={() => { window.print(); setAsking(true); }} className="btn-brand">Print</button>
            </>
          )}
        </div>
      )}

      {/* The paper itself, straight in <body> so that nothing else of the site is printed. */}
      {mounted && count > 0 && count <= MOST && createPortal(
        <div className={`label-sheet ${roll ? "is-roll" : "is-paper"}`}>
          <style>{`@page { size: ${roll ? `${paper.width}mm ${paper.height}mm` : "A4"}; margin: ${roll ? 0 : "10mm"}; }`}</style>
          {chosen.flatMap((c) => Array.from({ length: wanted[c.item.id] }, (_, i) => label(c, `${c.item.id}-${i}`)))}
        </div>,
        document.body,
      )}
    </div>
  );
}
