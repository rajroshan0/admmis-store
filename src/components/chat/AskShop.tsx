"use client";

import ChatWindow from "@/components/chat/ChatWindow";
import type { ChatMessage } from "@/lib/shopChat";
import type { ShopChatCopy } from "@/lib/shopChatCopy";

/** The customer's side of the chat, with a few questions to start from. */
export default function AskShop({ first, words, product }: {
  first: ChatMessage[];
  words: ShopChatCopy;
  product: { id: string; name: string; slug: string } | null;
}) {
  return (
    <ChatWindow
      first={first}
      words={words}
      product={product}
      start={product ? words.firstPhoto : ""}
      empty={(write) => (
        <>
          <h2 className="text-2xl font-semibold">{words.hello}</h2>
          <p className="mt-1 max-w-xl text-pretty text-sm text-ink-soft">{words.helloSub}</p>
          {!product && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {words.starters.map((s) => <li key={s}><button type="button" onClick={() => write(s)} className="chip min-h-[44px] text-left">{s}</button></li>)}
            </ul>
          )}
        </>
      )}
    />
  );
}
