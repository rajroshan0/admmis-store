"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CommentIcon, HeartIcon, PlayIcon } from "@/components/Icons";
import { useLang } from "@/components/LangProvider";
import Comments from "@/components/reviews/Comments";
import ReelViewer, { type Slide } from "@/components/reviews/ReelViewer";
import ReviewForm from "@/components/reviews/ReviewForm";
import Stars from "@/components/reviews/Stars";
import { average, filesOf, mediaUrl, REVIEW_BUCKET, type Review } from "@/lib/reviews";
import { reviewDate, reviewsCopy } from "@/lib/reviewsCopy";
import type { ProductReviews } from "@/lib/reviewsServer";
import { createClient } from "@/lib/supabase/client";

const FIRST = 6;

const slidesOf = (review: Review): Slide[] => [
  ...(review.video ? [{ key: review.video, review, kind: "video" as const, path: review.video }] : []),
  ...review.photos.map((path) => ({ key: path, review, kind: "photo" as const, path })),
];

/** Reviews of a product: stars, words, photos and videos, with likes and comments. */
export default function Reviews({ productId, slug, data }: { productId: string; slug: string; data: ProductReviews }) {
  const { lang } = useLang();
  const labels = reviewsCopy(lang);
  const router = useRouter();
  const [shown, setShown] = useState(data.shown);
  const [mine, setMine] = useState(data.mine);
  const [liked, setLiked] = useState<ReadonlySet<string>>(new Set(data.liked));
  const [writing, setWriting] = useState(false);
  const [talking, setTalking] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [note, setNote] = useState("");
  const loginHref = `/login?next=${encodeURIComponent(`/product/${slug}#reviews`)}`;
  const slides = shown.flatMap(slidesOf);
  const stars = (n: number) => labels.stars.replace("{n}", String(n));
  const patch = (id: string, change: Partial<Review>) => setShown((now) => now.map((r) => (r.id === id ? { ...r, ...change } : r)));

  async function like(review: Review) {
    if (!data.userId) return router.push(loginHref);
    const on = !liked.has(review.id);
    const apply = (add: boolean) => {
      setLiked((now) => {
        const next = new Set(now);
        if (add) next.add(review.id);
        else next.delete(review.id);
        return next;
      });
      setShown((now) => now.map((r) => (r.id === review.id ? { ...r, like_count: Math.max(0, r.like_count + (add ? 1 : -1)) } : r)));
    };
    apply(on);
    const table = createClient().from("review_likes");
    const { error } = on ? await table.insert({ review_id: review.id }) : await table.delete().eq("review_id", review.id).eq("user_id", data.userId);
    if (error && error.code !== "23505") {
      apply(!on);
      setNote(labels.error);
    }
  }

  async function report(review: Review) {
    const { error } = await createClient().from("review_reports").insert({ review_id: review.id });
    setNote(error && error.code !== "23505" ? labels.error : labels.reported);
  }

  async function removeMine() {
    if (!mine || !window.confirm(labels.removeAsk)) return;
    const supabase = createClient();
    const { error } = await supabase.from("reviews").delete().eq("id", mine.id);
    if (error) return setNote(labels.error);
    const files = filesOf(mine);
    if (files.length > 0) await supabase.storage.from(REVIEW_BUCKET).remove(files);
    setShown((now) => now.filter((r) => r.id !== mine.id));
    setMine(null);
    router.refresh();
  }

  function saved(review: Review) {
    setMine(review);
    setShown((now) => now.filter((r) => r.id !== review.id));
    setWriting(false);
    router.refresh();
  }

  const tile = (slide: Slide, className: string) => (
    <button key={slide.key} type="button" onClick={() => setViewing(slide.key)} aria-label={labels.open.replace("{name}", slide.review.author_name)} className={`relative shrink-0 overflow-hidden rounded-xl bg-ink ${className}`}>
      {(slide.kind === "photo" || slide.review.poster) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaUrl(slide.kind === "photo" ? slide.path : slide.review.poster!)} alt="" loading="lazy" className="h-full w-full object-cover" />
      )}
      {slide.kind === "video" && <span className="absolute inset-0 flex items-center justify-center"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white"><PlayIcon /></span></span>}
    </button>
  );

  return (
    <section id="reviews" className="mt-16 scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-2xl font-semibold">{labels.title}</h2>
          {shown.length > 0 ? (
            <p className="mt-1 flex flex-wrap items-center gap-x-2">
              <Stars value={average(shown)} label={stars(average(shown))} size={20} />
              <b>{average(shown)}</b>
              <span className="text-ink-soft">{shown.length === 1 ? labels.countOne : labels.count.replace("{n}", String(shown.length))}</span>
            </p>
          ) : (
            <p className="mt-1 text-ink-soft">{labels.none}</p>
          )}
        </div>
        {!mine && !writing && (data.canReview ? (
          <button type="button" className="btn-primary" onClick={() => setWriting(true)}>{labels.write}</button>
        ) : !data.userId && (
          <Link href={loginHref} className="studio-link text-brand-dark">{labels.logIn}</Link>
        ))}
      </div>

      {writing && data.userId && (
        <div className="mt-5"><ReviewForm productId={productId} userId={data.userId} review={mine} labels={labels} onDone={saved} onCancel={() => setWriting(false)} /></div>
      )}
      {mine && !writing && (
        <div className="mt-5 rounded-2xl bg-sand/60 px-4 py-3 text-sm">
          {mine.status !== "shown" && (
            <>
              <p role="status" className="font-medium">{mine.status === "waiting" ? labels.waiting : labels.notShown}</p>
              <p className="mt-2 flex flex-wrap items-center gap-2"><Stars value={mine.rating} label={stars(mine.rating)} /> <span className="break-words">{mine.body}</span></p>
              {slidesOf(mine).length > 0 && (
                <ul className="mt-2 flex gap-2">
                  {slidesOf(mine).map((s) => (
                    <li key={s.key} className="h-20 w-16 overflow-hidden rounded-lg bg-ink">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {(s.kind === "photo" || mine.poster) && <img src={mediaUrl(s.kind === "photo" ? s.path : mine.poster!)} alt="" className="h-full w-full object-cover" />}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <p className="flex gap-x-5">
            {data.canReview && <button type="button" className="studio-link !text-sm" onClick={() => setWriting(true)}>{labels.edit}</button>}
            <button type="button" className="studio-link !text-sm" onClick={removeMine}>{labels.remove}</button>
          </p>
        </div>
      )}

      {slides.length > 0 && (
        <div className="mt-6">
          <h3 className="font-sans text-base font-semibold">{labels.media}</h3>
          <div className="-mx-4 mt-3 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">{slides.slice(0, 24).map((s) => tile(s, "h-52 w-[7.3rem] sm:h-64 sm:w-36"))}</div>
        </div>
      )}

      <p role="status" className="mt-2 text-sm text-ink-soft">{note}</p>
      <ul className="max-w-3xl divide-y divide-line">
        {shown.slice(0, all ? undefined : FIRST).map((r) => {
          const on = liked.has(r.id);
          return (
            <li key={r.id} className="py-5">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <b>{r.author_name}</b>
                <Stars value={r.rating} label={stars(r.rating)} />
                <span className="text-sm text-ink-soft">{labels.buyer}, {reviewDate(r.created_at, lang)}</span>
              </p>
              {r.body && <p className="mt-2 max-w-prose whitespace-pre-line break-words leading-relaxed">{r.body}</p>}
              {slidesOf(r).length > 0 && <div className="mt-3 flex flex-wrap gap-2">{slidesOf(r).map((s) => tile(s, "h-24 w-20"))}</div>}
              <div className="mt-1 flex flex-wrap items-center gap-x-5 text-sm font-medium">
                <button type="button" aria-pressed={on} aria-label={`${on ? labels.unlike : labels.like} (${r.like_count})`} onClick={() => like(r)} className={`flex min-h-[44px] items-center gap-1.5 ${on ? "text-brand" : "hover:text-brand"}`}>
                  <HeartIcon filled={on} width={20} height={20} /> {r.like_count}
                </button>
                <button type="button" aria-expanded={talking === r.id} onClick={() => setTalking(talking === r.id ? null : r.id)} className="flex min-h-[44px] items-center gap-1.5 hover:text-brand">
                  <CommentIcon width={20} height={20} /> {labels.comments} {r.comment_count}
                </button>
                {data.userId && data.userId !== r.user_id && <button type="button" onClick={() => report(r)} className="min-h-[44px] text-ink-soft hover:text-ink">{labels.report}</button>}
              </div>
              {talking === r.id && (
                <div className="mt-2 rounded-2xl bg-sand/50 p-4">
                  <Comments reviewId={r.id} userId={data.userId} loginHref={loginHref} labels={labels} onCount={(n) => patch(r.id, { comment_count: n })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!all && shown.length > FIRST && <button type="button" className="btn-ghost mt-2" onClick={() => setAll(true)}>{labels.showAll}</button>}

      {viewing && (
        <ReelViewer
          slides={slides} start={viewing} liked={liked} userId={data.userId} loginHref={loginHref} labels={labels}
          onLike={like} onCount={(id, n) => patch(id, { comment_count: n })} onClose={() => setViewing(null)}
        />
      )}
    </section>
  );
}
