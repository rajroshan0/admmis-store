"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Stars from "@/components/reviews/Stars";
import { saveError, showDate } from "@/lib/adminShared";
import { filesOf, mediaUrl, REVIEW_BUCKET, type Review } from "@/lib/reviews";
import { createClient } from "@/lib/supabase/client";

type ProductLink = { name_en: string; slug: string } | null;
export type DeskReview = Review & { products: ProductLink };
export interface Report {
  id: string;
  review_id: string;
  comment_id: string | null;
  created_at: string;
  reviews: { author_name: string; body: string | null; products: ProductLink } | null;
  review_comments: { author_name: string; body: string } | null;
}

export default function ReviewDesk({ reviews, reports }: { reviews: DeskReview[]; reports: Report[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(work: () => PromiseLike<{ error: { code?: string; message?: string } | null }>) {
    setBusy(true);
    const { error: failed } = await work();
    setBusy(false);
    setError(failed ? saveError(failed) : "");
    router.refresh();
  }

  const setStatus = (id: string, status: Review["status"]) => run(() => createClient().from("reviews").update({ status }).eq("id", id));
  const remove = (r: DeskReview) => {
    if (!window.confirm(`Delete ${r.author_name}'s review and its photos for good? Hide keeps it, but not in the shop.`)) return;
    void run(async () => {
      const supabase = createClient();
      const done = await supabase.from("reviews").delete().eq("id", r.id);
      if (!done.error && filesOf(r).length > 0) await supabase.storage.from(REVIEW_BUCKET).remove(filesOf(r));
      return done;
    });
  };
  const close = (report: Report) => createClient().from("review_reports").delete().eq("review_id", report.review_id)[report.comment_id ? "eq" : "is"]("comment_id", report.comment_id);
  const accept = (report: Report) => run(async () => {
    const supabase = createClient();
    const done = report.comment_id
      ? await supabase.from("review_comments").update({ hidden: true }).eq("id", report.comment_id)
      : await supabase.from("reviews").update({ status: "hidden" }).eq("id", report.review_id);
    return done.error ? done : close(report);
  });

  return (
    <div className="max-w-3xl">
      {error && <p role="alert" className="mb-4 rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-dark">{error}</p>}
      {reports.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-lg font-semibold">Reported by customers</h2>
          <ul className="card divide-y divide-line">
            {reports.map((r) => (
              <li key={r.id} className="p-4 text-sm">
                <p className="text-ink-soft">{r.comment_id ? "Comment" : "Review"} on {r.reviews?.products?.name_en ?? "a product"}, {showDate(r.created_at)}</p>
                <p className="mt-1 whitespace-pre-line break-words text-base"><b>{(r.review_comments ?? r.reviews)?.author_name}</b> {(r.review_comments ?? r.reviews)?.body}</p>
                <p className="flex flex-wrap gap-x-5">
                  <button type="button" disabled={busy} className="studio-link !text-sm" onClick={() => accept(r)}>Hide it</button>
                  <button type="button" disabled={busy} className="studio-link !text-sm" onClick={() => run(() => close(r))}>It is fine</button>
                  {r.reviews?.products && <Link href={`/product/${r.reviews.products.slug}#reviews`} className="studio-link !text-sm">See it in the shop</Link>}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {reviews.length === 0 && <p className="rounded-2xl bg-sand/60 px-4 py-5 text-sm text-ink-soft">No reviews here.</p>}
      <ul className="space-y-3">
        {reviews.map((r) => (
          <li key={r.id} className="card p-4 text-sm">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <b className="text-base">{r.author_name}</b>
              <Stars value={r.rating} label={`${r.rating} out of 5 stars`} />
              <span className="text-ink-soft">{showDate(r.created_at)}</span>
            </p>
            {r.products && <Link href={`/product/${r.products.slug}#reviews`} className="studio-link !text-sm">{r.products.name_en}</Link>}
            {r.body && <p className="whitespace-pre-line break-words text-base">{r.body}</p>}
            {(r.video || r.photos.length > 0) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {r.video && <video src={mediaUrl(r.video)} poster={r.poster ? mediaUrl(r.poster) : undefined} controls playsInline preload="none" className="h-64 max-w-full rounded-xl bg-ink" />}
                {r.photos.map((p) => (
                  <a key={p} href={mediaUrl(p)} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mediaUrl(p)} alt={`Photo by ${r.author_name}`} loading="lazy" className="h-64 max-w-full rounded-xl object-cover" />
                  </a>
                ))}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {r.status !== "shown" && <button type="button" disabled={busy} className="btn-primary" onClick={() => setStatus(r.id, "shown")}>Show in shop</button>}
              {r.status !== "hidden" && <button type="button" disabled={busy} className="btn-ghost" onClick={() => setStatus(r.id, "hidden")}>Hide</button>}
              <button type="button" disabled={busy} className="btn-danger ml-auto" onClick={() => remove(r)}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
