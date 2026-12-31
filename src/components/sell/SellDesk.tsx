"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MinusIcon, PlusIcon, TrashIcon } from "@/components/Icons";
import ProductImage from "@/components/ProductImage";
import QrCamera from "@/components/QrCamera";
import { variantName } from "@/lib/adminShared";
import { readCode } from "@/lib/itemCode";
import { discountOf, PAYMENTS, type ShopItem, type ShopPayment } from "@/lib/sell";
import { fill, type SellCopy } from "@/lib/sellCopy";
import { refreshShop } from "@/lib/refreshShop";
import { createClient } from "@/lib/supabase/client";
import { formatNPR } from "@/shared/format";

interface Line extends ShopItem {
  quantity: number;
}
/** Kept on this phone, so a scan with the phone's own camera adds to the sale that is open. */
interface Draft {
  /** Names this one sale, so it can never be saved twice. */
  key: string;
  lines: Line[];
  discount: string;
  unit: "rs" | "percent";
  payment: ShopPayment | null;
  /** True after the internet stopped while saving. Nothing may change until we know. */
  unsure: boolean;
}

const fresh = (): Draft => ({ key: crypto.randomUUID(), lines: [], discount: "", unit: "rs", payment: null, unsure: false });

function readDraft(store: string): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(store) ?? "null") as Draft | null;
    if (saved?.key && Array.isArray(saved.lines)) return { ...fresh(), ...saved };
  } catch {
    /* start with an empty sale */
  }
  return fresh();
}

