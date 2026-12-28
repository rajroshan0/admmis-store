"use client";

import { useState } from "react";
import { DOTS } from "@/lib/card";
import { variantName } from "@/lib/adminShared";
import { COLORS, colorsIn, PIECES, same, SIZE_SETS, sizesIn, toggleOption, unique, type VariantRow } from "@/lib/productOptions";

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`chip min-h-[44px] min-w-[44px] justify-center gap-2 ${on ? "chip-active" : ""}`}>
      {children}
    </button>
  );
}

function AddOwn({ label, onAdd }: { label: string; onAdd: (value: string) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    if (text.trim()) onAdd(text.trim());
    setText("");
  };
  return (
    <span className="flex">
      <input
        className="input !w-32 rounded-l-full rounded-r-none border-r-0 !px-4 text-sm" placeholder={label} aria-label={label} maxLength={40}
        value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
      />
      <button type="button" onClick={add} className="min-h-[44px] rounded-r-full border border-line bg-white px-4 text-sm font-semibold hover:border-ink">Add</button>
    </span>
  );
}

/** Sizes, colours and pieces by tapping. Every chosen size is combined with every chosen colour. */
export default function VariantPicker({ rows, onChange, category, used }: {
  rows: VariantRow[];
  onChange: (rows: VariantRow[]) => void;
  category: string | null;
  /** Sizes and colours of the shop's other products, most used first. */
  used: { sizes: string[]; colors: string[] };
}) {
  const sizes = sizesIn(rows);
  const colors = colorsIn(rows);
  const [picked, setPicked] = useState<string | null>(null);
  const guess = SIZE_SETS.find((s) => sizes.some((x) => s.sizes.some((y) => same(x, y))))?.key ?? (category === "kids" ? "kids" : "letters");
  const set = SIZE_SETS.find((s) => s.key === (picked ?? guess))!;
  const [box, setBox] = useState<number | null>(null);

  const listed: string[] = SIZE_SETS.flatMap((s) => [...s.sizes]);
  const sizeChoices = unique([...set.sizes, ...sizes, ...used.sizes.filter((s) => !listed.some((l) => same(l, s))).slice(0, 6)]);
  const colorChoices = unique([...COLORS, ...colors, ...used.colors.slice(0, 8)]);
  const toggle = (field: "size" | "color", value: string) => { setBox(null); onChange(toggleOption(rows, field, value)); };
  const add = (field: "size" | "color", value: string) => { if (!rows.some((r) => same(r[field], value))) toggle(field, value); };

  const order = (r: VariantRow) => colors.findIndex((c) => same(c, r.color)) * 100 + sizes.findIndex((s) => same(s, r.size));
  const shown = rows.map((row, i) => ({ row, i })).sort((a, b) => order(a.row) - order(b.row));
  const setStock = (test: (i: number) => boolean, stock: string) => onChange(rows.map((r, i) => (test(i) ? { ...r, stock } : r)));
  const empty = rows.filter((r) => !r.stock.trim()).length;
  const current = box === null ? undefined : rows[box];

  function tapPieces(n: number) {
    if (current) {
      setStock((i) => i === box, String(n));
      const next = shown.slice(shown.findIndex((s) => s.i === box) + 1).find((s) => !s.row.stock.trim());
      if (next) setBox(next.i);
    } else setStock((i) => !rows[i].stock.trim(), String(n));
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-x-4">
          <h3 className="text-sm font-medium text-ink-soft">Sizes</h3>
          <div role="group" aria-label="Kind of sizes" className="flex flex-wrap gap-x-4">
            {SIZE_SETS.map((s) => (
              <button key={s.key} type="button" aria-pressed={s === set} onClick={() => setPicked(s.key)} className={`min-h-[44px] text-sm ${s === set ? "font-semibold underline underline-offset-4" : "text-ink-soft hover:text-ink"}`}>{s.label}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {sizeChoices.map((s) => <Choice key={s} on={sizes.some((x) => same(x, s))} onClick={() => toggle("size", s)}>{s}</Choice>)}
          <AddOwn label="Other size" onAdd={(v) => add("size", v)} />
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium text-ink-soft">Colours</h3>
        <div className="flex flex-wrap gap-2">
          {colorChoices.map((c) => (
            <Choice key={c} on={colors.some((x) => same(x, c))} onClick={() => toggle("color", c)}>
              {DOTS[c.toLowerCase()] && <span aria-hidden="true" className="h-4 w-4 rounded-full border border-ink/20 ring-1 ring-white/70" style={{ background: DOTS[c.toLowerCase()] }} />}
              <span className="first-letter:uppercase">{c}</span>
            </Choice>
          ))}
          <AddOwn label="Other colour" onAdd={(v) => add("color", v)} />
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium text-ink-soft">Pieces in stock</h3>
        {rows.length === 0 ? (
          <p className="rounded-xl bg-sand/60 px-4 py-3 text-sm">
            Tap the sizes and colours you have.{" "}
            <button type="button" className="font-semibold underline underline-offset-4" onClick={() => onChange([{ size: "", color: "", stock: "" }])}>It has no size or colour</button>
          </p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {PIECES.map((n) => <Choice key={n} on={current?.stock.trim() === String(n)} onClick={() => tapPieces(n)}>{n}</Choice>)}
            </div>
            <p className="mb-3 text-sm text-ink-soft" role="status">
              {current ? (
                <>
                  For <b className="text-ink">{variantName(current)}</b>.{" "}
                  {current.stock.trim() && rows.length > 1 && (
                    <button type="button" className="min-h-[44px] font-semibold text-ink underline underline-offset-4" onClick={() => setStock(() => true, current.stock)}>Put {current.stock} in every box</button>
                  )}
                </>
              ) : empty > 0 ? `Tap a number to fill ${empty === 1 ? "the empty box" : `all ${empty} empty boxes`}, or tap one box first.` : "Tap a box, then a number. You can also type."}
            </p>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {shown.map(({ row, i }) => (
                <li key={row.id ?? `${row.size}|${row.color}`} className={`flex items-center gap-2 rounded-xl border bg-white py-1 pl-3 pr-1 ${box === i ? "border-ink" : "border-line"}`}>
                  <label htmlFor={`stock-${i}`} className="min-w-0 flex-1 break-words text-sm">{variantName(row)}</label>
                  <input
                    id={`stock-${i}`} inputMode="numeric" autoComplete="off" placeholder="?"
                    className="min-h-[44px] w-14 rounded-lg bg-sand/60 text-center font-semibold focus:outline-none focus:ring-2 focus:ring-ink"
                    value={row.stock} onFocus={(e) => { setBox(i); e.target.select(); }} onChange={(e) => setStock((x) => x === i, e.target.value)}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
