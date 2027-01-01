"use client";

import { useState } from "react";
import { BellIcon } from "@/components/Icons";
import { useLang } from "@/components/LangProvider";
import { usePush } from "@/components/push/PushProvider";
import { pushCopy } from "@/lib/pushCopy";

/** A quiet offer to turn notifications on, where they are useful: beside an order or the chat. Gone once they are on. */
export default function PushAsk({ about, className = "" }: { about: "order" | "chat"; className?: string }) {
  const { lang } = useLang();
  const push = usePush();
  const [done, setDone] = useState(false);
  const words = pushCopy(lang);
  if (done) return <p role="status" className={`text-sm font-medium text-ok ${className}`}>{words.done}</p>;
  if (push.state !== "off" && push.state !== "ios") return null;
  return (
    <section className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line bg-white p-4 ${className}`}>
      <BellIcon className="shrink-0 text-brand" />
      <div className="min-w-[13rem] flex-1 text-sm">
        <h2 className="font-sans font-semibold">{words.ask[about]}</h2>
        <p className="text-pretty text-ink-soft">{push.state === "ios" ? words.ios : words.about}</p>
        {push.failed && <p role="alert" className="font-medium text-brand-dark">{words.failed}</p>}
      </div>
      {push.state === "off" && (
        <button type="button" className="btn-ghost" disabled={push.busy} onClick={async () => setDone((await push.on()) !== null)}>
          {push.busy ? words.working : words.on}
        </button>
      )}
    </section>
  );
}
