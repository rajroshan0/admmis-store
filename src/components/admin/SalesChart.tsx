"use client";

import { useState } from "react";
import { formatNPR } from "@/shared/format";

export interface Bar {
  label: string;
  short: string;
  total: number;
  orders: number;
}

/** A round number at or above the highest bar. */
function ceiling(max: number) {
  if (max <= 0) return 1000;
  const unit = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 8, 10].map((n) => n * unit).find((n) => n >= max)!;
}
const compact = (n: number) => (n >= 100_000 ? `${+(n / 100_000).toFixed(1)} lakh` : n >= 10_000 ? `${+(n / 1000).toFixed(1)}K` : n.toLocaleString("en-IN"));

export default function SalesChart({ bars, title }: { bars: Bar[]; title: string }) {
  const [active, setActive] = useState<number | null>(null);
  const top = ceiling(Math.max(...bars.map((b) => b.total)));
  const shown = active === null ? null : bars[active];
  const every = Math.ceil(bars.length / 6);

  return (
    <section>
      <div className="flex min-h-[2.75rem] flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p aria-live="polite" className="text-sm text-ink-soft">
          {shown ? <><b className="text-base text-ink">{formatNPR(shown.total)}</b> {shown.label}, {shown.orders} {shown.orders === 1 ? "sale" : "sales"}</> : "Point at or tap a bar"}
        </p>
      </div>
      <div className="flex gap-3">
        <div aria-hidden="true" className="relative h-52 w-12 shrink-0 text-right text-xs tabular-nums text-ink-soft">
          {[1, 0.5, 0].map((f) => <span key={f} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - f) * 100}%` }}>{compact(top * f)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative flex h-52" onPointerLeave={() => setActive(null)}>
            {[0, 50, 100].map((y) => <span key={y} className="pointer-events-none absolute inset-x-0 h-px bg-line" style={{ top: `${y}%` }} />)}
            {bars.map((b, i) => (
              <button
                key={b.label}
                type="button"
                aria-label={`${b.label}: ${formatNPR(b.total)}, ${b.orders} ${b.orders === 1 ? "sale" : "sales"}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                className="relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center px-px"
              >
                <span className={`w-full max-w-6 rounded-t ${active === i ? "bg-brand-dark" : "bg-brand"}`} style={{ height: b.total > 0 ? `max(3px, ${(b.total / top) * 100}%)` : 0 }} />
              </button>
            ))}
          </div>
          <div aria-hidden="true" className="relative mt-2 flex text-xs text-ink-soft">
            {bars.map((b, i) => <span key={b.label} className={`flex min-w-0 flex-1 whitespace-nowrap ${i === bars.length - 1 ? "justify-end" : "justify-center"}`}>{i % every === 0 ? b.short : ""}</span>)}
          </div>
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-medium">See the numbers as a list</summary>
        <table className="w-full max-w-md text-left">
          <thead><tr className="text-ink-soft"><th className="py-1 font-medium">When</th><th className="py-1 text-right font-medium">Sales</th><th className="py-1 text-right font-medium">Amount</th></tr></thead>
          <tbody className="tabular-nums">{bars.filter((b) => b.orders > 0).map((b) => <tr key={b.label} className="border-t border-line"><td className="py-1">{b.label}</td><td className="text-right">{b.orders}</td><td className="text-right">{formatNPR(b.total)}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}
