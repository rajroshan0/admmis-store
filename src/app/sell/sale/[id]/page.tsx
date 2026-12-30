import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QrCode from "@/components/QrCode";
import ReturnForm from "@/components/returns/ReturnForm";
import ReturnList from "@/components/returns/ReturnList";
import CancelSale from "@/components/sell/CancelSale";
import SaleLines from "@/components/sell/SaleLines";
import SendBill from "@/components/sell/SendBill";
import { showDate } from "@/lib/adminShared";
import { requireStaff } from "@/lib/auth";
import { billEmailReady } from "@/lib/billEmail";
import { getLang } from "@/lib/lang";
import { otherPieces, piecesLeft, returnsOf } from "@/lib/returns";
import { returnsCopy } from "@/lib/returnsCopy";
import { SALE_COLUMNS, type ShopSale } from "@/lib/sell";
import { billMessage, billSubject, fill, sellCopy } from "@/lib/sellCopy";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Sale", robots: { index: false, follow: false } };

/** One sale: straight after selling, and later to send the receipt again. Staff can open only their own. */
export default async function SalePage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, isAdmin } = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data }, lang] = await Promise.all([supabase.from("shop_sales").select(SALE_COLUMNS).eq("id", id).maybeSingle(), getLang()]);
  if (!data) notFound();
  const sale = data as unknown as ShopSale;
  const words = sellCopy(lang), returnWords = returnsCopy(lang);
  const { list: returns, missing } = await returnsOf(supabase, { sale_id: id });
  const lines = sale.shop_sale_items.map((i) => ({ id: i.id, name: i.name, size: i.size, color: i.color, left: piecesLeft(returns, i) })).filter((l) => l.left > 0);
  const canReturn = isAdmin && !missing && !sale.cancelled_at && lines.length > 0;
  const pieces = canReturn ? await otherPieces(supabase, sale.shop_sale_items.map((i) => i.product_id)) : [];
  const link = absoluteUrl(`/r/${sale.receipt_key}`);
  return (
    <div className="container-page max-w-xl py-6 sm:py-10">
      <h1 className="text-3xl font-semibold">{fill(words.sale.done, { n: sale.sale_number })}</h1>
      <p role="status" className={`mt-1 font-medium ${sale.cancelled_at ? "text-brand-dark" : "text-ok"}`}>{sale.cancelled_at ? words.sale.cancelled : words.sale.saved}</p>
      <section className="card mt-5 p-5">
        <SaleLines sale={sale} words={words} />
        <p className="mt-3 text-sm text-ink-soft">{showDate(sale.created_at, true)} · {fill(words.sale.soldBy, { name: sale.seller_name })}</p>
      </section>
      <ReturnList list={returns} words={returnWords} admin={isAdmin} />
      {!sale.cancelled_at && (
        <section className="card mt-5 space-y-5 p-5">
          <SendBill saleId={sale.id} receiptKey={sale.receipt_key} number={sale.sale_number} subject={billSubject(sale, lang)} message={billMessage(sale, lang, link)} link={link} automatic={billEmailReady()} words={words.sale} />
          <div className="flex items-center gap-4 border-t border-line pt-5">
            <div className="shrink-0 rounded-lg bg-white"><QrCode text={link} size="8.5rem" /></div>
            <Link href={`/r/${sale.receipt_key}`} className="text-sm font-medium underline underline-offset-4">{words.sale.show}</Link>
          </div>
        </section>
      )}
      <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
        <Link href="/sell" className="btn-brand">{words.sale.next}</Link>
        {canReturn && <ReturnForm key={returns.length} of={{ sale: id }} lines={lines} pieces={pieces} deliveryFee={0} words={returnWords} />}
        {isAdmin && !sale.cancelled_at && returns.length === 0 && <CancelSale id={sale.id} words={words} />}
      </div>
    </div>
  );
}
