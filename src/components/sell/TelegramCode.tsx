"use client";

import { useState } from "react";
import { salesMissing } from "@/lib/sell";
import type { SellCopy } from "@/lib/sellCopy";
import { createClient } from "@/lib/supabase/client";

/** A one-time code that connects the seller's own Telegram with their account. */
export default function TelegramCode({ words }: { words: SellCopy["telegram"] }) {
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function get() {
    setBusy(true);
    setNote("");
    const { data, error } = await createClient().rpc("telegram_code");
    setBusy(false);
    if (error) return setNote(salesMissing(error) ? words.setup : words.failed);
    setCode(data as string);
  }

  return (
    <section className="card mt-10 p-4">
      <h2 className="text-lg font-semibold">{words.title}</h2>
      {code ? (
        <div role="status">
          <p className="mt-2 select-all break-all font-mono text-2xl font-semibold tracking-wider">{code}</p>
          <p className="mt-2 text-sm text-ink-soft">{words.how}</p>
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-soft">{words.help}</p>
          <button type="button" disabled={busy} onClick={() => void get()} className="btn-ghost mt-3">{words.get}</button>
        </>
      )}
      {note && <p role="alert" className="mt-3 text-sm font-medium text-brand-dark">{note}</p>}
    </section>
  );
}
