"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import OutfitCards from "@/components/ai/OutfitCards";
import type { useStylist } from "@/components/ai/useStylist";
import { SparkleIcon } from "@/components/Icons";
import { MAX_QUESTION } from "@/lib/aiFashion";
import type { AiFashionCopy } from "@/lib/aiFashionCopy";

export const LOGIN = "/login?next=%2Fai-fashion";

export default function StylistChat({ stylist, signedIn, enabled, limit, labels }: {
  stylist: ReturnType<typeof useStylist>;
  signedIn: boolean;
  enabled: boolean;
  limit: number;
  labels: AiFashionCopy;
}) {
  const { messages, chat, asking, chatError } = stylist;
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const seen = useRef<number | null>(null);
  const usedUp = chat?.left === 0;
  const closed = !enabled || !chat || usedUp || asking !== null;

  // Follows the conversation, but doesn't move the page when it first opens.
  useEffect(() => {
    const now = messages.length + (asking ? 1 : 0);
    if (seen.current !== null && now > seen.current && asking) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    seen.current = now;
  }, [messages.length, asking]);

  async function send(question: string) {
    const clean = question.trim();
    if (closed || clean.length < 2) return;
    if (await stylist.ask(clean)) setText("");
  }
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(text);
  }

  const starters = (
    <ul className="ai-cards mt-4">
      {labels.starters.map((question) => {
        const style = "flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-left text-sm font-medium transition hover:border-brand hover:shadow-card disabled:opacity-60 disabled:hover:border-line disabled:hover:shadow-none";
        const inside = (
          <>
            <SparkleIcon width={18} height={18} className="shrink-0 text-brand" />
            {question}
          </>
        );
        return (
          <li key={question}>
            {signedIn || !enabled ? (
              <button type="button" disabled={closed} onClick={() => void send(question)} className={style}>{inside}</button>
            ) : (
              <Link href={LOGIN} className={style}>{inside}</Link>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <section className="ai-glass rounded-3xl p-4 sm:p-6" aria-label={labels.tabs.chat}>
      {messages.length === 0 && !asking ? (
        <>
          <h2 className="text-2xl font-semibold">{labels.hello}</h2>
          <p className="mt-1 text-sm text-ink-soft">{labels.helloSub}</p>
          {starters}
        </>
      ) : (
        <div className="flex justify-end">
          <button type="button" onClick={() => void stylist.clearChat()} disabled={asking !== null} className="studio-link">{labels.clear}</button>
        </div>
      )}

      <div role="log" aria-live="polite" className="space-y-6">
        {messages.map((m) => (
          <div key={m.id} className="space-y-4">
            <Question text={m.question} label={labels.you} />
            <div>
              <p className="sr-only">{labels.stylist}</p>
              <p className="max-w-[42rem] whitespace-pre-line text-pretty">{m.answer.reply}</p>
              <OutfitCards answer={m.answer} labels={labels} />
            </div>
          </div>
        ))}
        {asking && (
          <div className="space-y-4">
            <Question text={asking} label={labels.you} />
            <p className="flex items-center gap-2 text-ink-soft">
              <SparkleIcon width={20} height={20} className="ai-thinking text-brand" /> {labels.thinking}
            </p>
          </div>
        )}
        <div ref={end} className="scroll-mb-32" />
      </div>

      {chatError && <p role="alert" className="mt-4 text-sm font-medium text-brand-dark">{chatError}</p>}

      {signedIn || !enabled ? (
        <form onSubmit={onSubmit} className="mt-5">
          <div className="flex gap-2">
            <label htmlFor="ai-question" className="sr-only">{labels.ask}</label>
            <input
              id="ai-question"
              value={text}
              maxLength={MAX_QUESTION}
              disabled={!enabled || usedUp}
              autoComplete="off"
              onChange={(e) => setText(e.target.value)}
              placeholder={labels.ask}
              className="input !rounded-full !px-5 disabled:bg-sand"
            />
            <button type="submit" disabled={closed || text.trim().length < 2} className="btn-brand">{labels.send}</button>
          </div>
          {chat && (
            <p className="mt-2 px-2 text-sm font-medium" aria-live="polite">
              {usedUp ? labels.none : labels.left.replace("{n}", String(chat.left)).replace("{limit}", String(chat.limit))}
            </p>
          )}
        </form>
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href={LOGIN} className="btn-brand">{labels.login}</Link>
          <span className="text-sm font-medium">{labels.loginSub.replace("{limit}", String(limit))}</span>
        </div>
      )}
    </section>
  );
}

const Question = ({ text, label }: { text: string; label: string }) => (
  <p className="ml-auto w-fit max-w-[min(85%,36rem)] rounded-3xl rounded-br-md bg-ink px-4 py-2.5 text-paper [overflow-wrap:anywhere]">
    <span className="sr-only">{label}: </span>
    {text}
  </p>
);
