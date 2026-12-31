"use client";

import Link from "next/link";
import { useState } from "react";
import LookMaker from "@/components/ai/LookMaker";
import StylistChat from "@/components/ai/StylistChat";
import { useStylist } from "@/components/ai/useStylist";
import type { AiFashionCopy } from "@/lib/aiFashionCopy";
import type { StylePreferences } from "@/lib/profile";
import type { TryOnCopy } from "@/lib/tryonCopy";

const TABS = ["chat", "look"] as const;

/** The AI Fashion page: a stylist to ask, and a maker of looks with the customer's own photo. */
export default function AiFashion({ signedIn, enabled, pictures, chatLimit, taste, labels, photoLabels, askShop }: {
  signedIn: boolean;
  enabled: boolean;
  pictures: boolean;
  chatLimit: number;
  taste: StylePreferences | null;
  labels: AiFashionCopy;
  photoLabels: TryOnCopy;
  /** The way to a person. */
  askShop: string;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("chat");
  const stylist = useStylist(signedIn && enabled, labels);

  return (
    <>
      {!enabled && (
        <p role="status" className="mt-5 max-w-3xl rounded-2xl bg-marigold-light px-4 py-3 text-sm">
          <b>{labels.off}</b> {labels.offHelp}
        </p>
      )}
      <div role="group" aria-label={labels.title} className="mt-6 inline-flex flex-wrap rounded-3xl border border-line bg-white p-1 shadow-card">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
            className={`min-h-[44px] rounded-full px-4 text-sm font-semibold transition sm:px-6 ${tab === name ? "bg-ink text-paper" : "hover:bg-sand"}`}
          >
            {labels.tabs[name]}
          </button>
        ))}
        <Link href="/ai-fashion/shop" className="inline-flex min-h-[44px] items-center rounded-full px-4 text-sm font-semibold transition hover:bg-sand sm:px-6">{askShop}</Link>
      </div>
      {/* Both stay on the page, so changing tabs never loses an answer or a picture being made. */}
      <div className="mt-6" hidden={tab !== "chat"}>
        <StylistChat stylist={stylist} signedIn={signedIn} enabled={enabled} limit={chatLimit} labels={labels} />
      </div>
      <div className="mt-6" hidden={tab !== "look"}>
        <LookMaker stylist={stylist} signedIn={signedIn} enabled={enabled} pictures={enabled && pictures} taste={taste} labels={labels} photoLabels={photoLabels} />
      </div>
    </>
  );
}
