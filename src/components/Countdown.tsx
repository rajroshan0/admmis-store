"use client";

import { useEffect, useState } from "react";

/** Days, hours, minutes and seconds left until `to`. Disappears when the time has passed. */
export default function Countdown({ to, label, units }: { to: string; label: string; units: [string, string, string, string] }) {
  // Unknown until the browser runs, so the server's page and the browser's first one match.
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.floor((Date.parse(to) - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [to]);

  if (left === 0) return null;
  const parts = left === null ? null : [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];

  return (
    <span className="flex items-center gap-2.5" role="timer" aria-live="off">
      {label}
      <span className="offer-pill gap-2 tabular-nums">
        {units.map((unit, i) => (
          <span key={i}>
            {parts ? String(parts[i]).padStart(i ? 2 : 1, "0") : "--"}
            <small className="ml-0.5 text-xs font-semibold text-paper/60">{unit}</small>
          </span>
        ))}
      </span>
    </span>
  );
}
