"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

type Counts = Record<"orders" | "reviews" | "tasks" | "approvals" | "chats", number>;

const GROUPS: { title: string | null; links: { href: string; label: string; count?: keyof Counts }[] }[] = [
  { title: null, links: [{ href: "/admin", label: "Overview" }] },
  {
    title: "Selling",
    links: [
      { href: "/sell", label: "Sell in the shop" },
      { href: "/admin/shop-sales", label: "Shop sales" },
      { href: "/admin/scan", label: "Scan a label" },
      { href: "/admin/orders", label: "Online orders", count: "orders" },
      { href: "/admin/chats", label: "Customer chats", count: "chats" },
      { href: "/admin/customers", label: "Customers" },
      { href: "/admin/reviews", label: "Reviews", count: "reviews" },
      { href: "/admin/promos", label: "Promo codes" },
      { href: "/admin/notifications", label: "Notifications" },
    ],
  },
  {
    title: "Clothes",
    links: [
      { href: "/admin/products", label: "Products" },
      { href: "/admin/stock", label: "Stock and prices" },
      { href: "/admin/labels", label: "Price labels" },
      { href: "/admin/front-page", label: "Front page" },
    ],
  },
  {
    title: "Work",
    links: [
      { href: "/admin/tasks", label: "Tasks", count: "tasks" },
      { href: "/admin/approvals", label: "Approvals", count: "approvals" },
      { href: "/admin/reports", label: "Reports" },
    ],
  },
];

/** A menu beside the page on computers, and a row that slides sideways on phones. */
export default function AdminNav({ counts }: { counts: Counts }) {
  const pathname = usePathname();
  const current = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const link = current.current;
    const row = link?.closest("nav");
    if (link && row) row.scrollLeft = link.offsetLeft - 16;
  }, [pathname]);

  return (
    <nav
      aria-label="Admin"
      className="relative -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 pb-3 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:sticky lg:top-24 lg:mx-0 lg:block lg:self-start lg:border-0 lg:p-0"
    >
      {GROUPS.map((group) => (
        <div key={group.title ?? "top"} className="flex gap-1 lg:mb-5 lg:block">
          {group.title && <p className="mb-1 hidden px-3 text-xs font-medium text-ink-mute lg:block">{group.title}</p>}
          {group.links.map((l) => {
            const active = l.href === "/admin" ? pathname === l.href : pathname.startsWith(l.href);
            const n = l.count ? counts[l.count] : 0;
            return (
              <Link
                key={l.href}
                ref={active ? current : undefined}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[44px] items-center justify-between gap-2 whitespace-nowrap rounded-xl px-3 text-sm font-medium lg:min-h-[40px] ${
                  active ? "bg-ink text-paper" : "hover:bg-sand"
                }`}
              >
                {l.label}
                {n > 0 && (
                  <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${active ? "bg-white/20" : "bg-brand-light text-brand-dark"}`}>
                    {n}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
