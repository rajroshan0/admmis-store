"use client";

import { useEffect, useState, type ReactNode } from "react";

const TABS = ["things", "profile", "settings"] as const;
type Tab = (typeof TABS)[number];

/** "#profile" and "#settings" open those tabs; anything else, such as "#favourites", is in the first one. */
const tabOf = (hash: string): Tab => TABS.find((t) => `#${t}` === hash) ?? "things";

export default function AccountTabs({ labels, title, things, profile, settings }: {
  labels: Record<Tab, string>;
  title: string;
} & Record<Tab, ReactNode>) {
  const [tab, setTab] = useState<Tab>("things");
  const panels = { things, profile, settings };

  useEffect(() => {
    const show = (hash: string) => {
      setTab(tabOf(hash));
      if (hash && tabOf(hash) === "things") {
        requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
      }
    };
    const onHash = () => show(window.location.hash);
    // The heart in the menu links to "#favourites" here, and Next.js follows it without a hash event.
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a");
      if (link?.hash && link.pathname === window.location.pathname) show(link.hash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
    };
  }, []);

  function open(next: Tab) {
    setTab(next);
    // Keeps the tab when the page is reloaded.
    window.history.replaceState(window.history.state, "", `#${next}`);
  }

  return (
    <>
      <div role="group" aria-label={title} className="mt-6 flex w-fit max-w-full rounded-full border border-line bg-white p-1 shadow-card">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => open(name)}
            className={`min-h-[44px] rounded-full px-3.5 text-sm font-semibold transition sm:px-6 ${tab === name ? "bg-ink text-paper" : "hover:bg-sand"}`}
          >
            {labels[name]}
          </button>
        ))}
      </div>
      {/* All stay on the page, so changing tabs never loses something typed but not saved. */}
      {TABS.map((name) => <div key={name} hidden={tab !== name} className="mt-6 sm:mt-8">{panels[name]}</div>)}
    </>
  );
}
