import Image from "next/image";
import Link from "next/link";
import OfferSticker from "@/components/OfferSticker";
import { offer } from "@/lib/offer";
import { pickLang } from "@/shared/format";
import { translate } from "@/shared/i18n";
import type { Lang } from "@/shared/types";

/** Wide campaign photo with the current offer (edit the offer in src/lib/offer.ts). */
export default function FestiveBanner({
  lang,
  photo,
  cta,
  offLabel,
}: {
  lang: Lang;
  photo: string;
  cta: string;
  offLabel: string;
}) {
  const title = pickLang(lang, offer.title.en, offer.title.ne);

  return (
    <section className="container-page pt-16 sm:pt-24">
      <div className="relative overflow-hidden rounded-[2rem] bg-night text-white">
        <div className="relative aspect-[4/3] sm:absolute sm:inset-0 sm:aspect-auto">
          <Image src={photo} alt="" fill sizes="(min-width: 1152px) 72rem, 100vw" className="object-cover object-[80%_30%]" />
          <div
            className="absolute inset-0 bg-gradient-to-t from-night via-night/10 to-transparent sm:bg-gradient-to-r sm:from-night/90 sm:via-night/40"
            aria-hidden="true"
          />
        </div>
        <div className="relative px-6 pb-8 sm:flex sm:min-h-[26rem] sm:max-w-md sm:flex-col sm:justify-center sm:p-12">
          <OfferSticker
            lang={lang}
            title={title}
            percent={offer.percent}
            offLabel={offLabel}
            className="-mt-14 mb-5 w-28 sm:mt-0 sm:w-32"
          />
          <h2 className="text-balance text-4xl font-extrabold sm:text-5xl">{title}</h2>
          <p className="mt-3 text-white/80">{pickLang(lang, offer.strip.en, offer.strip.ne)}</p>
          {offer.code && (
            <p className="mt-3 text-sm">
              {translate(lang, "offer.code")}{" "}
              <b className="ml-1 rounded-md bg-brand px-2 py-1 tracking-wide">{offer.code}</b>
            </p>
          )}
          <Link href={offer.href} className="btn-marigold mt-6 self-start px-8">
            {cta}
          </Link>
        </div>
      </div>
    </section>
  );
}
