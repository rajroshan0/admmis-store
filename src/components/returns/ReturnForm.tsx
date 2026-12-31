"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MinusIcon, PlusIcon } from "@/components/Icons";
import { variantName } from "@/lib/adminShared";
import { readCode } from "@/lib/itemCode";
import type { Piece } from "@/lib/returns";
import type { ReturnsCopy } from "@/lib/returnsCopy";
import { PAYMENTS, type ShopItem, type ShopPayment } from "@/lib/sell";
import { fill } from "@/lib/sellCopy";
import { refreshShop } from "@/lib/refreshShop";
import { createClient } from "@/lib/supabase/client";
import { formatNPR } from "@/shared/format";

/** One thing that was bought, and how many of it the customer still has. */
export interface ReturnLine {
  id: string;
  name: string;
  size: string | null;
  color: string | null;
  left: number;
}

function Stepper({ name, value, max, disabled, words, onChange }: { name: string; value: number; max: number; disabled: boolean; words: ReturnsCopy; onChange: (n: number) => void }) {
  const button = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line disabled:opacity-40";
  return (
    <div className="flex shrink-0 items-center">
      <button type="button" className={button} disabled={disabled || value === 0} aria-label={`${words.less}: ${name}`} onClick={() => onChange(value - 1)}><MinusIcon /></button>
      <span className="w-9 text-center font-semibold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={button} disabled={disabled || value >= max} aria-label={`${words.more}: ${name}`} onClick={() => onChange(value + 1)}><PlusIcon /></button>
    </div>
  );
}

