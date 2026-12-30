"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

/** The biggest discount staff may give by themselves. */
export default function StaffLimit({ saved }: { saved: number }) {
  const [text, setText] = useState(String(saved));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    const n = Number(text);
    if (!/^\d{1,3}$/.test(text.trim()) || n > 100) return setNote("Write a whole number from 0 to 100.");
    setBusy(true);
    const { data, error } = await createClient().from("shop_rules").update({ staff_discount: n }).eq("id", 1).select("id");
    setBusy(false);
    setNote(error || data.length === 0 ? "Could not save. Please try again." : "Saved.");
  }

  return (
    <form onSubmit={save} className="mt-4 border-t border-line pt-4">
      <label className="label" htmlFor="staff-limit">Biggest discount staff may give (%)</label>
      <div className="flex gap-3">
        <input id="staff-limit" inputMode="numeric" maxLength={3} className="input !w-24" value={text} onChange={(e) => { setText(e.target.value); setNote(""); }} />
        <button type="submit" disabled={busy} className="btn-ghost">Save</button>
      </div>
      <p role="status" className="text-sm [&:not(:empty)]:mt-2">{note}</p>
    </form>
  );
}