export default function SellDesk({ userId, add, limit, words }: {
  userId: string;
  /** A code from a label that was scanned with the phone's own camera. */
  add: string | null;
  /** The biggest discount in percent. Null for admins. */
  limit: number | null;
  words: SellCopy;
}) {
  const router = useRouter();
  const store = `admmis-sell-${userId}`;
  const [draft, setDraft] = useState<Draft | null>(null);
  const now = useRef<Draft | null>(null);
  const [text, setText] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const started = useRef(false);

  function change(next: Partial<Draft>) {
    now.current = { ...(now.current ?? fresh()), ...next };
    setDraft(now.current);
    try {
      localStorage.setItem(store, JSON.stringify(now.current));
    } catch {
      /* storage blocked: the sale still works while the page is open */
    }
  }
  const bad = (message: string) => setNote({ ok: false, text: message });

  async function look(codes: string[]): Promise<ShopItem[] | null> {
    const { data, error } = await createClient().rpc("shop_items", { p_codes: codes });
    if (!error) return data as ShopItem[];
    bad(/not_allowed|JWT/i.test(error.message) ? words.signedOut : words.offline);
    return null;
  }

  /** Today's prices and stock for everything in the sale. */
  async function refresh() {
    const lines = now.current?.lines ?? [];
    if (lines.length === 0) return;
    const items = await look(lines.map((l) => l.code));
    if (items) change({ lines: now.current!.lines.map((l) => ({ ...l, ...(items.find((i) => i.code === l.code) ?? { stock: 0 }) })) });
  }

  async function addCode(value: string) {
    if (now.current?.unsure) return;
    const code = readCode(value);
    if (!code) return bad(words.notCode);
    const items = await look([code]);
    if (!items) return;
    const item = items[0];
    if (!item) return bad(fill(words.noItem, { code }));
    const lines = now.current?.lines ?? [];
    const quantity = (lines.find((l) => l.code === code)?.quantity ?? 0) + 1;
    const name = `${item.name}, ${variantName(item)}`;
    if (quantity > item.stock) return bad(fill(words.noStock, { name, n: item.stock }));
    change({ lines: quantity > 1 ? lines.map((l) => (l.code === code ? { ...item, quantity } : l)) : [...lines, { ...item, quantity }] });
    navigator.vibrate?.(80);
    setNote({ ok: true, text: fill(words.added, { name }) });
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    change(readDraft(store));
    void (async () => {
      if (!now.current!.unsure) await refresh();
      if (add) {
        // Out of the address first, so that reloading the page does not add it again.
        window.history.replaceState(null, "", "/sell");
        await addCode(add);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!draft) return <div className="card min-h-[12rem]" />;

  const { lines, unit, payment, unsure } = draft;
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const off = discountOf(draft.discount, unit, subtotal);
  const over = off !== null && limit !== null && off * 100 > limit * subtotal;
  const short = lines.find((l) => l.quantity > l.stock);
  const ready = lines.length > 0 && !short && off !== null && !over && payment !== null;

  async function finish() {
    const sale = now.current!;
    if (busy || !sale.payment) return;
    setBusy(true);
    setNote(null);
    setScanning(false);
    const { data, error, status } = await createClient().rpc("shop_sell", {
      p_key: sale.key,
      p_items: sale.lines.map((l) => ({ code: l.code, quantity: l.quantity })),
      p_discount: off ?? 0,
      p_payment: sale.payment,
      p_total: subtotal - (off ?? 0),
    });
    if (!error) {
      void refreshShop();
      change(fresh());
      return router.push(`/sell/sale/${(data as { id: string }).id}`);
    }
    setBusy(false);
    // No clear answer from the database: the sale may or may not be saved.
    if (!status || status >= 500) {
      change({ unsure: true });
      return bad(words.unsure);
    }
    change({ unsure: false });
    const why = error.message;
    if (why.includes("price_changed")) {
      await refresh();
      return bad(words.changed);
    }
    if (why.includes("out_of_stock") || why.includes("item_unavailable")) {
      setNote(null);
      return refresh();
    }
    if (why.includes("discount_limit")) return bad(fill(words.overLimit, { n: limit ?? 0 }));
    bad(/not_allowed|JWT/i.test(why) ? words.signedOut : words.failed);
  }

  const setQuantity = (code: string, quantity: number) => {
    setNote(null);
    change({ lines: quantity < 1 ? lines.filter((l) => l.code !== code) : lines.map((l) => (l.code === code ? { ...l, quantity } : l)) });
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    void addCode(text);
    setText("");
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        <section className="card p-5" aria-label={words.scan}>
          {scanning && <QrCamera onRead={(seen) => void addCode(seen)} onProblem={(p) => { setScanning(false); bad(words.camera[p]); }} />}
          <button type="button" disabled={unsure} className={`${scanning ? "btn-ghost" : "btn-brand"} w-full sm:w-auto`} onClick={() => { setNote(null); setScanning(!scanning); }}>
            {scanning ? words.close : words.scan}
          </button>
          <form onSubmit={submit} className="mt-4 flex items-end gap-3">
            <div className="min-w-0 flex-1">
              <label className="label" htmlFor="sell-code">{words.type}</label>
              <input id="sell-code" disabled={unsure} className="input uppercase placeholder:normal-case" value={text} onChange={(e) => setText(e.target.value)} placeholder="A1042" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={300} />
            </div>
            <button type="submit" disabled={unsure} className="btn-ghost">{words.add}</button>
          </form>
          <p role="status" className={`text-sm font-medium [&:not(:empty)]:mt-3 ${note?.ok ? "text-ok" : "text-brand-dark"}`}>{note?.text}</p>
        </section>

        {lines.length === 0 ? <p className="rounded-2xl border border-dashed border-line py-10 text-center text-ink-soft">{words.empty}</p> : (
          <ul className="card divide-y divide-line">
            {lines.map((l) => (
              <li key={l.code} className="flex gap-3 p-4">
                <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg bg-sand">
                  <ProductImage src={l.image} alt="" initial={l.name} sizes="56px" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-3">
                    <p className="font-medium leading-snug">{l.name}</p>
                    <p className="shrink-0 font-semibold">{formatNPR(l.price * l.quantity)}</p>
                  </div>
                  <p className="text-sm text-ink-soft">{variantName(l)} · {l.code} · {fill(words.left, { n: l.stock })}</p>
                  {l.quantity > l.stock && <p role="alert" className="mt-1 text-sm font-medium text-brand-dark">{l.stock === 0 ? words.gone : fill(words.noStock, { name: l.name, n: l.stock })}</p>}
                  <div className="mt-2 flex items-center gap-1">
                    <button type="button" disabled={unsure || l.quantity === 1} aria-label={`${words.less}: ${l.name}`} onClick={() => setQuantity(l.code, l.quantity - 1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-line disabled:opacity-40"><MinusIcon /></button>
                    <span className="w-9 text-center font-semibold tabular-nums">{l.quantity}</span>
                    <button type="button" disabled={unsure || l.quantity >= l.stock} aria-label={`${words.more}: ${l.name}`} onClick={() => setQuantity(l.code, l.quantity + 1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-line disabled:opacity-40"><PlusIcon /></button>
                    <button type="button" disabled={unsure} aria-label={`${words.remove}: ${l.name}`} onClick={() => setQuantity(l.code, 0)} className="ml-auto flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-sand"><TrashIcon /></button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <section className="card space-y-5 p-5 lg:sticky lg:top-24" aria-label={words.total}>
          <div>
            <label className="label" htmlFor="sell-discount">{words.discount}</label>
            <div className="flex gap-2">
              <input id="sell-discount" disabled={unsure} inputMode="numeric" className="input min-w-0 flex-1" placeholder="0" maxLength={8} value={draft.discount} aria-describedby="sell-discount-help" onChange={(e) => { setNote(null); change({ discount: e.target.value }); }} />
              {(["rs", "percent"] as const).map((u) => (
                <button key={u} type="button" disabled={unsure} aria-pressed={unit === u} onClick={() => change({ unit: u })} className={`chip min-h-[44px] min-w-[3rem] justify-center ${unit === u ? "chip-active" : ""}`}>{u === "rs" ? "Rs." : "%"}</button>
              ))}
            </div>
            <p id="sell-discount-help" className={`mt-1.5 text-sm ${off === null || over ? "font-medium text-brand-dark" : "text-ink-soft"}`}>
              {off === null ? words.badDiscount : over ? fill(words.overLimit, { n: limit! }) : limit !== null ? fill(words.limit, { n: limit }) : ""}
            </p>
          </div>
          <div role="group" aria-label={words.paid}>
            <p className="label">{words.paid}</p>
            <div className="grid grid-cols-2 gap-2">
              {PAYMENTS.map((p) => (
                <button key={p} type="button" disabled={unsure} aria-pressed={payment === p} onClick={() => change({ payment: p })} className={`chip min-h-[48px] justify-center ${payment === p ? "chip-active" : ""}`}>{words.payments[p]}</button>
              ))}
            </div>
            {payment && payment !== "cash" && <p className="mt-2 text-sm text-ink-soft">{words.checkPaid}</p>}
          </div>
          <dl className="space-y-1 border-t border-line pt-4">
            {(off ?? 0) > 0 && (
              <>
                <div className="flex justify-between text-sm"><dt>{words.subtotal}</dt><dd>{formatNPR(subtotal)}</dd></div>
                <div className="flex justify-between text-sm"><dt>{words.discount}</dt><dd>−{formatNPR(off!)}</dd></div>
              </>
            )}
            <div className="flex items-baseline justify-between"><dt className="font-semibold">{words.total}</dt><dd className="text-3xl font-semibold">{formatNPR(subtotal - (off ?? 0))}</dd></div>
          </dl>
          <button type="button" disabled={busy || (!unsure && !ready)} onClick={() => void finish()} className="btn-brand min-h-[52px] w-full text-base">
            {busy ? words.saving : unsure ? words.retry : words.finish}
          </button>
          {!unsure && !busy && (
            <button type="button" onClick={() => { setNote(null); change(fresh()); }} className="studio-link w-full justify-center !text-sm">{words.clear}</button>
          )}
        </section>
      )}
    </div>
  );
}
