"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import PushSettings from "@/components/push/PushSettings";
import { usePush } from "@/components/push/PushProvider";
import { BODY_MAX, TITLE_MAX } from "@/lib/pushOffers";

interface Place { link: string; name: string; image?: string }

const IDEAS = [
  { name: "New clothes", title: "New clothes have arrived", body: "Be the first to see them. Tap to look." },
  { name: "Sale", title: "Sale: up to 25% off", body: "Only for a few days. Tap to see all offers." },
  { name: "Festival", title: "Happy Tihar! 🪔", body: "New festival clothes are waiting for you." },
];

/** Write, look at it, try it on your own phone, then send. */
export default function OfferSender({ devices, categories, products }: { devices: number; categories: Place[]; products: Place[] }) {
  const router = useRouter();
  const push = usePush();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("/shop");
  const [busy, setBusy] = useState<"test" | "send" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Stays the same until the offer is sent, so a double tap or a retry sends it once.
  const key = useRef("");
  const ready = title.trim() !== "" && body.trim() !== "";
  const image = products.find((p) => p.link === link)?.image;

  async function send(test: boolean) {
    if (!test) {
      const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", hour12: false }));
      const late = hour >= 21 || hour < 8 ? "It is late in Nepal and many people sleep. " : "";
      if (!window.confirm(`${late}Send “${title.trim()}” to ${devices} ${devices === 1 ? "device" : "devices"} now? It can't be taken back.`)) return;
    }
    key.current ||= crypto.randomUUID();
    setBusy(test ? "test" : "send");
    setMessage(null);
    const res = await fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: key.current, title, body, link, test }) }).catch(() => null);
    const answer = (await res?.json().catch(() => null)) as { error?: string; told?: number; devices?: number } | null;
    setBusy(null);
    if (!res?.ok) return setMessage({ ok: false, text: answer?.error ?? "No connection. Please try again." });
    if (test) return setMessage(answer?.told ? { ok: true, text: "Sent to your own device. Look at your notifications." } : { ok: false, text: "First turn on notifications on your own phone, below." });
    key.current = "";
    setTitle("");
    setBody("");
    setMessage({ ok: true, text: `On its way to ${answer?.devices} ${answer?.devices === 1 ? "device" : "devices"}.` });
    router.refresh();
    setTimeout(() => router.refresh(), 6000);
  }

  return (
    <section className="card p-5">
      <h2 className="text-lg font-semibold">New offer</h2>
      <div role="group" aria-label="Ideas" className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-soft">Ideas</span>
        {IDEAS.map((i) => <button key={i.name} type="button" className="chip min-h-[44px]" onClick={() => { setTitle(i.title); setBody(i.body); setMessage(null); }}>{i.name}</button>)}
      </div>
      <div className="mt-4 grid gap-5 md:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="offer-title">Title</label>
            <input id="offer-title" className="input" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="offer-body">Message</label>
            <textarea id="offer-body" className="input" rows={3} maxLength={BODY_MAX} value={body} onChange={(e) => setBody(e.target.value)} />
            <p className="mt-1 text-xs text-ink-soft">Short is best. English or Nepali. {BODY_MAX - body.length} letters left.</p>
          </div>
          <div>
            <label className="label" htmlFor="offer-link">A tap opens</label>
            <select id="offer-link" className="input" value={link} onChange={(e) => setLink(e.target.value)}>
              <option value="/shop">All clothes</option>
              <option value="/">The front page</option>
              <optgroup label="Category">{categories.map((c) => <option key={c.link} value={c.link}>{c.name}</option>)}</optgroup>
              <optgroup label="One product, with its photo">{products.map((p) => <option key={p.link} value={p.link}>{p.name}</option>)}</optgroup>
            </select>
          </div>
        </div>
        <div>
          <p className="label">How it looks</p>
          <div className="overflow-hidden rounded-2xl border border-line bg-sand/60 text-sm">
            <div className="flex gap-3 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/icon-192.png" alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-lg" />
              <div className="min-w-0 break-words"><p className="font-semibold">{title || "Title"}</p><p className="text-ink-soft">{body || "Message"}</p></div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {image && <img src={image} alt="" className="aspect-[2/1] w-full object-cover object-top" />}
          </div>
          <p className="mt-1 text-xs text-ink-soft">Each phone looks a little different. iPhones show no photo.</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-ghost" disabled={!ready || busy !== null} onClick={() => void send(true)}>{busy === "test" ? "Sending…" : "Try it on my phone"}</button>
        <button type="button" className="btn-brand" disabled={!ready || busy !== null || devices === 0} onClick={() => void send(false)}>{busy === "send" ? "Sending…" : `Send to ${devices} ${devices === 1 ? "device" : "devices"}`}</button>
      </div>
      <p role="status" className={`mt-2 text-sm font-medium ${message?.ok ? "text-ok" : "text-brand-dark"}`}>{message?.text}</p>
      <p className="mt-1 text-sm text-ink-soft">One or two offers a week is enough. With too many, people turn them off.</p>
      {push.state !== "on" && <div className="mt-4 border-t border-line pt-4"><PushSettings withOffers={false} /></div>}
    </section>
  );
}
