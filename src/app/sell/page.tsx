import type { Metadata } from "next";
import Link from "next/link";
import NeedsCodes from "@/components/admin/NeedsCodes";
import TelegramCode from "@/components/sell/TelegramCode";
import SellDesk from "@/components/sell/SellDesk";
import { nepalDayStart } from "@/lib/adminShared";
import { requireStaff } from "@/lib/auth";
import { readCode } from "@/lib/itemCode";
import { getLang } from "@/lib/lang";
import { salesMissing } from "@/lib/sell";
import { fill, sellCopy } from "@/lib/sellCopy";
import { formatNPR } from "@/shared/format";

export const metadata: Metadata = { title: "Sell", robots: { index: false, follow: false } };

/** The counter of the physical shop: scan, discount, payment, done. */
export default async function SellPage({ searchParams }: { searchParams: Promise<{ add?: string | string[] }> }) {
  const { supabase, user, isAdmin } = await requireStaff();
  const [lang, { add }, { data: sales, error }, { data: rules }] = await Promise.all([
    getLang(),
    searchParams,
    supabase.from("shop_sales").select("id, sale_number, total, cancelled_at, created_at").eq("sold_by", user.id)
      .gte("created_at", nepalDayStart().toISOString()).order("created_at", { ascending: false }).limit(200),
    supabase.from("shop_rules").select("staff_discount").eq("id", 1).maybeSingle(),
  ]);
  if (error && !salesMissing(error)) throw new Error(error.message);
  const words = sellCopy(lang);
  const time = (at: string) => new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="container-page max-w-5xl py-6 sm:py-10">
      <h1 className="mb-5 text-3xl font-semibold">{words.title}</h1>
      {error ? <NeedsCodes file="012_shop_sales.sql" what="It adds selling in the shop." /> : (
        <>
          <SellDesk userId={user.id} add={typeof add === "string" ? readCode(add) : null} limit={isAdmin ? null : rules?.staff_discount ?? 0} words={words} />
          <section className="mt-10">
            <h2 className="mb-2 text-lg font-semibold">{words.mine}</h2>
            {(sales ?? []).length === 0 ? <p className="text-sm text-ink-soft">{words.none}</p> : (
              <ul className="card divide-y divide-line">
                {(sales ?? []).map((s) => (
                  <li key={s.id}>
                    <Link href={`/sell/sale/${s.id}`} className="flex min-h-[48px] items-center justify-between gap-4 px-4 py-2 text-sm hover:bg-sand/40">
                      <span><b className="font-medium">{fill(words.sale.done, { n: s.sale_number })}</b> <span className="text-ink-soft">{time(s.created_at)}</span></span>
                      <span className={s.cancelled_at ? "text-ink-mute line-through" : "font-semibold"}>{formatNPR(s.total)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <TelegramCode words={words.telegram} />
        </>
      )}
    </div>
  );
}
