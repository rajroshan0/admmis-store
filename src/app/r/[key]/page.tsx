import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Logo from "@/components/Logo";
import ReturnList from "@/components/returns/ReturnList";
import SaleLines from "@/components/sell/SaleLines";
import { showDate } from "@/lib/adminShared";
import { saleByKey } from "@/lib/bill";
import { getLang } from "@/lib/lang";
import { returnsCopy } from "@/lib/returnsCopy";
import { fill, sellCopy } from "@/lib/sellCopy";
import { shop } from "@/lib/shop";

export const metadata: Metadata = { title: "Bill", robots: { index: false, follow: false } };

/** A customer's bill. Anyone with the long secret link can open it, so it names no customer and no seller. */
export default async function ReceiptPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const [sale, lang] = await Promise.all([saleByKey(key), getLang()]);
  if (!sale) notFound();
  const words = sellCopy(lang);
  return (
    <div className="container-page max-w-md py-8 sm:py-12">
      <div className="card p-6">
        <p className="text-2xl"><Logo /></p>
        <p className="mt-1 text-sm text-ink-soft">{shop[lang].address}<br />{shop.phoneShown}<br />PAN {shop.pan}</p>
        <h1 className="mt-5 text-xl font-semibold">{fill(words.receipt.title, { n: sale.sale_number })}</h1>
        <p className="mb-3 text-sm text-ink-soft">{showDate(sale.created_at, true)}</p>
        {sale.cancelled_at && <p className="mb-3 rounded-xl bg-brand-light px-4 py-3 text-sm font-medium text-brand-dark">{words.receipt.cancelled}</p>}
        <SaleLines sale={sale} words={words} />
        <ReturnList list={sale.returns} words={returnsCopy(lang)} />
        <p className="mt-6 text-center font-medium">{words.receipt.thanks}</p>
        <a href={`/r/${key}/pdf?save`} className="btn-primary mt-5 w-full">{words.sale.download}</a>
      </div>
    </div>
  );
}
