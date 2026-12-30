"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { isEmail, whatsappNumber } from "@/lib/sell";
import { fill, type SellCopy } from "@/lib/sellCopy";

type Way = "whatsapp" | "email";

/** Sends the bill: the PDF through any app on the phone, or a link by WhatsApp or email. The seller always presses send. */
export default function SendBill({ saleId, receiptKey, number, subject, message, link, automatic, words }: {
  saleId: string;
  receiptKey: string;
  number: number;
  subject: string;
  message: string;
  link: string;
  /** The shop emails the PDF by itself. Without it, Gmail or the email app opens. */
  automatic: boolean;
  words: SellCopy["sale"];
}) {
  const pdfUrl = `/r/${receiptKey}/pdf`;
  // Phones open the share list only straight after a tap, so the PDF is fetched before.
  const [pdf, setPdf] = useState<File | null>(null);
  const [share, setShare] = useState<"loading" | "ready" | "failed" | "unsupported">("loading");
  const [way, setWay] = useState<Way>("whatsapp");
  const [to, setTo] = useState("");
  const [wrong, setWrong] = useState(false);
  const [note, setNote] = useState("");
  /** Both ways to open the last email, in case the first one did nothing. */
  const [mail, setMail] = useState<{ gmail: string; app: string } | null>(null);
  const [state, setState] = useState<{ step: "idle" | "sending" | "sent" | "failed" | "limit" | "unsure"; to: string }>({ step: "idle", to: "" });
  /** Stays the same when one email is tried again, so that it can't arrive twice. */
  const attempt = useRef<{ to: string; id: string } | null>(null);
  const clear = () => {
    setWrong(false);
    setMail(null);
    setState({ step: "idle", to: "" });
  };

  const load = useCallback(async () => {
    const name = `Admmis-fashion-bill-${number}.pdf`;
    const canShare = (file: File) => typeof navigator.share === "function" && Boolean(navigator.canShare?.({ files: [file] }));
    if (!canShare(new File(["%PDF"], name, { type: "application/pdf" }))) return setShare("unsupported");
    setShare("loading");
    try {
      const res = await fetch(pdfUrl);
      if (!res.ok) throw new Error(String(res.status));
      setPdf(new File([await res.blob()], name, { type: "application/pdf" }));
      setShare("ready");
    } catch {
      setShare("failed");
    }
  }, [number, pdfUrl]);
  useEffect(() => void load(), [load]);

  async function sharePdf() {
    if (!pdf) return void load();
    try {
      await navigator.share({ files: [pdf], title: subject });
    } catch (error) {
      // Closing the list is not a problem.
      if ((error as Error)?.name !== "AbortError") setShare("unsupported");
    }
  }

  async function sendMail(address: string, byHand: { gmail: string; app: string }) {
    if (attempt.current?.to !== address) attempt.current = { to: address, id: crypto.randomUUID() };
    setMail(null);
    setState({ step: "sending", to: address });
    let result = "unsure";
    try {
      const res = await fetch("/api/shop/bill-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sale: saleId, to: address, request: attempt.current.id }),
      });
      result = ((await res.json()) as { result: string }).result;
    } catch {
      /* no clear answer */
    }
    if (result === "sent") {
      attempt.current = null;
      setTo("");
      return setState({ step: "sent", to: address });
    }
    if (result === "unsure") return setState({ step: "unsure", to: address });
    setMail(byHand);
    setState({ step: result === "daily_limit" || result === "too_many" ? "limit" : "failed", to: address });
  }

  function send(e: FormEvent) {
    e.preventDefault();
    if (way === "email") {
      const address = to.trim();
      if (!isEmail(address)) return setWrong(true);
      // WhatsApp's stars for bold text would look odd in an email. Email needs \r\n between lines.
      const body = message.replace(/\*/g, "").replace(/\n/g, "\r\n");
      const [who, title, text] = [address, subject, body].map(encodeURIComponent);
      const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${who}&su=${title}&body=${text}`;
      const app = `mailto:${who.replace("%40", "@")}?subject=${title}&body=${text}`;
      if (automatic) return void sendMail(address, { gmail, app });
      setMail({ gmail, app });
      // Many computers have no email app, and then an email link does nothing at all. Phones have one.
      const computer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      if (!computer || !window.open(gmail, "_blank")) window.location.href = app;
      return;
    }
    const phone = whatsappNumber(to);
    if (!phone) return setWrong(true);
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    // Some phones don't open a new tab from an installed app; then WhatsApp opens in place of this page.
    if (!window.open(url, "_blank")) window.location.href = url;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNote(words.copied);
    } catch {
      setNote(words.noCopy);
    }
  }

  const email = way === "email";
  return (
    <div className="space-y-5">
      <div>
        <h2 className="mb-3 text-lg font-semibold">{words.sendTitle}</h2>
        {share !== "unsupported" && (
          <button type="button" disabled={share === "loading"} onClick={() => void sharePdf()} className="btn-brand min-h-[52px] w-full text-base">
            {share === "loading" ? words.preparing : words.share}
          </button>
        )}
        <p role="status" className={`mt-2 text-sm ${share === "failed" ? "font-medium text-brand-dark" : "text-ink-soft"}`}>
          {share === "failed" ? words.noPdf : share === "unsupported" ? words.noShare : words.shareHelp}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={`${pdfUrl}?save`} className="btn-ghost">{words.download}</a>
          <button type="button" onClick={() => void copy()} className="btn-ghost">{words.copy}</button>
        </div>
        <p role="status" className="text-sm [&:not(:empty)]:mt-2">{note}</p>
      </div>
      <form onSubmit={send} noValidate className="border-t border-line pt-5">
        <div role="group" aria-label={words.linkTitle}>
          <p className="label">{words.linkTitle}</p>
          <div className="mb-3 flex gap-2">
            {(["whatsapp", "email"] as const).map((w) => (
              <button key={w} type="button" aria-pressed={way === w} onClick={() => { setWay(w); setTo(""); clear(); }} className={`chip min-h-[44px] justify-center ${way === w ? "chip-active" : ""}`}>
                {w === "email" ? words.emailTab : words.whatsappTab}
              </button>
            ))}
          </div>
        </div>
        <label className="label" htmlFor="bill-to">{email ? words.email : words.whatsapp}</label>
        <div className="flex gap-3">
          <input
            key={way} id="bill-to" type={email ? "email" : "tel"} inputMode={email ? "email" : "tel"} autoComplete="off" autoCapitalize="none"
            className="input min-w-0 flex-1" placeholder={email ? "name@example.com" : "98XXXXXXXX"} maxLength={email ? 254 : 20}
            disabled={state.step === "sending"} value={to} aria-invalid={wrong} aria-describedby="bill-to-help" onChange={(e) => { setTo(e.target.value); clear(); }}
          />
          <button type="submit" disabled={state.step === "sending"} className="btn-primary shrink-0">{state.step === "sending" ? words.sending : words.send}</button>
        </div>
        <p id="bill-to-help" role="status" className={`mt-1.5 text-sm ${wrong ? "font-medium text-brand-dark" : "text-ink-soft"}`}>
          {wrong ? `${email ? words.badEmail : words.badPhone} ` : ""}{!email ? words.whatsappHelp : automatic ? words.autoHelp : words.emailHelp}
        </p>
        <div role="status">
          {state.step === "sent" && <p className="mt-3 break-words text-sm font-medium text-ok">{fill(words.sent, { to: state.to })}</p>}
          {state.step === "unsure" && <p className="mt-3 text-sm font-medium text-brand-dark">{words.mailUnsure}</p>}
          {mail && (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 text-sm">
              <span className={state.step === "idle" ? "" : "w-full font-medium text-brand-dark"}>{state.step === "failed" ? words.mailFailed : state.step === "limit" ? words.mailLimit : words.mailClosed}</span>
              <a href={mail.gmail} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center font-medium underline underline-offset-4">{words.openGmail}</a>
              <a href={mail.app} className="inline-flex min-h-[44px] items-center font-medium underline underline-offset-4">{words.openMailApp}</a>
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
