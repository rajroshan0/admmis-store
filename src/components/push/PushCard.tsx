"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BellIcon } from "@/components/Icons";
import { useLang } from "@/components/LangProvider";
import { usePush } from "@/components/push/PushProvider";
import { pushCopy } from "@/lib/pushCopy";

const MEMORY = "admmis-push-ask";
const PAGES_FIRST = 3;
const MONTH = 30 * 86_400_000;

/**
 * Asks once, after somebody has looked at a few pages, and only on the front page and among the clothes.
 * "Not now" is respected for a month. The browser's own question comes only after "Turn on".
 */
export default function PushCard() {
  const pathname = usePathname();
  const { lang } = useLang();
  const push = usePush();
  const [open, setOpen] = useState(false);
  const words = pushCopy(lang);
  const fits = pathname === "/" || pathname === "/shop" || pathname.startsWith("/product/");

  useEffect(() => {
    if (push.state !== "off" || !fits) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const memory = JSON.parse(localStorage.getItem(MEMORY) ?? "{}") as { pages?: number; until?: number };
      const pages = (memory.pages ?? 0) + 1;
      localStorage.setItem(MEMORY, JSON.stringify({ ...memory, pages }));
      if (pages >= PAGES_FIRST && Date.now() > (memory.until ?? 0)) timer = setTimeout(() => setOpen(true), 4000);
    } catch {
      /* private window: don't ask */
    }
    return () => clearTimeout(timer);
  }, [pathname, fits, push.state]);

  if (!open || !fits || push.state !== "off") return null;

  function later() {
    setOpen(false);
    try {
      localStorage.setItem(MEMORY, JSON.stringify({ pages: 0, until: Date.now() + MONTH }));
    } catch { /* asked again next time */ }
  }

  return (
    <aside aria-label={words.settings.title} className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 rounded-2xl border border-line bg-white p-4 shadow-pop sm:left-auto sm:right-5 sm:w-[23rem]">
      <div className="flex gap-3">
        <BellIcon className="mt-0.5 shrink-0 text-brand" />
        <div className="text-sm">
          <h2 className="font-sans text-base font-semibold">{words.ask.title}</h2>
          <p className="text-pretty text-ink-soft">{words.about}</p>
          {push.failed && <p role="alert" className="mt-1 font-medium text-brand-dark">{words.failed}</p>}
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className="min-h-[44px] px-4 text-sm font-medium underline" onClick={later}>{words.later}</button>
        <button type="button" className="btn-brand" disabled={push.busy} onClick={() => void push.on()}>{push.busy ? words.working : words.on}</button>
      </div>
    </aside>
  );
}
