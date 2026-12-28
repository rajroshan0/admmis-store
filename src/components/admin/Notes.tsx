"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { nameOf, saveError, showDate, type TeamMember } from "@/lib/adminShared";
import { createClient } from "@/lib/supabase/client";

export interface Note {
  id: string;
  body: string;
  author: string | null;
  created_at: string;
}

/** Private notes about one order or one customer. */
export default function Notes({ about, notes, team }: { about: { order_id: string } | { customer_id: string }; notes: Note[]; team: TeamMember[] }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    const { error: failed } = await createClient().from("admin_notes").insert({ ...about, body: body.trim() });
    setBusy(false);
    setError(failed ? saveError(failed) : "");
    if (!failed) {
      setBody("");
      router.refresh();
    }
  }

  return (
    <section className="card p-4 text-sm">
      <h2 className="text-lg font-semibold">Notes</h2>
      <p className="text-ink-soft">Only you and your team can see these.</p>
      <ul className="mt-3 space-y-3">
        {notes.map((n) => (
          <li key={n.id}>
            <p className="whitespace-pre-wrap break-words">{n.body}</p>
            <p className="text-xs text-ink-soft">{nameOf(team, n.author)}, {showDate(n.created_at, true)}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-3 flex items-end gap-2">
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={2} aria-label="New note" placeholder="Called, wants delivery on Saturday" className="input" />
        <button className="btn-primary shrink-0" disabled={busy || !body.trim()}>{busy ? "Saving…" : "Add"}</button>
      </form>
      {error && <p role="alert" className="mt-2 font-medium text-brand-dark">{error}</p>}
    </section>
  );
}
