import Link from "next/link";
import Countdown from "@/components/Countdown";
import { Snowfall, SnowScene } from "@/components/Snow";
import { offer } from "@/lib/offer";
import { pickLang } from "@/shared/format";
import { translate } from "@/shared/i18n";
import type { Lang } from "@/shared/types";

/** The season's offer on a snowy night, with a countdown (edit it in src/lib/offer.ts). */
export default function WinterOffer({ lang }: { lang: Lang }) {
  const { sale, countdown } = offer;
  return (
    <section className="winter relative overflow-hidden text-paper" aria-label={pickLang(lang, offer.title.en, offer.title.ne)}>
      <Snowfall count={56} />
      {offer.active && (
        <div className="container-page relative z-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 pb-3 pt-4 sm:gap-x-4 text-[0.95rem] font-bold sm:text-base">
          <p className="flex items-center gap-2.5">
            {pickLang(lang, sale.en, sale.ne)}
            <span className="offer-pill">{pickLang(lang, sale.offEn, sale.offNe)}</span>
          </p>
          <Countdown
            to={countdown.to}
            label={pickLang(lang, countdown.en, countdown.ne)}
            units={lang === "ne" ? ["दिन", "घ", "मि", "से"] : ["d", "h", "m", "s"]}
          />
          {offer.code && (
            <p className="flex items-center gap-2.5 lg:border-l lg:border-white/20 lg:pl-4">
              <span className="sm:hidden">{translate(lang, "offer.code_short")}</span>
              <span className="hidden sm:inline">{translate(lang, "offer.code")}</span>
              <span className="offer-pill !border-brand !bg-brand tracking-wide">{offer.code}</span>
            </p>
          )}
          <Link href={offer.href} className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-sm text-ink sm:px-5 transition hover:bg-marigold">
            {translate(lang, "offer.shop")} <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}
      <SnowScene year={offer.snowYear} />
    </section>
  );
}
