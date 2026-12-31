"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import ClothesRail, { type RailGarment } from "@/components/ClothesRail";
import { Snowfall } from "@/components/Snow";
import StudioModel, { type Outfit } from "@/components/StudioModel";
import TryOnPhotos from "@/components/TryOnPhotos";
import { TRYON_API, useTryOn } from "@/components/useTryOn";
import { EVERYDAY_IMAGE, HIM_IMAGE, STUDIO_IMAGE, type StudioCopy } from "@/lib/looks";
import { offer } from "@/lib/offer";
import { productHref, type PhotoSlot, type TryOnSubject, type Wearer } from "@/lib/tryon";
import type { TryOnCopy } from "@/lib/tryonCopy";

const VIEWS: TryOnSubject[] = ["woman", "man", "couple"];
type Picks = Record<Wearer, { slug: string; color: string } | null>;

/**
 * Landing-page hero. Visitors choose woman, man or couple, dress the models from the rail,
 * and can switch the same studio to try-on to see the clothes on themselves.
 */
export default function StudioHero({ eyebrow, title, accent, cta, garments, labels, shopHref, tryOn }: {
  eyebrow: string;
  /** A new line in the text starts a new line on screen. */
  title: string;
  accent: string;
  cta: string;
  garments: RailGarment[];
  labels: StudioCopy;
  shopHref: Record<TryOnSubject, string>;
  /** Null hides try-on completely. */
  tryOn: { enabled: boolean; limit: number; labels: TryOnCopy; open: TryOnSubject | null; item: string | null } | null;
}) {
  const [view, setView] = useState<TryOnSubject>(tryOn?.open ?? "couple");
  const [trying, setTrying] = useState(Boolean(tryOn?.open));
  const [ownPhoto, setOwnPhoto] = useState(true);
  const [picks, setPicks] = useState<Picks>(() => {
    // The first one with a picture on the model. The man changes his t-shirt only for clothes chosen in the admin area.
    const first = (w: Wearer) => {
      const g = garments.find((x) => x.worn && x.wearer === w && (w === "woman" || x.chosen));
      return g ? { slug: g.slug, color: g.colors[0] ?? "" } : null;
    };
    const start: Picks = { woman: first("woman"), man: first("man") };
    return { ...start, ...(tryOn?.open && asPick(garments, tryOn.item)) };
  });
  const [last, setLast] = useState<Wearer>("woman");
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  const text = tryOn?.labels;
  const room = useTryOn(trying && Boolean(tryOn?.enabled), tryOn?.labels ?? EMPTY);
  const { account, busy, result } = room;

  const inView = (w: Wearer) => view === "couple" || view === w;
  const onRail = garments.filter((g) => inView(g.wearer) && (!trying || g.colors.length > 0));
  const picked = (w: Wearer) => (inView(w) ? onRail.find((g) => g.slug === picks[w]?.slug) : undefined);
  const chosen = (["woman", "man"] as Wearer[]).flatMap((w) => picked(w) ?? []);
  const shown = picked(view === "couple" ? last : view) ?? chosen[0];
  const wornBy = (w: Wearer) => garments.find((g) => g.worn && g.slug === picks[w]?.slug)?.slug ?? null;
  const worn = (["woman", "man"] as Wearer[]).flatMap((w) => wornBy(w) ?? []);

  const outfits = (w: Wearer): Outfit[] => [
    ...garments.flatMap((g) =>
      g.worn && g.wearer === w ? [{ slug: g.slug, image: g.worn, alt: labels.model.replace("{name}", g.name) }] : [],
    ),
    w === "woman"
      ? { slug: null, image: EVERYDAY_IMAGE, alt: labels.her }
      : { slug: null, image: HIM_IMAGE, alt: labels.him },
  ];
  const place = (w: Wearer) => (view === "couple" ? "pair" : view === w ? "solo" : "away");

  // A "Try on" button on a product card leads to /?try=woman&item=product. Opening it empties that part
  // of the address, so the same button works again later.
  const params = useSearchParams();
  const askedView = VIEWS.find((v) => v === params.get("try"));
  const askedItem = params.get("item");
  useEffect(() => {
    if (!tryOn || !askedView) return;
    if (!busy) {
      setTrying(true);
      setView(askedView);
      setPicks((now) => ({ ...now, ...asPick(garments, askedItem) }));
      if (askedView !== "couple") setLast(askedView);
      room.clear();
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("try");
    url.searchParams.delete("item");
    window.history.replaceState(null, "", url);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per request in the address
  }, [askedView, askedItem]);

  function choose(next: TryOnSubject) {
    setView(next);
    room.clear();
  }
  function pick(slug: string) {
    const g = garments.find((x) => x.slug === slug);
    if (!g || busy) return;
    setPicks({ ...picks, [g.wearer]: picks[g.wearer]?.slug === slug ? null : { slug, color: g.colors[0] ?? "" } });
    setLast(g.wearer);
    room.clear();
  }
  function toggleTryOn() {
    setTrying(!trying);
    room.clear();
    section.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  const slots: PhotoSlot[] = view === "couple" ? ["couple_1", "couple_2"] : ["me"];
  const photos = trying && ownPhoto ? slots.flatMap((s) => account?.photos[s] ?? []) : [];
  const canCreate =
    !!account && !busy && account.remaining > 0 && chosen.length > 0 && (!ownPhoto || photos.length > 0);

  const loginHref = `/login?next=${encodeURIComponent(`/?try=${view}${chosen[0] ? `&item=${chosen[0].slug}` : ""}`)}`;

  function create() {
    stage.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    void room.create({
      subject: view,
      ownPhoto,
      // The text beside the button says that pressing it is the agreement.
      consent: ownPhoto,
      items: chosen.map((g) => ({ productId: g.id, color: picks[g.wearer]!.color })),
    });
  }

  return (
    <section ref={section} className="studio relative flex scroll-mt-16 flex-col overflow-hidden lg:block">
      {/* The shop photo, behind the words, the models and the rail. */}
      <div className="studio-backdrop" aria-hidden="true">
        <Image src={STUDIO_IMAGE} alt="" fill priority sizes="100vw" className="studio-room object-cover" />
      </div>
      <div className={`studio-haze ${trying ? "is-trying" : ""}`} aria-hidden="true" />
      {offer.snowYear && <Snowfall count={28} className="-z-[1]" />}

      {/* This box spans the whole studio on computers, so only its text column may catch clicks. */}
      <div className="container-page relative z-10 contents lg:pointer-events-none lg:grid lg:min-h-[min(calc(100svh-4rem),50rem)] lg:grid-cols-[minmax(0,27rem)_1fr] lg:items-center">
        <div className="studio-words contents lg:pointer-events-auto lg:block lg:py-6">
          <div className="order-1 px-4 pb-4 pt-9 sm:px-6 lg:p-0">
            {!trying && <p className="studio-eyebrow hero-fade">{eyebrow}</p>}
            <h1 className={trying ? "sr-only" : "studio-title"}>
              {title.split("\n").map((line, i) => (
                <span key={line}>
                  <span className="hero-word-mask">
                    <span className="hero-word" style={{ animationDelay: `${0.05 + i * 0.12}s` }}>{line}</span>
                  </span>{" "}
                </span>
              ))}
              <span className="studio-accent hero-fade" style={{ animationDelay: "0.35s" }}>{accent}</span>
            </h1>
            {trying && text ? (
              <div>
                <h2 className="text-3xl font-bold">{text.titles[view]}</h2>
                <div role="group" aria-label={text.who} className="mt-3 flex gap-2">
                  {[true, false].map((own) => (
                    <button
                      key={String(own)}
                      type="button"
                      aria-pressed={own === ownPhoto}
                      disabled={!!busy}
                      onClick={() => {
                        setOwnPhoto(own);
                        room.clear();
                      }}
                      className={`chip min-h-[44px] px-5 font-medium ${own === ownPhoto ? "chip-active" : ""}`}
                    >
                      {own ? (view === "couple" ? text.ourPhotos : text.myPhoto) : view === "couple" ? text.models : text.model}
                    </button>
                  ))}
                </div>
                {ownPhoto && (
                  <div className="mt-3 flex items-start gap-4">
                    <TryOnPhotos
                      slots={slots}
                      photos={account?.photos ?? {}}
                      disabled={!account || !!busy}
                      labels={text}
                      onUpload={(slot, file) => {
                        room.clear();
                        void room.uploadPhoto(slot, file);
                      }}
                      onRemove={(slot) => {
                        room.clear();
                        void room.removePhoto(slot);
                      }}
                    />
                    <p className="text-sm leading-snug text-ink-soft">
                      {busy === "photo" ? text.loading : view === "couple" ? text.coupleHelp : text.photoHelp}
                      {!tryOn?.enabled && <span className="mt-2 block font-semibold text-brand-dark">{text.offHelp}</span>}
                      {room.signedOut && (
                        <Link href={loginHref} className="studio-link !flex w-fit text-brand-dark">
                          {text.loginPhoto}
                        </Link>
                      )}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <Link href={shopHref[view]} className="btn-primary studio-cta">
                {view === "woman" ? labels.shopWomen : view === "man" ? labels.shopMen : cta}
              </Link>
            )}
          </div>

          {/* Clothes rail: on phones this sits below the models */}
          <div className={`order-3 px-4 py-6 sm:px-6 lg:p-0 ${trying ? "rail-small lg:mt-4" : "lg:mt-9"}`}>
            <h2 id="studio-rail" className="text-base font-bold">
              {trying && text ? text.garment[view] : labels.rail}
            </h2>
            {onRail.length > 0 ? (
              <ClothesRail
                key={`${view}${trying}`}
                garments={onRail}
                worn={worn}
                selected={chosen.map((g) => g.slug)}
                labelledBy="studio-rail"
                onPick={pick}
              />
            ) : (
              <p className="mt-2 text-sm text-ink-soft">{labels.empty}</p>
            )}

            {trying && text ? (
              <div className="max-w-[27rem]">
                {chosen.length === 0 && <p className="text-sm">{text.pick}</p>}
                {chosen.map((g) => (
                  <div key={g.slug} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
                    <span className="font-semibold">{g.name}</span>
                    <span role="group" aria-label={`${text.color}: ${g.name}`} className="flex flex-wrap gap-1.5">
                      {g.colors.map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-pressed={c === picks[g.wearer]?.color}
                          disabled={!!busy}
                          onClick={() => setPicks({ ...picks, [g.wearer]: { slug: g.slug, color: c } })}
                          className={`chip min-h-[36px] px-3 capitalize ${c === picks[g.wearer]?.color ? "chip-active" : ""}`}
                        >
                          {c.toLowerCase()}
                        </button>
                      ))}
                    </span>
                  </div>
                ))}

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {room.signedOut ? (
                    <Link href={loginHref} className="btn-primary px-8 text-base">
                      {text.login}
                    </Link>
                  ) : (
                    <button type="button" disabled={!canCreate} onClick={create} className="btn-primary px-8 text-base">
                      {text.generate}
                    </button>
                  )}
                  <span className="text-sm text-ink-soft">
                    {!tryOn?.enabled
                      ? text.off
                      : account && ownPhoto && photos.length === 0
                        ? text.errors.profile_photo_required
                        : account && text.left.replace("{n}", String(account.remaining)).replace("{limit}", String(tryOn.limit))}
                  </span>
                </div>

                {ownPhoto && photos.length > 0 && !result && (
                  <p className="mt-3 text-[0.8125rem] leading-snug text-ink-soft">
                    {view === "couple" ? text.coupleConsent : text.consent}{" "}
                    <Link href="/legal/privacy" target="_blank" className="underline">{text.privacy}</Link>
                    {" · "}
                    <Link href="/legal/terms" target="_blank" className="underline">{text.terms}</Link>
                  </p>
                )}

                <div aria-live="polite" className="mt-2 text-sm">
                  {busy === "picture" && <p>{text.working}</p>}
                  {room.error && <p className="font-medium text-brand-dark">{room.error}</p>}
                  {!room.error && !busy && !result && account?.remaining === 0 && <p>{text.errors.daily_limit_reached}</p>}
                  {result && (
                    <p className="flex flex-wrap items-center gap-x-4">
                      <span className="font-semibold">{text.ready}</span>
                      <a href={`${TRYON_API}/${result.id}/download`} className="studio-link">
                        {text.download}
                      </a>
                      <button type="button" disabled={!!busy} onClick={() => void room.removeLook(result.id)} className="studio-link">
                        {text.delete}
                      </button>
                      {result.items.map((item) => (
                        <Link key={item.slug} href={productHref(item.slug, item.color)} className="studio-link text-brand-dark">
                          {result.items.length > 1 ? item.name : labels.view}
                        </Link>
                      ))}
                    </p>
                  )}
                </div>

                {account && account.looks.some((l) => l.imageUrl) && (
                  <div className="mt-2">
                    <h3 className="font-sans text-sm font-semibold">{text.looks}</h3>
                    <div className="mt-1 flex gap-2 overflow-x-auto p-1">
                      {account.looks.map(
                        (l) =>
                          l.imageUrl && (
                            <button
                              key={l.id}
                              type="button"
                              disabled={!!busy}
                              aria-pressed={l.id === result?.id}
                              aria-label={text.result.replace("{name}", l.items.map((x) => x.name).join(", "))}
                              onClick={() => {
                                room.clear();
                                room.setResult(l);
                                stage.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
                              }}
                              className="relative h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-sand aria-pressed:ring-2 aria-pressed:ring-brand"
                            >
                              <Image src={l.imageUrl} alt="" fill unoptimized sizes="3rem" className="object-cover" />
                            </button>
                          ),
                      )}
                    </div>
                  </div>
                )}
                <p className="mt-2 text-xs text-ink-soft">{text.note}</p>
              </div>
            ) : (
              <>
                <div aria-live="polite" className="min-h-[6.25rem]">
                  <p className="line-clamp-1 font-semibold">{shown?.name ?? labels.everyday}</p>
                  {shown ? (
                    <>
                      <p className="mt-0.5 text-sm text-ink-soft">
                        <span className="text-base text-ink">{shown.price}</span>
                        {shown.soldOut && ` · ${labels.soldOut}`}
                        {!shown.worn && tryOn && !shown.soldOut && ` · ${labels.notWorn}`}
                      </p>
                      <p className="flex flex-wrap gap-x-5">
                        <Link href={productHref(shown.slug, picks[shown.wearer]?.color)} className="studio-link text-brand-dark">
                          {labels.view}
                        </Link>
                        <button type="button" onClick={() => pick(shown.slug)} className="studio-link">
                          {labels.hangBack}
                        </button>
                      </p>
                    </>
                  ) : (
                    <p className="mt-0.5 text-sm text-ink-soft">{labels.everydayHint}</p>
                  )}
                </div>
                <p className="max-w-xs text-xs text-ink-soft">{labels.note}</p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* The studio */}
      <div ref={stage} className="studio-stage order-2 scroll-mt-16" aria-busy={busy === "picture"}>
        <div className="studio-floor">
          {result?.imageUrl || photos.length > 0 ? (
            <div className="studio-frames">
              {result?.imageUrl ? (
                <figure key={result.id} className="studio-frame">
                  <Image
                    src={result.imageUrl}
                    alt={text!.result.replace("{name}", result.items.map((x) => x.name).join(", "))}
                    fill
                    unoptimized
                    className="look-in object-contain"
                  />
                  <span className="look-scan" aria-hidden="true" />
                  <figcaption className="studio-tag">{text!.after}</figcaption>
                </figure>
              ) : (
                photos.map((src, i) => (
                  <figure key={src} className="studio-frame">
                    <Image src={src} alt={text!.yourPhoto} fill unoptimized className="object-cover" />
                    {busy === "picture" && <span className="look-scan scan-loop" aria-hidden="true" />}
                    {i === 0 && (
                      <figcaption className="studio-caption">
                        {busy === "picture" ? text!.working : view === "couple" ? text!.beforeCouple : text!.before}
                      </figcaption>
                    )}
                  </figure>
                ))
              )}
            </div>
          ) : (
            <>
              <StudioModel who="man" outfits={outfits("man")} worn={wornBy("man")} place={place("man")} />
              <StudioModel who="woman" outfits={outfits("woman")} worn={wornBy("woman")} place={place("woman")} />
              {busy === "picture" && <span className="look-scan scan-loop" aria-hidden="true" />}
            </>
          )}
        </div>
        <div className="studio-doors">
          <div role="group" aria-label={labels.views} className="flex rounded-full bg-white/90 p-1 shadow-card">
            {VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={v === view}
                disabled={!!busy}
                onClick={() => choose(v)}
                className={`min-h-[44px] rounded-full px-3.5 text-sm font-semibold transition sm:px-5 ${
                  v === view ? "bg-ink text-paper" : "text-ink hover:bg-sand"
                }`}
              >
                {labels[v]}
              </button>
            ))}
          </div>
          {tryOn && (
            <button type="button" aria-pressed={trying} disabled={!!busy} onClick={toggleTryOn} className={`${trying ? "btn-ghost" : "btn-brand"} min-h-[52px] px-5 shadow-card sm:px-7`}>
              {trying ? labels.close : labels.tryOn}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** This garment as the chosen one for whoever wears it. Empty when it isn't on the rail. */
function asPick(garments: RailGarment[], slug: string | null): Partial<Picks> {
  const g = garments.find((x) => x.slug === slug);
  return g ? { [g.wearer]: { slug: g.slug, color: g.colors[0] ?? "" } } : {};
}

/** Used only while try-on is hidden, when nothing can fail. */
const EMPTY = { errors: {} } as TryOnCopy;
