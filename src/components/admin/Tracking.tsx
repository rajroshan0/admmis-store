"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { saveError } from "@/lib/adminShared";
import { tellOrderNews } from "@/lib/orderNews";
import { createClient } from "@/lib/supabase/client";

export default function Tracking({ orderId, courier, code }: { orderId: string; courier: string; code: string }) {
  const router = useRouter();
  const [form, setForm] = useState({ courier, code });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await createClient().from("order_tracking").upsert({
      order_id: orderId,
      courier: form.courier.trim() || null,
      tracking_code: form.code.trim() || null,
      updated_at: new Date().toISOString(),
    });
    const told = !error && (await tellOrderNews(orderId, "courier"));
    setBusy(false);
    setMessage(error ? saveError(error) : told ? "Saved. The customer got a notification." : "Saved. The customer can see it on their order.");
    router.refresh();
  }

  return (
    <form onSubmit={save} className="card p-5">
      <h2 className="mb-4 text-lg font-semibold">Delivery tracking</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="t-courier">Courier</label>
          <input id="t-courier" className="input" maxLength={100} value={form.courier} onChange={(e) => setForm({ ...form, courier: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="t-code">Tracking number</label>
          <input id="t-code" className="input" maxLength={100} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={busy || (form.courier === courier && form.code === code)}>{busy ? "Saving…" : "Save tracking"}</button>
        <span role="status" className="text-sm text-ink-soft">{message}</span>
      </div>
    </form>
  );
}
