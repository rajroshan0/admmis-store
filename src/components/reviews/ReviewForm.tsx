"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { StarIcon } from "@/components/Icons";
import { resizeImage } from "@/lib/resizeImage";
import { prepareVideo } from "@/lib/reviewMedia";
import { filesOf, MAX_PHOTOS, mediaUrl, REVIEW_BUCKET, REVIEW_COLUMNS, type Review } from "@/lib/reviews";
import type { ReviewsCopy } from "@/lib/reviewsCopy";
import { createClient } from "@/lib/supabase/client";

/** A photo or video already in the shop, or one chosen just now. */
type Media = { path: string; url: string; blob?: undefined } | { path?: undefined; url: string; blob: Blob; ext: string };

export default function ReviewForm({ productId, userId, review, labels, onDone, onCancel }: {
  productId: string;
  userId: string;
  review: Review | null;
  labels: ReviewsCopy;
  onDone: (review: Review) => void;
  onCancel: () => void;
}) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [body, setBody] = useState(review?.body ?? "");
  const [photos, setPhotos] = useState<Media[]>((review?.photos ?? []).map((path) => ({ path, url: mediaUrl(path) })));
  const [video, setVideo] = useState<Media | null>(review?.video ? { path: review.video, url: mediaUrl(review.video) } : null);
  const [poster, setPoster] = useState<Media | null>(review?.poster ? { path: review.poster, url: mediaUrl(review.poster) } : null);
  const [percent, setPercent] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const local = useRef<string[]>([]);
  useEffect(() => () => local.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const chosen = (blob: Blob, ext: string): Media => {
    const url = URL.createObjectURL(blob);
    local.current.push(url);
    return { url, blob, ext };
  };

  async function addPhotos(files: FileList | null) {
    setError("");
    for (const file of Array.from(files ?? []).slice(0, MAX_PHOTOS - photos.length)) {
      try {
        const { blob, ext } = await resizeImage(file, 1280, 0.8);
        setPhotos((now) => [...now, chosen(blob, ext)].slice(0, MAX_PHOTOS));
      } catch {
        setError(labels.photoError);
      }
    }
  }

  async function addVideo(file: File | undefined) {
    if (!file) return;
    setError("");
    setPercent(0);
    try {
      const ready = await prepareVideo(file, setPercent);
      setVideo(chosen(ready.blob, ready.ext));
      setPoster(chosen(ready.poster, "jpg"));
    } catch (e) {
      setError(e instanceof Error && e.message === "long" ? labels.videoLong : labels.videoError);
    }
    setPercent(null);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (rating === 0) return setError(labels.pickStars);
    setError("");
    setBusy(true);
    const supabase = createClient();
    const bucket = supabase.storage.from(REVIEW_BUCKET);
    const added: string[] = [];
    const store = async (item: Media | null) => {
      if (!item) return null;
      if (item.path !== undefined) return item.path;
      const path = `${userId}/${crypto.randomUUID()}.${item.ext}`;
      const { error: failed } = await bucket.upload(path, item.blob, { contentType: item.blob.type.split(";")[0], cacheControl: "31536000" });
      if (failed) throw failed;
      added.push(path);
      return path;
    };
    try {
      const row = {
        rating,
        body: body.trim() || null,
        photos: (await Promise.all(photos.map(store))).filter((p): p is string => p !== null),
        video: await store(video),
        poster: await store(poster),
      };
      const table = supabase.from("reviews");
      const { data, error: failed } = await (review ? table.update(row).eq("id", review.id) : table.insert({ ...row, product_id: productId }))
        .select(REVIEW_COLUMNS).single();
      if (failed) throw failed;
      const kept = filesOf(data as Review);
      const old = review ? filesOf(review).filter((path) => !kept.includes(path)) : [];
      if (old.length > 0) await bucket.remove(old);
      onDone(data as Review);
    } catch {
      if (added.length > 0) await bucket.remove(added);
      setError(labels.error);
      setBusy(false);
    }
  }

  const pick = "btn-ghost cursor-pointer focus-within:border-ink focus-within:ring-2 focus-within:ring-ink/20";
  return (
    <form onSubmit={onSubmit} className="card max-w-2xl space-y-5 p-5">
      <fieldset>
        <legend className="label">{labels.yourStars}</legend>
        <div className="flex">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full focus-within:ring-2 focus-within:ring-ink">
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" aria-label={labels.stars.replace("{n}", String(n))} />
              <StarIcon filled={n <= rating} width={34} height={34} strokeWidth={1.2} className={n <= rating ? "text-marigold-dark" : "text-ink-mute"} />
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor="review-body">{labels.words}</label>
        <textarea id="review-body" className="input min-h-[110px]" maxLength={1500} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <div>
        {(photos.length > 0 || video) && (
          <ul className="mb-3 flex flex-wrap gap-3">
            {photos.map((p) => (
              <li key={p.url} className="w-20 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="h-24 w-20 rounded-lg bg-sand object-cover" />
                <button type="button" className="studio-link !text-sm" onClick={() => setPhotos((now) => now.filter((x) => x !== p))}>{labels.remove}</button>
              </li>
            ))}
            {video && (
              <li className="w-20 text-center">
                <video src={video.url} poster={poster?.url} muted playsInline preload="metadata" className="h-24 w-20 rounded-lg bg-ink object-cover" />
                <button type="button" className="studio-link !text-sm" onClick={() => { setVideo(null); setPoster(null); }}>{labels.remove}</button>
              </li>
            )}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {photos.length < MAX_PHOTOS && (
            <label className={pick}>
              {labels.addPhotos}
              <input type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
            </label>
          )}
          {!video && percent === null && (
            <label className={pick}>
              {labels.addVideo}
              <input type="file" accept="video/*" className="sr-only" disabled={busy} onChange={(e) => { void addVideo(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          )}
        </div>
        {percent !== null && <p role="status" className="mt-2 text-sm font-medium">{labels.preparing.replace("{n}", String(percent))}</p>}
        <p className="mt-2 text-sm text-ink-soft">{labels.photoRule}</p>
      </div>
      <p className="text-sm text-ink-soft">{labels.public}</p>
      {error && <p role="alert" className="rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-dark">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={busy || percent !== null}>{busy ? labels.sending : labels.send}</button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={onCancel}>{labels.cancel}</button>
      </div>
    </form>
  );
}
