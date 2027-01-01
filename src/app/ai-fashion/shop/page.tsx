import type { Metadata } from "next";
import Link from "next/link";
import AskShop from "@/components/chat/AskShop";
import PushAsk from "@/components/push/PushAsk";
import { isAiFashionShown } from "@/lib/aiFashionServer";
import { getSessionUser } from "@/lib/auth";
import { getProductBySlug } from "@/lib/data";
import { getLang } from "@/lib/lang";
import { shopChatCopy } from "@/lib/shopChatCopy";
import { readChat } from "@/lib/shopChatServer";
import { createClient } from "@/lib/supabase/server";
import { productName } from "@/shared/format";

export const metadata: Metadata = { title: "Ask the shop", description: "Chat with the shopkeeper and ask for a real photo of any product." };

/** The part of AI Fashion where a person answers. It also works while the AI is switched off. */
export default async function AskShopPage({ searchParams }: { searchParams: Promise<{ about?: string | string[] }> }) {
  const [{ about }, lang, user] = await Promise.all([searchParams, getLang(), getSessionUser().catch(() => null)]);
  const words = shopChatCopy(lang);
  const slug = typeof about === "string" ? about.slice(0, 120) : "";
  const [found, chat] = await Promise.all([
    slug ? getProductBySlug(slug).catch(() => null) : null,
    user ? readChat(await createClient(), user.id) : null,
  ]);
  const here = found ? `/ai-fashion/shop?about=${found.slug}` : "/ai-fashion/shop";
  return (
    <div className="ai-page">
      <div className="container-page max-w-3xl pb-16 pt-8 sm:pt-12">
        <h1 className="text-3xl font-bold sm:text-4xl">{words.title}</h1>
        <p className="mt-2 max-w-xl text-pretty text-ink-soft">{words.sub}</p>
        {isAiFashionShown() && <Link href="/ai-fashion" className="mt-2 inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4">{words.stylist}</Link>}
        <section className="ai-glass mt-4 rounded-3xl p-4 sm:p-6" aria-label={words.title}>
          {!user ? (
            <>
              <h2 className="text-2xl font-semibold">{words.hello}</h2>
              <p className="mt-1 max-w-xl text-pretty text-sm text-ink-soft">{words.helloSub}</p>
              {found && <p className="mt-4 text-sm">{words.about} <b className="font-semibold">{productName(found, lang)}</b></p>}
              <Link href={`/login?next=${encodeURIComponent(here)}`} className="btn-brand mt-5">{words.login}</Link>
            </>
          ) : chat?.error ? (
            <p role="status">{words.closed}</p>
          ) : (
            <AskShop key={found?.id ?? ""} first={chat?.messages ?? []} words={words} product={found ? { id: found.id, name: productName(found, lang), slug: found.slug } : null} />
          )}
        </section>
        {user && !chat?.error && <PushAsk about="chat" className="mt-4" />}
      </div>
    </div>
  );
}
