"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { saveDetails, useSave } from "@/components/account/useSave";
import { SparkleIcon } from "@/components/Icons";
import PushSettings from "@/components/push/PushSettings";
import { useLang } from "@/components/LangProvider";
import { AI_FASHION_API } from "@/lib/aiFashion";
import { pushCopy } from "@/lib/pushCopy";
import type { ProfileCopy } from "@/lib/profileCopy";
import { createClient } from "@/lib/supabase/client";

export default function SettingsPanel({ userId, personalize, aiChat, aiHref, support, text }: {
  userId: string;
  /** Null when the choice can't be stored yet. */
  personalize: boolean | null;
  aiChat: boolean;
  aiHref: string;
  support: { phone: string; phoneShown: string; email: string; hours: string };
  text: ProfileCopy;
}) {
  const { lang, setLang } = useLang();
  const router = useRouter();
  const words = text.settings;
  const save = useSave(text.saved, words.failed);
  const [allowed, setAllowed] = useState(personalize);
  const [leaving, setLeaving] = useState(false);

  function allow(next: boolean) {
    setAllowed(next);
    void save.run(async () => {
      if (!(await saveDetails(userId, { personalize: next }))) return null;
      setAllowed(!next);
      return words.failed;
    });
  }

  function clearChat() {
    void save.run(async () => ((await fetch(AI_FASHION_API, { method: "DELETE" })).ok ? null : words.failed), words.cleared);
  }

  async function signOut() {
    setLeaving(true);
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <div className="card max-w-3xl divide-y divide-line px-5 sm:px-6">
      <Row title={words.currency}>
        <p className="font-medium">NPR</p>
      </Row>

      <Row title={words.language}>
        <div role="group" aria-label={words.language} className="flex gap-2">
          {(["en", "ne"] as const).map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={`chip !min-h-[44px] ${lang === l ? "chip-active" : ""}`}>
              {l === "en" ? "English" : "नेपाली"}
            </button>
          ))}
        </div>
      </Row>

      <Row title={pushCopy(lang).settings.title}>
        <PushSettings />
      </Row>

      <Row title={words.privacy}>
        <p className="text-sm text-ink-soft">{words.privacyText}</p>
        {allowed !== null && (
          <label className="mt-3 flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand" checked={allowed} disabled={save.busy} onChange={(e) => allow(e.target.checked)} />
            <span>
              <span className="font-medium">{words.personalize}</span>
              <span className="block text-sm text-ink-soft">{words.personalizeHelp}</span>
            </span>
          </label>
        )}
        <div className="mt-1 flex flex-wrap gap-x-5">
          {aiChat && <button type="button" className="studio-link" disabled={save.busy} onClick={clearChat}>{words.clearChat}</button>}
          <Link href="/legal/privacy" className="studio-link">{words.policy}</Link>
        </div>
        <p role="status" className={`text-sm font-medium ${save.msg?.ok ? "text-ok" : "text-brand-dark"}`}>{save.msg?.text}</p>
      </Row>

      <Row title={words.help}>
        <p className="text-sm text-ink-soft">{words.hours}: {support.hours}</p>
        <div className="flex flex-wrap gap-x-5">
          <a href={`tel:${support.phone}`} className="studio-link">{words.call}: {support.phoneShown}</a>
          <a href={`mailto:${support.email}`} className="studio-link">{words.email}</a>
          <Link href="/legal/returns" className="studio-link">{words.returns}</Link>
          <Link href="/legal/terms" className="studio-link">{words.terms}</Link>
        </div>
      </Row>

      <Row title={words.ai}>
        <p className="text-sm text-ink-soft">{words.aiText}</p>
        <Link href={aiHref} className="studio-link gap-1.5 text-brand-dark">
          <SparkleIcon width={17} height={17} /> {words.aiLink}
        </Link>
      </Row>

      <div className="py-5">
        <button type="button" className="btn-ghost" disabled={leaving} onClick={() => void signOut()}>{words.signOut}</button>
      </div>
    </div>
  );
}

const Row = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid gap-x-6 gap-y-2 py-5 sm:grid-cols-[10rem_minmax(0,1fr)]">
    <h2 className="font-sans text-base font-semibold">{title}</h2>
    <div>{children}</div>
  </section>
);
