"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import LinkedTo, { type Linked } from "@/components/admin/LinkedTo";
import { nameOf, saveError, showDate, type TeamMember } from "@/lib/adminShared";
import { createClient } from "@/lib/supabase/client";
import { formatNPR } from "@/shared/format";

const KINDS = { discount: "Discount", refund: "Refund", price: "Price change", purchase: "Purchase", other: "Other" };
export interface Approval extends Linked {
  id: string;
  kind: keyof typeof KINDS;
  title: string;
  details: string | null;
  amount: number | null;
  status: "waiting" | "approved" | "rejected";
  answer: string | null;
  asked_by: string | null;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
}

export default function Approvals({ waiting, decided, team, me, linked }: { waiting: Approval[]; decided: Approval[]; team: TeamMember[]; me: string; linked: Linked }) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(linked.order || linked.product));
  const [form, setForm] = useState({ kind: linked.order ? "refund" : "discount", title: "", amount: "", details: "" });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ask(e: FormEvent) {
    e.preventDefault();
    const amount = form.amount.trim();
    if (!form.title.trim()) return setError("Write what you are asking for.");
    if (amount && !/^\d{1,8}$/.test(amount)) return setError("The amount must be a whole number of rupees.");
    setBusy(true);
    const { error: failed } = await createClient().from("approvals").insert({
      kind: form.kind, title: form.title.trim(), details: form.details.trim() || null, amount: amount ? Number(amount) : null,
      order_id: linked.order?.id ?? null, product_id: linked.product?.id ?? null,
    });
    setBusy(false);
    if (failed) return setError(saveError(failed));
    setError("");
    setOpen(false);
    setForm({ kind: "discount", title: "", amount: "", details: "" });
    if (linked.order || linked.product) router.replace("/admin/approvals");
    router.refresh();
  }

  async function decide(a: Approval, status: "approved" | "rejected") {
    setBusy(true);
    // Only while it is still waiting, so two people can't answer the same request differently.
    const { data, error: failed } = await createClient().from("approvals")
      .update({ status, answer: answers[a.id]?.trim() || null, decided_by: me, decided_at: new Date().toISOString() })
      .eq("id", a.id).eq("status", "waiting").select("id");
    setBusy(false);
    setError(failed ? saveError(failed) : data.length === 0 ? "Someone already answered this one." : "");
    router.refresh();
  }

  const about = (a: Approval) => (
    <>
      <p className="break-words text-base font-medium">{a.title}</p>
      <p className="text-ink-soft">{KINDS[a.kind]}{a.amount !== null && `, ${formatNPR(a.amount)}`}. Asked by {nameOf(team, a.asked_by)}, {showDate(a.created_at)}</p>
      {a.details && <p className="mt-1 whitespace-pre-wrap break-words">{a.details}</p>}
      <LinkedTo order={a.order} product={a.product} />
    </>
  );

  return (
    <div className="max-w-3xl">
      {!open && <button type="button" className="btn-primary mb-5" onClick={() => setOpen(true)}>Ask for approval</button>}
      {open && (
        <form onSubmit={ask} className="card mb-6 p-5">
          <h2 className="text-lg font-semibold">Ask for approval</h2>
          <LinkedTo {...linked} />
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="a-title">What are you asking for?</label>
              <input id="a-title" className="input" maxLength={200} autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="a-kind">Kind</label>
              <select id="a-kind" className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="a-amount">Amount (NPR, optional)</label>
              <input id="a-amount" className="input" inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="a-details">Why</label>
              <textarea id="a-details" className="input min-h-[80px]" maxLength={4000} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button className="btn-primary" disabled={busy}>{busy ? "Sending…" : "Ask"}</button>
            <button type="button" className="btn-ghost" onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mb-4 rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-dark">{error}</p>}

      <h2 className="mb-2 text-lg font-semibold">Waiting for an answer</h2>
      {waiting.length === 0 && <p className="rounded-2xl bg-sand/60 px-4 py-5 text-sm text-ink-soft">Nothing is waiting.</p>}
      <ul className="space-y-3">
        {waiting.map((a) => (
          <li key={a.id} className="card p-4 text-sm">
            {about(a)}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input className="input min-w-0 flex-[1_1_12rem]" maxLength={1000} placeholder="Answer (optional)" aria-label={`Answer to: ${a.title}`} value={answers[a.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [a.id]: e.target.value })} />
              <button type="button" disabled={busy} className="btn-primary" onClick={() => decide(a, "approved")}>Approve</button>
              <button type="button" disabled={busy} className="btn-danger" onClick={() => decide(a, "rejected")}>Reject</button>
            </div>
          </li>
        ))}
      </ul>

      {decided.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 text-lg font-semibold">Answered</h2>
          <ul className="card divide-y divide-line">
            {decided.map((a) => (
              <li key={a.id} className="p-4 text-sm">
                {about(a)}
                <p className="mt-2">
                  <b className={a.status === "approved" ? "text-ok" : "text-brand-dark"}>{a.status === "approved" ? "Approved" : "Rejected"}</b>
                  {" "}by {nameOf(team, a.decided_by)}{a.decided_at && `, ${showDate(a.decided_at)}`}{a.answer && `: ${a.answer}`}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
