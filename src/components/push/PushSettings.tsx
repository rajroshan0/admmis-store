"use client";

import { useEffect, useState } from "react";
import { useLang } from "@/components/LangProvider";
import { usePush } from "@/components/push/PushProvider";
import { currentChoice } from "@/lib/pushClient";
import { pushCopy } from "@/lib/pushCopy";

/** Two switches for this device: notifications at all, and offers. */
export default function PushSettings({ withOffers = true }: { withOffers?: boolean }) {
  const { lang } = useLang();
  const push = usePush();
  const words = pushCopy(lang);
  const [offers, setOffers] = useState<boolean | null>(null);
  const isOn = push.state === "on";

  useEffect(() => {
    if (isOn && withOffers) void currentChoice(push.who).then(setOffers);
  }, [isOn, withOffers, push.who]);

  if (push.state === "loading") return null;
  const why = push.state === "ios" ? words.ios : push.state === "blocked" ? words.blocked : push.state === "unsupported" ? words.unsupported : "";
  if (why) return <p className="text-pretty text-sm text-ink-soft">{why}</p>;
  return (
    <div className="space-y-3">
      <Switch label={words.settings.device} help={words.settings.deviceHelp} checked={isOn} disabled={push.busy}
        onChange={(next) => void (next ? push.on().then(setOffers) : push.off())} />
      {withOffers && isOn && offers !== null && (
        <Switch label={words.settings.offers} help={words.settings.offersHelp} checked={offers} disabled={push.busy}
          onChange={(next) => void push.on(next).then((now) => now !== null && setOffers(now))} />
      )}
      <p role="status" className="text-sm font-medium text-brand-dark">{push.busy ? <span className="text-ink-soft">{words.working}</span> : push.failed && words.failed}</p>
    </div>
  );
}

const Switch = ({ label, help, checked, disabled, onChange }: { label: string; help: string; checked: boolean; disabled: boolean; onChange: (next: boolean) => void }) => (
  <label className="flex cursor-pointer items-start gap-3">
    <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <span>
      <span className="font-medium">{label}</span>
      <span className="block text-sm text-ink-soft">{help}</span>
    </span>
  </label>
);
