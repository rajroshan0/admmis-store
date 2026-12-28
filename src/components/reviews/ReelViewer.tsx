"use client";

import { useEffect, useRef, useState } from "react";
import { CloseIcon, CommentIcon, HeartIcon, PlayIcon } from "@/components/Icons";
import Comments from "@/components/reviews/Comments";
import Stars from "@/components/reviews/Stars";
import { mediaUrl, type Review } from "@/lib/reviews";
import type { ReviewsCopy } from "@/lib/reviewsCopy";

export interface Slide {
  key: string;
  review: Review;
  kind: "photo" | "video";
  path: string;
}

function Clip({ slide, active, sound, labels }: { slide: Slide; active: boolean; sound: boolean; labels: ReviewsCopy }) {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(true);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (active) void el.play().catch(() => {}); // Browsers may refuse to start by themselves; the button then stays.
    else el.pause();
  }, [active]);
  const toggle = () => {
    const el = video.current;
    if (el) void (el.paused ? el.play().catch(() => {}) : el.pause());
  };
  return (
    <>
      <video
        ref={video} src={mediaUrl(slide.path)} poster={slide.review.poster ? mediaUrl(slide.review.poster) : undefined}
        muted={!sound} loop playsInline preload={active ? "auto" : "none"} onPlay={() => setPaused(false)} onPause={() => setPaused(true)}
        className="h-full w-full object-contain"
      />
      <button type="button" aria-label={labels.play} onClick={toggle} className="absolute inset-0 flex items-center justify-center">
        {paused && <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white"><PlayIcon width={34} height={34} /></span>}
      </button>
    </>
  );
}

/** Customers' photos and videos over the whole screen, one after another by swiping up. */
export default function ReelViewer({ slides, start, liked, userId, loginHref, labels, onLike, onCount, onClose }: {
  slides: Slide[];
  start: string;
  liked: ReadonlySet<string>;
  userId: string | null;
  loginHref: string;
  labels: ReviewsCopy;
  onLike: (review: Review) => void;
  onCount: (reviewId: string, n: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(start);
  const [sound, setSound] = useState(false);
  const [talking, setTalking] = useState<string | null>(null);

  useEffect(() => {
    const box = dialog.current!;
    if (!box.open) box.showModal();
    document.documentElement.style.overflow = "hidden";
    const rows = [...track.current!.children] as HTMLElement[];
    track.current!.scrollTop = rows.find((r) => r.dataset.key === start)?.offsetTop ?? 0;
    const watch = new IntersectionObserver((seen) => {
      const now = seen.find((s) => s.isIntersecting);
      if (now) setActive((now.target as HTMLElement).dataset.key!);
    }, { root: track.current, threshold: 0.6 });
    rows.forEach((r) => watch.observe(r));
    return () => {
      watch.disconnect();
      document.documentElement.style.overflow = "";
    };
  }, [start]);
  useEffect(() => setTalking(null), [active]);

  const round = "flex h-12 w-12 items-center justify-center rounded-full bg-black/55";
  return (
    <dialog ref={dialog} aria-label={labels.media} onClose={onClose} className="m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white backdrop:bg-black">
      <div ref={track} tabIndex={0} className="relative mx-auto h-dvh max-w-[min(100vw,62dvh)] snap-y snap-mandatory overflow-y-auto overscroll-contain outline-none [scrollbar-width:none]">
        {slides.map((slide) => {
          const { review } = slide;
          const on = liked.has(review.id);
          return (
            <div key={slide.key} data-key={slide.key} className="relative h-dvh snap-start snap-always overflow-hidden">
              {slide.kind === "video" ? (
                <Clip slide={slide} active={active === slide.key} sound={sound} labels={labels} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaUrl(slide.path)} alt="" loading="lazy" className="h-full w-full object-contain" />
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pr-20 pt-24">
                <p className="font-semibold">{review.author_name}</p>
                <Stars value={review.rating} label={labels.stars.replace("{n}", String(review.rating))} className="text-marigold" />
                {review.body && <p className="mt-1 line-clamp-4 break-words text-sm">{review.body}</p>}
              </div>
              <div className="absolute bottom-6 right-3 flex flex-col items-center gap-3 text-xs font-semibold">
                <span className="text-center">
                  <button type="button" aria-pressed={on} aria-label={on ? labels.unlike : labels.like} onClick={() => onLike(review)} className={`${round} ${on ? "text-[#ff6b93]" : ""}`}><HeartIcon filled={on} width={26} height={26} /></button>
                  {review.like_count}
                </span>
                <span className="text-center">
                  <button type="button" aria-label={labels.comments} aria-expanded={talking === slide.key} onClick={() => setTalking(slide.key)} className={round}><CommentIcon width={26} height={26} /></button>
                  {review.comment_count}
                </span>
                {slide.kind === "video" && (
                  <button type="button" aria-pressed={sound} onClick={() => setSound(!sound)} className="min-h-[44px] rounded-full bg-black/55 px-3">{sound ? labels.soundOff : labels.sound}</button>
                )}
              </div>
              {talking === slide.key && (
                <div className="absolute inset-x-0 bottom-0 max-h-[70%] overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-ink">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-sans text-base font-semibold">{labels.comments}</h3>
                    <button type="button" aria-label={labels.close} onClick={() => setTalking(null)} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-sand"><CloseIcon /></button>
                  </div>
                  <Comments reviewId={review.id} userId={userId} loginHref={loginHref} labels={labels} onCount={(n) => onCount(review.id, n)} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button type="button" aria-label={labels.close} onClick={() => dialog.current?.close()} className={`fixed right-3 top-3 ${round}`}><CloseIcon /></button>
    </dialog>
  );
}
