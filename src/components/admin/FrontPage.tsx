"use client";

import Link from "next/link";
import { useState } from "react";
import ProductImage from "@/components/ProductImage";
import { saveError } from "@/lib/adminShared";
import { FRONT_LIMIT } from "@/lib/frontPage";
import { refreshShop } from "@/lib/refreshShop";
import { createClient } from "@/lib/supabase/client";
import type { Wearer } from "@/lib/tryon";

export interface FrontItem {
  id: string;
  name: string;
  image: string | null;
  wearer: Wearer;
  /** Picture of the model wearing it. */
  worn: string | null;
  stock: number;
  active: boolean;
  place: number | null;
}
type Lists = Record<Wearer, string[]>;

const WHO: { wearer: Wearer; title: string }[] = [{ wearer: "woman", title: "Woman" }, { wearer: "man", title: "Man" }];
/** How many pictures to choose from are shown before searching. */
const SHOWN = 12;
const onSale = (p: FrontItem) => p.active && p.stock > 0;

const chosenIn = (items: FrontItem[], wearer: Wearer) =>
  items.filter((p) => p.wearer === wearer && p.place).sort((a, b) => a.place! - b.place!).map((p) => p.id);

/** Two lists, one for each model. The first one with a landing page photo is what the model wears. */
export default function FrontPage({ items }: { items: FrontItem[] }) {
  const [saved, setSaved] = useState<Lists>(() => ({ woman: chosenIn(items, "woman"), man: chosenIn(items, "man") }));
  const [lists, setLists] = useState(saved);
  const [find, setFind] = useState<Record<Wearer, string>>({ woman: "", man: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = JSON.stringify(lists) !== JSON.stringify(saved);

  function change(wearer: Wearer, next: string[]) {
    setMessage(null);
    setLists({ ...lists, [wearer]: next });
  }
  function move(wearer: Wearer, at: number, by: number) {
    const next = [...lists[wearer]];
    [next[at], next[at + by]] = [next[at + by], next[at]];
    change(wearer, next);
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().rpc("set_front_page", { p_women: lists.woman, p_men: lists.man });
    if (!error) {
      await refreshShop();
      setSaved(lists);
    }
    setMessage(error ? { ok: false, text: saveError(error) } : { ok: true, text: "Saved. Open the front page to see it." });
    setBusy(false);
  }

  return (
    <div className="space-y-8">
      {WHO.map(({ wearer, title }) => {
        const mine = items.filter((p) => p.wearer === wearer);
        const chosen = lists[wearer].flatMap((id) => mine.find((p) => p.id === id) ?? []);
        const wears = chosen.find((p) => p.worn && onSale(p));
        const word = find[wearer].trim().toLowerCase();
        // Clothes the model can really wear come first.
        const others = mine.filter((p) => onSale(p) && p.image && !lists[wearer].includes(p.id) && (!word || p.name.toLowerCase().includes(word)))
          .sort((a, b) => Number(!!b.worn) - Number(!!a.worn));
        const full = lists[wearer].length >= FRONT_LIMIT;
        return (
          <section key={wearer} aria-labelledby={`front-${wearer}`} className="card p-5">
            <h2 id={`front-${wearer}`} className="text-lg font-semibold">{title}</h2>
            <p className="mb-4 text-sm text-ink-soft">
              {chosen.length === 0
                ? "Nothing chosen. The website decides by itself, with the newest clothes."
                : wears
                  ? <>The model wears <b className="text-ink">{wears.name}</b> when the page opens.</>
                  : "None of these can be worn by the model yet, so they only hang on the rail."}
            </p>
            {chosen.length > 0 && (
              <ol className="mb-5 divide-y divide-line border-y border-line">
                {chosen.map((p, i) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                    <span className="w-5 text-center font-semibold">{i + 1}</span>
                    <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-sand">
                      <ProductImage src={p.worn ?? p.image} alt="" initial={p.name} sizes="64px" className={p.worn ? "!object-contain" : ""} />
                    </div>
                    <div className="min-w-[9rem] flex-1 text-sm">
                      <p className="font-medium leading-snug">{p.name}</p>
                      {p === wears && <p className="font-semibold text-ok">Worn by the model first</p>}
                      {!p.active ? <p className="text-brand-dark">Hidden, so customers don’t see it</p>
                        : p.stock === 0 ? <p className="text-brand-dark">Sold out, so it is not shown now</p>
                          : !p.worn && <p className="text-ink-soft">Only on the rail. <Link href={`/admin/products/${p.id}#photos`} className="font-medium text-brand-dark underline">Add a landing page photo</Link></p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" disabled={busy || i === 0} aria-label={`Earlier: ${p.name}`} onClick={() => move(wearer, i, -1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-line disabled:opacity-40">↑</button>
                      <button type="button" disabled={busy || i === chosen.length - 1} aria-label={`Later: ${p.name}`} onClick={() => move(wearer, i, 1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-line disabled:opacity-40">↓</button>
                      <button type="button" disabled={busy} aria-label={`Remove: ${p.name}`} onClick={() => change(wearer, lists[wearer].filter((id) => id !== p.id))} className="min-h-[44px] px-2 text-sm font-medium underline">Remove</button>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {full ? <p className="text-sm text-ink-soft">{FRONT_LIMIT} are chosen. Remove one to add another.</p> : (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <h3 className="font-semibold">Tap to add</h3>
                  <input type="search" className="input min-w-0 flex-1 rounded-full sm:max-w-xs" placeholder="Find a product" aria-label={`Find a product for the ${wearer}`} value={find[wearer]} onChange={(e) => setFind({ ...find, [wearer]: e.target.value })} />
                </div>
                {others.length === 0 && <p className="text-sm text-ink-soft">No other clothes in stock with a photo.</p>}
                <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-6">
                  {others.slice(0, SHOWN).map((p) => (
                    <li key={p.id}>
                      <button type="button" disabled={busy} onClick={() => change(wearer, [...lists[wearer], p.id])} className="block w-full overflow-hidden rounded-xl border border-line bg-white text-left hover:border-ink">
                        <span className="sr-only">Add: </span>
                        <span className="relative block aspect-[4/5] bg-sand">
                          <ProductImage src={p.image} alt="" initial={p.name} sizes="10rem" />
                          {p.worn && <span className="absolute left-1.5 top-1.5 rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-paper">Can be worn</span>}
                        </span>
                        {" "}
                        <span className="line-clamp-2 p-2 text-xs font-medium leading-snug">{p.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {others.length > SHOWN && <p className="mt-3 text-sm text-ink-soft">{others.length - SHOWN} more. Type a name to find them.</p>}
              </>
            )}
          </section>
        );
      })}

      {(changed || message) && (
        <div className="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-2xl bg-night p-3 pl-4 text-sm text-paper shadow-pop">
          <span role="status" className="min-w-0 flex-1">{message?.text ?? "Not saved yet"}</span>
          {changed ? (
            <>
              <button type="button" disabled={busy} onClick={() => { setLists(saved); setMessage(null); }} className="min-h-[44px] px-3 font-medium underline">Undo</button>
              <button type="button" disabled={busy} onClick={save} className="btn-brand">{busy ? "Saving…" : "Save"}</button>
            </>
          ) : message?.ok && <Link href="/" className="btn-brand">Open the front page</Link>}
        </div>
      )}
    </div>
  );
}
