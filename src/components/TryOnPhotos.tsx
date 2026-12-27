"use client";

import Image from "next/image";
import type { PhotoSlot } from "@/lib/tryon";
import type { TryOnCopy } from "@/lib/tryonCopy";

/** Upload tiles for the customer's own photos: one for a single person, two for a couple. */
export default function TryOnPhotos({ slots, photos, disabled, labels, onUpload, onRemove }: {
  slots: PhotoSlot[];
  photos: Partial<Record<PhotoSlot, string | null>>;
  disabled: boolean;
  labels: TryOnCopy;
  onUpload: (slot: PhotoSlot, file: File) => void;
  onRemove: (slot: PhotoSlot) => void;
}) {
  return (
    <div className="flex gap-3">
      {slots.map((slot) => {
        const photo = photos[slot];
        return (
          <div key={slot} className="w-24 shrink-0 lg:w-20">
            <label
              className={`relative flex aspect-[4/5] items-center justify-center overflow-hidden rounded-xl border text-center text-xs font-semibold leading-snug focus-within:ring-2 focus-within:ring-brand ${
                photo ? "border-transparent" : "border-dashed border-ink-soft bg-white/70 p-2 hover:border-ink hover:bg-white"
              } ${disabled ? "opacity-60" : "cursor-pointer"}`}
            >
              {photo ? <Image src={photo} alt={labels.slots[slot]} fill unoptimized sizes="6rem" className="object-cover" /> : labels.slots[slot]}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={disabled}
                aria-label={photo ? `${labels.replace}: ${labels.slots[slot]}` : labels.slots[slot]}
                className="absolute inset-0 cursor-pointer opacity-0 file:cursor-pointer"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUpload(slot, file);
                  e.target.value = "";
                }}
              />
            </label>
            {photo && (
              <button type="button" disabled={disabled} onClick={() => onRemove(slot)} className="min-h-[36px] w-full text-xs underline underline-offset-2">
                {labels.remove}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
