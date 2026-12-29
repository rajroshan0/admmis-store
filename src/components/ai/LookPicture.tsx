"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { HeartIcon } from "@/components/Icons";
import { TRYON_API, type Look } from "@/components/useTryOn";
import type { AiFashionCopy } from "@/lib/aiFashionCopy";
import type { TryOnCopy } from "@/lib/tryonCopy";

/** A finished picture with like, save, share and delete. Sharing sends the file itself, only after a yes. */
export default function LookPicture({ look, disabled, onDelete, labels, photoLabels }: {
  look: Look;
  disabled: boolean;
  onDelete: () => void;
  labels: AiFashionCopy;
  photoLabels: TryOnCopy;
}) {
  const [liked, setLiked] = useState(look.liked === true);
  const [share, setShare] = useState<"closed" | "loading" | "unsupported" | File>("closed");
  const download = `${TRYON_API}/${look.id}/download`;

  async function toggleLike() {
    const next = !liked;
    setLiked(next);
    const res = await fetch(`${TRYON_API}/${look.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ liked: next }),
    }).catch(() => null);
    if (!res?.ok) setLiked(!next);
  }

  // The file is fetched first: phones only open the share window straight after a tap.
  async function prepare() {
    setShare("loading");
    try {
      const res = await fetch(download, { cache: "no-store" });
      if (!res.ok) throw new Error("download");
      const blob = await res.blob();
      const file = new File([blob], `admmis-look.${blob.type.split("/")[1] ?? "jpg"}`, { type: blob.type });
      setShare(navigator.canShare?.({ files: [file] }) ? file : "unsupported");
    } catch {
      setShare("unsupported");
    }
  }

  async function send(file: File) {
    try {
      await navigator.share({ files: [file], title: labels.preview });
      setShare("closed");
    } catch (reason) {
      // Closing the phone's share window is not an error.
      setShare(reason instanceof Error && reason.name === "AbortError" ? "closed" : "unsupported");
    }
  }

  return (
    <div>
      <figure className="relative aspect-[3/4] overflow-hidden rounded-3xl bg-sand shadow-card">
        <Image src={look.imageUrl!} alt={photoLabels.result.replace("{name}", look.items.map((i) => i.name).join(", "))} fill unoptimized className="look-in object-cover" />
        <figcaption className="studio-tag">{labels.preview}</figcaption>
      </figure>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" aria-pressed={liked} onClick={() => void toggleLike()} className="btn-ghost !px-4">
          <HeartIcon filled={liked} width={20} height={20} className={liked ? "text-brand" : ""} /> {liked ? labels.liked : labels.like}
        </button>
        <a href={download} className="btn-ghost !px-4">{labels.save}</a>
        <button type="button" aria-expanded={share !== "closed"} onClick={() => void prepare()} className="btn-ghost !px-4">{labels.share}</button>
        <button type="button" disabled={disabled} onClick={onDelete} className="studio-link px-2">{photoLabels.delete}</button>
      </div>
      {share !== "closed" && (
        <div className="mt-3 rounded-2xl border border-line bg-white p-4 text-sm" role="status">
          <p>{share === "unsupported" ? labels.shareNo : labels.shareAsk}</p>
          <div className="mt-3 flex gap-2">
            {share !== "unsupported" && (
              <button type="button" disabled={share === "loading"} onClick={() => share instanceof File && void send(share)} className="btn-primary !px-4">
                {share === "loading" ? labels.shareWait : labels.shareYes}
              </button>
            )}
            <button type="button" onClick={() => setShare("closed")} className="btn-ghost !px-4">{labels.cancel}</button>
          </div>
        </div>
      )}
      <p className="mt-2 text-xs text-ink-soft">
        {photoLabels.note} <Link href="/account" className="whitespace-nowrap underline">{photoLabels.looks}</Link>
      </p>
    </div>
  );
}
