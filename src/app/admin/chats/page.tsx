import Link from "next/link";
import ChatDone from "@/components/chat/ChatDone";
import ChatWindow from "@/components/chat/ChatWindow";
import NeedsCodes from "@/components/admin/NeedsCodes";
import PageTitle from "@/components/admin/PageTitle";
import { requireAdmin } from "@/lib/auth";
import { shopChatCopy } from "@/lib/shopChatCopy";
import { chatMissing, readChat } from "@/lib/shopChatServer";
import { createAdminClient } from "@/lib/supabase/admin";
import { telegramReady } from "@/lib/telegram";

export const metadata = { title: "Customer chats" };

interface Chat { user_id: string; last_at: string; last_from_shop: boolean }

export default async function ChatsPage({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  const { supabase, user } = await requireAdmin();
  const { c } = await searchParams;
  const [{ data, error }, { data: linked }] = await Promise.all([
    // Waiting customers first, then the newest.
    supabase.from("shop_chats").select("user_id, last_at, last_from_shop").order("last_from_shop").order("last_at", { ascending: false }).limit(100),
    createAdminClient().from("shop_telegram").select("telegram_id").eq("user_id", user.id).maybeSingle(),
  ]);
  if (error && !chatMissing(error)) throw new Error(error.message);
  if (error) return <div><PageTitle title="Customer chats" /><NeedsCodes file="015_shop_chat.sql" what="It adds the chat with customers." /></div>;

  const chats = data as Chat[];
  const open = typeof c === "string" && /^[0-9a-f-]{36}$/i.test(c) ? c : null;
  const ids = [...new Set([...chats.map((x) => x.user_id), ...(open ? [open] : [])])];
  const [{ data: people }, chat, { data: current }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").in("id", ids),
    open ? readChat(supabase, open) : null,
    open ? supabase.from("shop_chats").select("last_from_shop").eq("user_id", open).maybeSingle() : { data: null },
  ]);
  const name = (id: string) => (people ?? []).find((p) => p.id === id)?.full_name?.trim() || "Customer without a name";
  const time = (at: string) => new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div>
      <PageTitle title="Customer chats" sub="Questions from “Ask the shop”. Customers see your answer on the website." />
      {(!telegramReady() || !linked) && (
        <p className="mb-5 rounded-2xl bg-marigold-light px-4 py-3 text-sm">
          <b>You don’t get these in Telegram yet.</b>{" "}
          {!telegramReady() ? <>Add <code>TELEGRAM_TOKEN</code> in Render. See <code>docs/shop-chat.md</code>.</> : <>Connect your Telegram on the <Link href="/sell" className="underline">Sell page</Link>, under “Use Telegram”.</>}
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-[18rem_minmax(0,1fr)]">
        <div className={`min-w-0 ${open ? "max-xl:hidden" : ""}`}>
          {chats.length === 0 ? <p className="card p-6 text-sm text-ink-soft">No questions yet.</p> : (
            <ul className="card divide-y divide-line overflow-hidden">
              {chats.map((x) => (
                <li key={x.user_id}>
                  <Link href={`/admin/chats?c=${x.user_id}`} aria-current={x.user_id === open ? "page" : undefined} className={`flex min-h-[56px] items-center justify-between gap-3 px-4 py-2 text-sm ${x.user_id === open ? "bg-sand" : "hover:bg-sand/40"}`}>
                    <span className="min-w-0"><b className="block truncate font-medium">{name(x.user_id)}</b><span className="text-ink-soft">{time(x.last_at)}</span></span>
                    {!x.last_from_shop && <span className="shrink-0 rounded-full bg-brand-light px-2.5 py-1 text-xs font-semibold text-brand-dark">Waiting</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {open && chat && (
          <section className="card min-w-0 p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4">
              <h2 className="text-lg font-semibold">{name(open)}</h2>
              <span className="flex flex-wrap items-center gap-x-4">
                {current && !current.last_from_shop && <ChatDone customer={open} />}
                <Link href="/admin/chats" className="inline-flex min-h-[44px] items-center text-sm font-medium underline underline-offset-4 xl:hidden">All chats</Link>
              </span>
            </div>
            {chat.messages.length === 0 ? <p className="text-sm text-ink-soft">This customer has not asked anything.</p>
              : <ChatWindow key={open} customer={open} first={chat.messages} words={{ ...shopChatCopy("en"), write: "Write an answer…" }} />}
          </section>
        )}
      </div>
    </div>
  );
}