/** Writes down a return or an exchange. The database counts the money, here it is only shown. */
export default function ReturnForm({ of, lines, pieces, deliveryFee, words }: {
  of: { sale: string } | { order: string };
  lines: ReturnLine[];
  pieces: Piece[];
  /** 0 when there was none, or when it was already given back. */
  deliveryFee: number;
  words: ReturnsCopy;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** Names this one return, so it can never be saved twice. */
  const [key, setKey] = useState("");
  const [back, setBack] = useState<Record<string, number>>({});
  const [given, setGiven] = useState<(Piece & { quantity: number })[]>([]);
  const [restock, setRestock] = useState(true);
  const [delivery, setDelivery] = useState(false);
  const [method, setMethod] = useState<ShopPayment | null>(null);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [unsure, setUnsure] = useState(false);
  const [round, setRound] = useState(0);
  const [quote, setQuote] = useState<{ for: string; money: number | null; problem: string } | null>(null);

  const label = (p: { name: string; size: string | null; color: string | null }) => `${p.name}, ${variantName(p)}`;
  const chosen = lines.map((l) => ({ item: l.id, quantity: back[l.id] ?? 0 })).filter((l) => l.quantity > 0);
  const ask = {
    p_sale: "sale" in of ? of.sale : null,
    p_order: "order" in of ? of.order : null,
    p_back: chosen,
    p_restock: restock,
    p_out: given.map((g) => ({ code: g.code, quantity: g.quantity })),
    p_delivery: delivery,
  };
  const asked = chosen.length > 0 ? `${round}${JSON.stringify(ask)}` : "";
  const answer = quote?.for === asked ? quote : null;

  const explain = (message: string) => {
    const [, why, code] = /(out_of_stock|item_unavailable):(\w+)/.exec(message) ?? [];
    return why ? fill(why === "out_of_stock" ? words.noStock : words.noItem, { code }) : words.failed;
  };

  // Asks the database for the amount, a moment after the last change.
  useEffect(() => {
    if (!open || !asked || unsure) return;
    let over = false;
    const timer = setTimeout(async () => {
      const { data, error } = await createClient().rpc("make_return", { ...ask, p_key: crypto.randomUUID(), p_method: null, p_expected: null });
      if (!over) setQuote({ for: asked, money: error ? null : (data as { money: number }).money, problem: error ? explain(error.message) : "" });
    }, 250);
    return () => {
      over = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, asked, unsure]);

  function start() {
    setKey(crypto.randomUUID());
    setBack(lines.length === 1 && lines[0].left === 1 ? { [lines[0].id]: 1 } : {});
    setGiven([]);
    setRestock(true);
    setDelivery(false);
    setMethod(null);
    setText("");
    setNote("");
    setUnsure(false);
    setQuote(null);
    setOpen(true);
  }

  function give(piece: Piece) {
    setNote("");
    setGiven((list) => (list.some((g) => g.code === piece.code) ? list : [...list, { ...piece, quantity: 1 }]));
  }

  async function giveCode() {
    if (!text.trim()) return;
    const code = readCode(text);
    if (!code) return setNote(words.notCode);
    const { data, error } = await createClient().rpc("shop_items", { p_codes: [code] });
    const item = (data as ShopItem[] | null)?.[0];
    if (error) return setNote(words.failed);
    if (!item) return setNote(fill(words.noItem, { code }));
    if (item.stock < 1) return setNote(fill(words.noStock, { code }));
    setText("");
    give(item);
  }

  async function save() {
    if (busy || answer?.money == null) return;
    setBusy(true);
    setNote("");
    const { error, status } = await createClient().rpc("make_return", { ...ask, p_key: key, p_method: answer.money === 0 ? null : method, p_expected: answer.money });
    setBusy(false);
    if (!error) {
      void refreshShop();
      setOpen(false);
      return router.refresh();
    }
    // No clear answer from the database: it may or may not be saved.
    if (!status || status >= 500) {
      setUnsure(true);
      return setNote(words.unsure);
    }
    setUnsure(false);
    setRound(round + 1);
    setNote(error.message.includes("price_changed") ? words.changed : explain(error.message));
  }

  if (!open) return <button type="button" onClick={start} className="btn-ghost">{words.open}</button>;

  const locked = busy || unsure;
  const money = answer?.money ?? null;
  const rest = pieces.filter((p) => !given.some((g) => g.code === p.code));
  return (
    <section className="card mt-5 w-full space-y-6 p-5" aria-label={words.open}>
      <div>
        <h2 className="text-lg font-semibold">{words.back}</h2>
        <ul className="divide-y divide-line">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span className="min-w-0"><span className="block font-medium">{l.name}</span><span className="text-ink-soft">{variantName(l)} · {fill(words.left, { n: l.left })}</span></span>
              <Stepper name={label(l)} value={back[l.id] ?? 0} max={l.left} disabled={locked} words={words} onChange={(n) => setBack({ ...back, [l.id]: n })} />
            </li>
          ))}
        </ul>
        <label className="flex min-h-[44px] items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" checked={restock} disabled={locked} onChange={(e) => setRestock(e.target.checked)} />{words.restock}
        </label>
        {deliveryFee > 0 && (
          <label className="flex min-h-[44px] items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" checked={delivery} disabled={locked} onChange={(e) => setDelivery(e.target.checked)} />{fill(words.delivery, { amount: formatNPR(deliveryFee) })}
          </label>
        )}
      </div>

      <div>
        <h2 className="text-lg font-semibold">{words.out}</h2>
        {given.length > 0 && (
          <ul className="divide-y divide-line">
            {given.map((g) => (
              <li key={g.code} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="min-w-0"><span className="block font-medium">{g.name}</span><span className="text-ink-soft">{variantName(g)} · {g.code}</span></span>
                <Stepper name={label(g)} value={g.quantity} max={g.stock} disabled={locked} words={words}
                  onChange={(n) => setGiven(n === 0 ? given.filter((x) => x.code !== g.code) : given.map((x) => (x.code === g.code ? { ...x, quantity: n } : x)))} />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {rest.length > 0 && (
            <div className="min-w-0">
              <label className="label" htmlFor="return-pick">{words.pick}</label>
              <select id="return-pick" className="input" value="" disabled={locked} onChange={(e) => { const p = rest.find((x) => x.code === e.target.value); if (p) give(p); }}>
                <option value="">{words.choose}</option>
                {rest.map((p) => <option key={p.code} value={p.code}>{label(p)} ({p.stock})</option>)}
              </select>
            </div>
          )}
          <form className="min-w-0" onSubmit={(e) => { e.preventDefault(); void giveCode(); }}>
            <label className="label" htmlFor="return-code">{words.code}</label>
            <div className="flex gap-2">
              <input id="return-code" className="input min-w-0 flex-1 uppercase" placeholder="A1042" value={text} disabled={locked} maxLength={300} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setText(e.target.value)} />
              <button type="submit" className="btn-ghost" disabled={locked}>{words.add}</button>
            </div>
          </form>
        </div>
      </div>

      {chosen.length > 0 && (
        <div className="space-y-4 border-t border-line pt-4">
          <div role="status">
            {answer?.problem ? <p className="text-sm font-medium text-brand-dark">{answer.problem}</p>
              : money === null ? <p className="text-sm text-ink-soft">{words.counting}</p>
                : money === 0 ? <p className="font-semibold">{words.even}</p>
                  : <p className="flex items-baseline justify-between gap-4"><span className="font-semibold">{money > 0 ? words.give : words.take}</span><span className="text-2xl font-semibold">{formatNPR(Math.abs(money))}</span></p>}
          </div>
          {money !== null && money !== 0 && (
            <div role="group" aria-label={words.how}>
              <p className="label">{words.how}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PAYMENTS.map((p) => (
                  <button key={p} type="button" disabled={locked} aria-pressed={method === p} onClick={() => setMethod(p)} className={`chip min-h-[48px] justify-center ${method === p ? "chip-active" : ""}`}>{words.payments[p]}</button>
                ))}
              </div>
              <p className="mt-2 text-sm text-ink-soft">{words.byHand}</p>
            </div>
          )}
        </div>
      )}

      {note && <p role="alert" className="text-sm font-medium text-brand-dark">{note}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-brand" disabled={busy || money === null || (money !== 0 && !method)} onClick={() => void save()}>
          {busy ? words.saving : unsure ? words.retry : given.length > 0 ? words.saveSwap : words.save}
        </button>
        {!locked && <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{words.close}</button>}
      </div>
    </section>
  );
}
