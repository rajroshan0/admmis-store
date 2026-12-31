"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { resizeImage } from "@/lib/resizeImage";
import { MAX_MESSAGE, mergeMessages, type ChatMessage } from "@/lib/shopChat";
import type { ShopChatCopy } from "@/lib/shopChatCopy";

const EVERY_MS = 5000;

/** The conversation, for the customer or (with `customer`) for the shop. It looks for new messages while it is on the screen. */
export default function ChatWindow({ first, words, customer, product, start = "", empty }: {
  first: ChatMessage[];
  words: ShopChatCopy;
  /** Set in the admin area: whose chat this is. */
  customer?: string;
  /** What the next question is about. */
  product?: { id: string; name: string; slug: string } | null;
  start?: string;
  /** Shown while nothing was written yet. It gets a way to fill in the text. */
  empty?: (write: (text: string) => void) => ReactNode;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState(first);
  const [text, setText] = useState(start);
  const [about, setAbout] = useState(product ?? null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [offline, setOffline] = useState(false);
  // Sending the same message again after a lost answer keeps its key, so it is never saved twice.
  const key = useRef<string | null>(null);
  const latest = useRef(first.at(-1)?.created_at);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const fromMe = (m: ChatMessage) => m.from_shop === Boolean(customer);
  const address = customer ? "/api/admin/chat" : "/api/shop-chat";

  const look = useCallback(async () => {
    const ask = new URLSearchParams({ ...(customer && { customer }), ...(latest.current && { after: latest.current }) });
    try {
      const response = await fetch(`${address}?${ask}`, { cache: "no-store" });
      if (response.status === 401) return setNote(words.signedOut);
      if (!response.ok) return setOffline(true);
      const { messages: more } = (await response.json()) as { messages: ChatMessage[] };
      setOffline(false);
      setMessages((shown) => {
        const all = mergeMessages(shown, more);
        latest.current = all.at(-1)?.created_at;
        return all;
      });
    } catch {
      setOffline(true);
    }
  }, [address, customer, words.signedOut]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, stopped = false;
    const again = async () => {
      if (document.visibilityState === "visible") await look();
      if (!stopped) timer = setTimeout(again, EVERY_MS);
    };
    void again();
    const back = () => { if (document.visibilityState === "visible") void look(); };
    document.addEventListener("visibilitychange", back);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [look]);

  const count = messages.length;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [count]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setNote("");
    key.current = null;
    try {
      const { blob } = await resizeImage(file, 1600, 0.82);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setNote("This photo could not be opened. Try another one.");
    }
  }

  function write(value: string) {
    key.current = null;
    setText(value);
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const clean = text.trim();
    if (busy || (!clean && !photo)) return;
    setBusy(true);
    setNote("");
    key.current ??= crypto.randomUUID();
    try {
      let request: RequestInit;
      if (customer) {
        const form = new FormData();
        form.set("customer", customer);
        form.set("key", key.current);
        form.set("text", clean);
        if (photo) form.set("photo", photo.blob, "photo");
        request = { method: "POST", body: form };
      } else {
        request = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: key.current, text: clean, product: about?.id ?? null }) };
      }
      const response = await fetch(address, request);
      if (!response.ok) {
        const why = ((await response.json().catch(() => ({}))) as { error?: string }).error;
        setNote(why === "too_many" ? words.tooMany : why === "signed_out" ? words.signedOut : why === "closed" ? words.closed : words.failed);
        return;
      }
      key.current = null;
      setText("");
      setPhoto(null);
      setAbout(null);
      await look();
      // The list beside the chat and the numbers in the menu.
      if (customer) router.refresh();
      field.current?.focus();
    } catch {
      setNote(words.failed);
    } finally {
      setBusy(false);
    }
  }

  const time = (at: string) => new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div>
      {count === 0 && empty?.((value) => { write(value); field.current?.focus(); })}
      <div ref={list} role="log" aria-live="polite" tabIndex={count > 0 ? 0 : undefined} className={count > 0 ? "max-h-[60vh] space-y-4 overflow-y-auto overscroll-contain pr-1" : ""}>
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${fromMe(m) ? "items-end" : "items-start"}`}>
            <div className={`w-fit max-w-[min(85%,30rem)] rounded-3xl px-4 py-2.5 [overflow-wrap:anywhere] ${fromMe(m) ? "rounded-br-md bg-ink text-paper" : "rounded-bl-md border border-line bg-white"}`}>
              <span className="sr-only">{fromMe(m) ? words.you : m.from_shop ? words.shop : "Customer"}: </span>
              {m.product && (
                <Link href={`/product/${m.product.slug}`} className="mb-1 block text-sm font-semibold underline underline-offset-4">{m.product.name}</Link>
              )}
              {m.photo && (
                <a href={m.photo} target="_blank" rel="noreferrer" className="-mx-2 my-1 block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private photo, only for the people in this chat */}
                  <img src={m.photo} alt={words.photo} width={320} height={320} loading="lazy" className="h-auto max-h-80 w-full rounded-2xl bg-sand object-contain" />
                </a>
              )}
              {m.body && <p className="whitespace-pre-line">{m.body}</p>}
            </div>
            <time dateTime={m.created_at} className="mt-1 px-2 text-xs text-ink-soft">{time(m.created_at)}</time>
          </div>
        ))}
      </div>

      {offline && <p role="status" className="mt-3 text-sm text-ink-soft">{words.offline}</p>}
      {note && <p role="alert" className="mt-3 text-sm font-medium text-brand-dark">{note}</p>}

      <form onSubmit={send} className="mt-5">
        {about && (
          <p className="mb-2 flex flex-wrap items-center gap-x-3 px-1 text-sm">
            <span>{words.about} <b className="font-semibold">{about.name}</b></span>
            <button type="button" onClick={() => { key.current = null; setAbout(null); }} className="min-h-[44px] underline underline-offset-4">{words.notAbout}</button>
          </p>
        )}
        {photo && (
          <div className="mb-3 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- picture chosen on this device */}
            <img src={photo.url} alt="Photo to send" className="h-24 w-24 rounded-xl bg-sand object-cover" />
            <button type="button" onClick={() => { key.current = null; setPhoto(null); }} className="min-h-[44px] text-sm underline underline-offset-4">Remove photo</button>
          </div>
        )}
        <label htmlFor="chat-text" className="sr-only">{words.write}</label>
        <textarea
          id="chat-text" ref={field} value={text} maxLength={MAX_MESSAGE} rows={2} placeholder={words.write}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) void send(e); }}
          className="input !rounded-2xl"
        />
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {customer && (
            <label className="btn-ghost cursor-pointer focus-within:ring-2 focus-within:ring-brand">
              Add photo
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          )}
          <button type="submit" disabled={busy || (!text.trim() && !photo)} className="btn-brand">{busy ? words.sending : words.send}</button>
        </div>
      </form>
    </div>
  );
}
