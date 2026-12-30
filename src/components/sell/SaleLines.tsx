import { variantName } from "@/lib/adminShared";
import type { ShopSale } from "@/lib/sell";
import type { SellCopy } from "@/lib/sellCopy";
import { formatNPR } from "@/shared/format";

/** What was bought and what was paid. */
export default function SaleLines({ sale, words }: { sale: Pick<ShopSale, "shop_sale_items" | "discount" | "total" | "payment_method">; words: SellCopy }) {
  return (
    <>
      <ul className="divide-y divide-line">
        {sale.shop_sale_items.map((i) => (
          <li key={i.id} className="flex justify-between gap-4 py-2.5 text-sm">
            <span className="min-w-0"><span className="block font-medium">{i.name}{i.quantity > 1 && ` × ${i.quantity}`}</span><span className="text-ink-soft">{variantName(i)}</span></span>
            <span className="shrink-0">{formatNPR(i.unit_price * i.quantity)}</span>
          </li>
        ))}
      </ul>
      <dl className="border-t border-line pt-3">
        {sale.discount > 0 && <div className="flex justify-between text-sm"><dt>{words.receipt.discount}</dt><dd>−{formatNPR(sale.discount)}</dd></div>}
        <div className="flex items-baseline justify-between">
          <dt className="font-semibold">{words.receipt.total} <span className="text-sm font-normal text-ink-soft">({words.payments[sale.payment_method]})</span></dt>
          <dd className="text-2xl font-semibold">{formatNPR(sale.total)}</dd>
        </div>
      </dl>
    </>
  );
}
