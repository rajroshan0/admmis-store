"use client";

import Image from "next/image";
import { useEffect, useRef, type PointerEvent } from "react";
import type { Garment } from "@/lib/looks";
import type { Wearer } from "@/lib/tryon";

export interface RailGarment extends Garment {
  id: string;
  wearer: Wearer;
  /** Colours in stock. */
  colors: string[];
  /** True when `rail` is an ordinary product photo, shown as a card on the hanger. */
  card?: boolean;
  name: string;
  price: string;
  soldOut: boolean;
  /** Chosen in the admin area. */
  chosen: boolean;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Hanger() {
  return (
    <svg viewBox="0 0 100 48" className="rail-hanger" aria-hidden="true">
      <path d="M50 22V15c0-4 7-4.500 7-9.500a7 7 0 0 0-14 0" fill="none" stroke="#77787a" strokeWidth="2" strokeLinecap="round" />
      <path d="M50 20c7 0 10 4 42 19 6 3 5 8 0 8-9 0-24-11-42-11S17 47 8 47c-5 0-6-5 0-8 32-15 35-19 42-19Z" fill="#d9a066" />
      <path d="M50 21.500c6 0 10 4 40 18" fill="none" stroke="#f0c896" strokeWidth="1.500" strokeLinecap="round" />
    </svg>
  );
}

/** Garments hang from their hooks, swing like pendulums, and can be dragged or swiped along the bar. */
export default function ClothesRail({
  garments,
  worn,
  selected,
  labelledBy,
  onPick,
}: {
  garments: RailGarment[];
  /** Slugs the models are wearing; their hangers stay on the rail, empty. */
  worn: string[];
  selected: string[];
  labelledBy: string;
  onPick: (slug: string) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const slots = useRef<(HTMLButtonElement | null)[]>([]);
  const swing = useRef(garments.map(() => ({ angle: 0, speed: 0 })));
  const frame = useRef(0);
  const railSpeed = useRef(0);
  const lastScroll = useRef(0);
  const drag = useRef<{ start: number; from: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);

  function wake() {
    if (frame.current || reducedMotion()) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = clamp((now - last) / 1000, 0.001, 0.034);
      last = now;
      const left = track.current?.scrollLeft ?? 0;
      railSpeed.current = (lastScroll.current - left) / dt;
      lastScroll.current = left;
      const push = clamp(railSpeed.current * 0.62, -520, 520);
      let live = push !== 0;
      swing.current.forEach((s, i) => {
        s.speed += (-68 * s.angle - 7.2 * s.speed + push) * dt;
        s.angle = clamp(s.angle + s.speed * dt, -11, 11);
        const moving = Math.abs(s.angle) > 0.02 || Math.abs(s.speed) > 0.1;
        if (!moving) s.angle = s.speed = 0;
        live = live || moving;
        const slot = slots.current[i];
        if (slot) slot.style.transform = `rotate(${s.angle}deg)`;
      });
      frame.current = live ? requestAnimationFrame(step) : 0;
    };
    frame.current = requestAnimationFrame(step);
  }

  function nudge(index: number, amount: number) {
    const s = swing.current[index];
    if (!s) return;
    s.speed += amount;
    wake();
  }

  // The garments land on the rail one after another, then settle.
  useEffect(() => {
    const timers = garments.map((_, i) => window.setTimeout(() => nudge(i, i % 2 ? -34 : 34), 850 + i * 75));
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A hanger rocks when its garment is taken or returned.
  const lastWorn = useRef(worn);
  useEffect(() => {
    garments.forEach((g, i) => {
      if (worn.includes(g.slug) !== lastWorn.current.includes(g.slug)) nudge(i, 60);
    });
    lastWorn.current = worn;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worn.join()]);

  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    skipClick.current = false;
    if (e.pointerType !== "mouse" || e.button !== 0) return; // touch scrolls natively
    drag.current = { start: e.clientX, from: e.currentTarget.scrollLeft, moved: false };
  }
  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const el = e.currentTarget;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.start) < 6 || el.scrollWidth <= el.clientWidth) return;
      d.moved = skipClick.current = true;
      el.setPointerCapture(e.pointerId);
    }
    el.scrollLeft = d.from - (e.clientX - d.start) * 1.15;
  }
  const pointerEnd = () => {
    drag.current = null;
  };

  return (
    <div className="rail">
      <div className="rail-bar" aria-hidden="true" />
      <div
        ref={track}
        role="group"
        aria-labelledby={labelledBy}
        className="rail-track"
        onScroll={wake}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerEnd}
        onPointerCancel={pointerEnd}
        onPointerLeave={() => !drag.current?.moved && pointerEnd()}
        onClickCapture={(e) => {
          if (!skipClick.current) return;
          skipClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {garments.map((g, i) => (
          <button
            key={g.slug}
            ref={(el) => {
              slots.current[i] = el;
            }}
            type="button"
            aria-label={`${g.name}, ${g.price}`}
            aria-pressed={selected.includes(g.slug)}
            onClick={() => {
              nudge(i, 24);
              onPick(g.slug);
            }}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" && !drag.current?.moved) nudge(i, clamp(-e.movementX, -26, 26) * 1.5);
            }}
            className="rail-slot"
            style={{ width: `${g.width}rem` }}
          >
            <span className="rail-drop" style={{ animationDelay: `${0.1 + i * 0.075}s` }}>
              {!g.ownHanger && <Hanger />}
              <span
                className={`rail-garment ${worn.includes(g.slug) ? "is-taken" : ""} ${g.card ? "is-card" : ""}`}
                style={{ height: `${g.height}rem`, top: g.ownHanger ? 0 : "1.05rem" }}
              >
                <Image src={g.rail} alt="" fill sizes="12rem" draggable={false} className={g.card ? "object-cover" : "object-contain object-top"} />
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
