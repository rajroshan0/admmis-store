"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import ProductImage from "@/components/ProductImage";
import { saveError, variantName } from "@/lib/adminShared";
import { refreshShop } from "@/lib/refreshShop";
import { createClient } from "@/lib/supabase/client";
import { formatNPR } from "@/shared/format";
import type { Product } from "@/shared/types";

type Field = "price" | "compare_at_price" | "cost" | "stock";
const LABELS: Record<Exclude<Field, "stock">, string> = { price: "Price", compare_at_price: "Old price", cost: "Cost price" };

export default function StockTable({ products, costs }: { products: Product[]; costs: Record<string, number> }) {
  const router = useRouter();
  // Only what was typed, as "field:id" -> text.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function type(field: Field, id: string, saved: number | null, text: string) {
    const key = `${field}:${id}`;
    setMessage(null);
    setEdits((now) => {
      const next = { ...now, [key]: text };
      if (text.trim() === String(saved ?? "")) delete next[key];
      return next;
    });
  }

  const input = (field: Field, id: string, saved: number | null, label: string) => {
    const key = `${field}:${id}`;
    return (
      <input
        aria-label={label}
        inputMode="numeric"
        value={edits[key] ?? String(saved ?? "")}
        onChange={(e) => type(field, id, saved, e.target.value)}
        className={`input !min-h-[44px] !px-2.5 !py-1.5 tabular-nums ${key in edits ? "!border-brand bg-brand-light" : ""}`}
      />
    );
  };

  async function save() {
    const changes = Object.entries(edits).map(([key, text]) => {
      const [field, id] = key.split(":") as [Field, string];
      return { key, field, id, text: text.trim() };
    });
    // "Old price" and "Cost price" may be emptied; price and stock always need a number.
    const wrong = changes.some((c) => !(/^\d{1,8}$/.test(c.text) || (c.text === "" && (c.field === "cost" || c.field === "compare_at_price"))));
    if (wrong) return setMessage({ ok: false, text: "Please use whole numbers only, without commas." });

    setBusy(true);
    const supabase = createClient();
    const left = { ...edits };
    const problems: string[] = [];
    for (const { key, field, id, text } of changes) {
      const value = text === "" ? null : Number(text);
      if (field === "stock") {
        const variant = products.flatMap((p) => p.product_variants ?? []).find((v) => v.id === id)!;
        // Saves only if nobody bought one in the meantime, so a sale is never undone.
        const { data, error } = await supabase.from("product_variants").update({ stock: value }).eq("id", id).eq("stock", variant.stock).select("id");
        if (error) problems.push(saveError(error));
        else {
          if (data.length === 0) {
            const name = products.find((p) => p.id === variant.product_id)?.name_en;
            problems.push(`${name}, ${variantName(variant)}: the stock changed while you were typing, probably because of an order. Check the new number and type it again.`);
          }
          delete left[key];
        }
      } else {
        const { error } =
          field !== "cost"
            ? await supabase.from("products").update({ [field]: value }).eq("id", id)
            : value === null
              ? await supabase.from("product_costs").delete().eq("product_id", id)
              : await supabase.from("product_costs").upsert({ product_id: id, cost: value, updated_at: new Date().toISOString() });
        if (error) problems.push(saveError(error));
        else delete left[key];
      }
    }
    await refreshShop();
    setEdits(left);
    setBusy(false);
    setMessage(problems.length > 0 ? { ok: false, text: [...new Set(problems)].join(" ") } : { ok: true, text: "Saved." });
    router.refresh();
  }

  const shown = products.filter((p) => p.name_en.toLowerCase().includes(find.trim().toLowerCase()));
  const count = Object.keys(edits).length;

  return (
    <div>
      <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a product" aria-label="Find a product" className="input mb-4 max-w-sm" />
      {shown.length === 0 && <p className="card p-8 text-center text-ink-soft">No products found.</p>}
      <ul className="space-y-3">
        {shown.map((p) => {
          const now = (field: Exclude<Field, "stock">, saved: number | null) => Number(edits[`${field}:${p.id}`] ?? saved ?? 0);
          const cost = now("cost", costs[p.id] ?? null);
          const profit = now("price", p.price) - cost;
          return (
            <li key={p.id} id={p.id} className="card scroll-mt-24 p-4 xl:grid xl:grid-cols-[14rem_19rem_1fr] xl:items-start xl:gap-6">
              <div className="flex items-center gap-3">
                <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-sand">
                  <ProductImage src={p.images[0]} alt="" initial={p.name_en} sizes="48px" />
                </div>
                <div className="min-w-0">
                  <p className="font-medium leading-snug">{p.name_en}</p>
                  <p className="text-sm text-ink-soft">
                    {cost > 0 && Number.isFinite(profit)
                      ? profit >= 0 ? `Profit ${formatNPR(profit)} each` : <span className="font-semibold text-brand-dark">Loss {formatNPR(-profit)} each</span>
                      : "Add the cost to see profit"}
                    {!p.is_active && " · Hidden"}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 xl:mt-0">
                {(["price", "compare_at_price", "cost"] as const).map((field) => (
                  <div key={field}>
                    <span className="mb-1 block text-xs text-ink-soft">{LABELS[field]}</span>
                    {input(field, p.id, field === "cost" ? costs[p.id] ?? null : p[field], `${LABELS[field]}: ${p.name_en}`)}
                  </div>
                ))}
              </div>
              <div className="mt-3 xl:mt-0">
                <span className="mb-1 block text-xs text-ink-soft">Stock</span>
                {(p.product_variants ?? []).length === 0 && <p className="text-sm text-ink-soft">No sizes or colours yet. Add them on the product page.</p>}
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                  {(p.product_variants ?? []).map((v) => (
                    <div key={v.id} className="flex items-center gap-2">
                      <div className="w-16 shrink-0">{input("stock", v.id, v.stock, `Stock: ${p.name_en}, ${variantName(v)}`)}</div>
                      <span className={`text-sm leading-tight ${v.stock === 0 ? "font-semibold text-brand-dark" : ""}`}>{variantName(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {(count > 0 || message) && (
        <div className="sticky bottom-4 mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-night p-3 pl-4 text-sm text-paper shadow-pop">
          <span role="status" className="min-w-0 flex-1">{message?.text ?? `${count} ${count === 1 ? "change" : "changes"} not saved yet`}</span>
          {count > 0 && (
            <>
              <button type="button" disabled={busy} onClick={() => { setEdits({}); setMessage(null); }} className="min-h-[44px] px-3 font-medium underline">Undo</button>
              <button type="button" disabled={busy} onClick={save} className="btn-brand">{busy ? "Saving…" : "Save"}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
