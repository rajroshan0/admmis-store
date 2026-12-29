"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import LookPicture from "@/components/ai/LookPicture";
import OutfitCards from "@/components/ai/OutfitCards";
import { LOGIN } from "@/components/ai/StylistChat";
import type { useStylist } from "@/components/ai/useStylist";
import { SparkleIcon } from "@/components/Icons";
import TryOnPhotos from "@/components/TryOnPhotos";
import { useTryOn } from "@/components/useTryOn";
import { MAX_QUESTION, STYLES, type StylistAnswer, type Style } from "@/lib/aiFashion";
import type { AiFashionCopy } from "@/lib/aiFashionCopy";
import type { StylePreferences } from "@/lib/profile";
import type { PhotoSlot, TryOnSubject } from "@/lib/tryon";
import type { TryOnCopy } from "@/lib/tryonCopy";

const WHO: TryOnSubject[] = ["woman", "man", "couple"];

/** Choose who, style and budget; get an outfit from the shop; then see it on your own photo. */
export default function LookMaker({ stylist, signedIn, enabled, pictures, taste, labels, photoLabels }: {
  stylist: ReturnType<typeof useStylist>;
  signedIn: boolean;
  enabled: boolean;
  pictures: boolean;
  /** Choices saved in the customer's profile. */
  taste: StylePreferences | null;
  labels: AiFashionCopy;
  photoLabels: TryOnCopy;
}) {
  const [who, setWho] = useState<TryOnSubject>(taste?.who ?? "woman");
  const [ownPhoto, setOwnPhoto] = useState(true);
  const [styles, setStyles] = useState<Style[]>(taste?.styles ?? []);
  const [budget, setBudget] = useState("");
  const [text, setText] = useState("");
  const [outfit, setOutfit] = useState<StylistAnswer | null>(null);
  const side = useRef<HTMLDivElement>(null);
  const room = useTryOn(signedIn && pictures, photoLabels, "ai_fashion");
  const { account, busy, result } = room;
  const { look, finding, lookError } = stylist;

  const slots: PhotoSlot[] = who === "couple" ? ["couple_1", "couple_2"] : ["me"];
  const photo = slots.map((s) => account?.photos[s]).find(Boolean);
  const working = finding || !!busy;
  const rupees = Number(budget);

  function change(next: TryOnSubject) {
    setWho(next);
    setOutfit(null);
    room.clear();
  }

  async function find(e: FormEvent) {
    e.preventDefault();
    if (working || !enabled || !look?.left) return;
    room.clear();
    setOutfit(null);
    side.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setOutfit(await stylist.findLook({ who, styles, budget: rupees >= 100 ? Math.min(Math.round(rupees), 1_000_000) : null, text: text.trim() }));
  }

  const items = outfit?.items.flatMap(({ product, color }) => (color ? [{ productId: product.id, color }] : [])) ?? [];
  const canSee = items.length > 0 && !working && !!account && account.remaining > 0 && (!ownPhoto || !!photo);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <form onSubmit={find} className="ai-glass space-y-5 rounded-3xl p-4 sm:p-6">
        <fieldset disabled={working}>
          <legend className="label">{labels.who}</legend>
          <div className="flex flex-wrap gap-2">
            {WHO.map((w) => (
              <button key={w} type="button" aria-pressed={who === w} onClick={() => change(w)} className={`chip ${who === w ? "chip-active" : ""}`}>{labels.whos[w]}</button>
            ))}
          </div>
        </fieldset>

        <fieldset disabled={working}>
          <legend className="label">{labels.photo}</legend>
          <div className="flex flex-wrap gap-2">
            {[true, false].map((own) => (
              <button key={String(own)} type="button" aria-pressed={ownPhoto === own} onClick={() => { setOwnPhoto(own); room.clear(); }} className={`chip ${ownPhoto === own ? "chip-active" : ""}`}>
                {own ? (who === "couple" ? photoLabels.ourPhotos : photoLabels.myPhoto) : who === "couple" ? photoLabels.models : photoLabels.model}
              </button>
            ))}
          </div>
          {ownPhoto && (
            <div className="mt-3 flex flex-wrap items-start gap-3">
              {signedIn && pictures && (
                <TryOnPhotos slots={slots} photos={account?.photos ?? {}} disabled={working || !account} labels={photoLabels} onUpload={(s, f) => void room.uploadPhoto(s, f)} onRemove={(s) => void room.removePhoto(s)} />
              )}
              <p className="min-w-[10rem] flex-1 text-sm text-ink-soft">{who === "couple" ? photoLabels.coupleHelp : photoLabels.photoHelp}</p>
            </div>
          )}
        </fieldset>

        <fieldset disabled={working}>
          <legend className="label">{labels.style}</legend>
          <div className="flex flex-wrap gap-2">
            {STYLES.map((s) => {
              const on = styles.includes(s);
              return (
                <button key={s} type="button" aria-pressed={on} onClick={() => setStyles((all) => (on ? all.filter((x) => x !== s) : [...all, s]))} className={`chip ${on ? "chip-active" : ""}`}>
                  {labels.styles[s]}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div>
          <label className="label" htmlFor="ai-budget">{labels.budget}</label>
          <input id="ai-budget" className="input" inputMode="numeric" maxLength={7} placeholder="5000" value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, ""))} />
        </div>
        <div>
          <label className="label" htmlFor="ai-wish">{labels.wish}</label>
          <textarea id="ai-wish" className="input" rows={3} maxLength={MAX_QUESTION} placeholder={labels.wishHint} value={text} onChange={(e) => setText(e.target.value)} />
        </div>

        {signedIn || !enabled ? (
          <div>
            <button type="submit" disabled={working || !enabled || !look?.left} className="btn-brand w-full">
              <SparkleIcon width={19} height={19} className={finding ? "ai-thinking" : ""} />
              {finding ? labels.thinking : outfit ? labels.findAgain : labels.find}
            </button>
            {look && (
              <p className="mt-2 text-sm font-medium" aria-live="polite">
                {look.left === 0 ? labels.findNone : labels.findLeft.replace("{n}", String(look.left)).replace("{limit}", String(look.limit))}
              </p>
            )}
          </div>
        ) : (
          <Link href={LOGIN} className="btn-brand w-full">{labels.login}</Link>
        )}
        {lookError && <p role="alert" className="text-sm font-medium text-brand-dark">{lookError}</p>}
      </form>

      <div ref={side} className="scroll-mt-20 space-y-5">
        {!outfit && (
          <div className="flex min-h-[14rem] flex-col items-center justify-center rounded-3xl border border-dashed border-ink/20 p-6 text-center text-ink-soft lg:min-h-[28rem]" aria-live="polite">
            <SparkleIcon width={34} height={34} className={`text-brand ${finding ? "ai-thinking" : ""}`} />
            <p className="mt-3">{finding ? labels.thinking : labels.outfitEmpty}</p>
          </div>
        )}
        {outfit && (
          <div className={`grid items-start gap-5 ${result || busy === "picture" ? "md:grid-cols-2" : ""}`}>
            {result ? (
              <LookPicture key={result.id} look={result} disabled={working} onDelete={() => void room.removeLook(result.id)} labels={labels} photoLabels={photoLabels} />
            ) : busy === "picture" ? (
              <div className="relative aspect-[3/4] overflow-hidden rounded-3xl bg-sand" aria-busy="true">
                {ownPhoto && photo && <Image src={photo} alt="" fill unoptimized className="object-cover" />}
                <span className="look-scan scan-loop" aria-hidden="true" />
                <p role="status" className="studio-caption">{photoLabels.working}</p>
              </div>
            ) : null}
            <section className="ai-glass rounded-3xl p-4 sm:p-6">
              <h2 className="text-2xl font-semibold">{labels.outfit}</h2>
              <p className="mt-2 whitespace-pre-line text-pretty">{outfit.reply}</p>
              <OutfitCards answer={outfit} labels={labels} />
              {items.length > 0 && pictures && (
                <div className="mt-5 border-t border-line pt-4">
                  {ownPhoto && (
                    <p className="mb-3 text-xs text-ink-soft">
                      {who === "couple" ? photoLabels.coupleConsent : photoLabels.consent}{" "}
                      <Link href="/legal/privacy" className="underline">{photoLabels.privacy}</Link>
                    </p>
                  )}
                  <button type="button" disabled={!canSee} onClick={() => void room.create({ subject: who, ownPhoto, consent: ownPhoto, items })} className="btn-brand">
                    {ownPhoto ? labels.see[who] : labels.see.model}
                  </button>
                  <p className="mt-2 text-sm font-medium" aria-live="polite">
                    {ownPhoto && account && !photo
                      ? photoLabels.errors.profile_photo_required
                      : account && photoLabels.left.replace("{n}", String(account.remaining)).replace("{limit}", String(account.limit))}
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
        {room.error && <p role="alert" className="text-sm font-medium text-brand-dark">{room.error}</p>}
      </div>
    </div>
  );
}
