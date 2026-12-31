import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AiFashion from "@/components/ai/AiFashion";
import { SparkleIcon } from "@/components/Icons";
import { getStylePreferences } from "@/lib/account";
import { aiFashionCopy } from "@/lib/aiFashionCopy";
import { aiFashionLimits, isAiFashionEnabled, isAiFashionShown } from "@/lib/aiFashionServer";
import { getSessionUser } from "@/lib/auth";
import { getLang } from "@/lib/lang";
import { isPersonalTryOnEnabled } from "@/lib/personalTryonServer";
import { shopChatCopy } from "@/lib/shopChatCopy";
import { tryOnCopy } from "@/lib/tryonCopy";

export const metadata: Metadata = {
  title: "AI Fashion",
  description: "Ask our AI stylist for an outfit from the shop, and see it on yourself.",
};

export default async function AiFashionPage() {
  if (!isAiFashionShown()) notFound();
  const [lang, user] = await Promise.all([getLang(), getSessionUser().catch(() => null)]);
  const labels = aiFashionCopy(lang);
  const taste = user ? await getStylePreferences(user.id) : null;
  return (
    <div className="ai-page">
      <div className="container-page pb-16 pt-8 sm:pt-12">
        <h1 className="flex items-center gap-2.5 text-3xl font-bold sm:text-4xl">
          <SparkleIcon width={32} height={32} className="text-brand" />
          {labels.title}
        </h1>
        <p className="mt-2 max-w-xl text-pretty text-ink-soft">{labels.sub}</p>
        <AiFashion
          signedIn={!!user}
          enabled={isAiFashionEnabled()}
          pictures={isPersonalTryOnEnabled()}
          chatLimit={aiFashionLimits().chat}
          taste={taste}
          labels={labels}
          photoLabels={tryOnCopy(lang)}
          askShop={shopChatCopy(lang).title}
        />
      </div>
    </div>
  );
}
