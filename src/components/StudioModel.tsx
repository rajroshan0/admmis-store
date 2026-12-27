"use client";

import Image from "next/image";
import { useState } from "react";
import type { Wearer } from "@/lib/tryon";

export interface Outfit {
  slug: string | null;
  image: string;
  alt: string;
}

/** One model in the studio. When `worn` changes, a line of light wipes the old outfit away. */
export default function StudioModel({ who, outfits, worn, place }: {
  who: Wearer;
  outfits: Outfit[];
  worn: string | null;
  /** Beside the other model, alone in the middle, or out of the picture. */
  place: "pair" | "solo" | "away";
}) {
  const [look, setLook] = useState({ worn, previous: null as string | null, change: 0 });
  if (look.worn !== worn) setLook({ worn, previous: look.worn, change: look.change + 1 });
  const { change, previous } = look;

  return (
    <div className={`studio-model studio-${who} is-${place}`} aria-hidden={place === "away"}>
      {outfits.map((o) => (
        <Image
          key={o.slug ?? "everyday"}
          src={o.image}
          alt={o.slug === worn ? o.alt : ""}
          aria-hidden={o.slug !== worn}
          fill
          priority={change === 0 && o.slug === worn}
          loading={change === 0 && o.slug === worn ? undefined : "eager"}
          sizes="(min-width: 1024px) 32rem, 76vw"
          className={`object-contain object-bottom ${
            o.slug === worn ? (change > 0 ? "look-in" : "") : change > 0 && o.slug === previous ? "look-out" : "invisible"
          }`}
        />
      ))}
      {change > 0 && <span key={change} className="look-scan" aria-hidden="true" />}
    </div>
  );
}
