import Link from "next/link";
import { formatDate, isOpen, orderStage, StatusBadge, Timeline } from "@/components/OrderBits";
import ProductImage from "@/components/ProductImage";
import { formatNPR } from "@/shared/format";
import { translate, type DictKey } from "@/shared/i18n";
import type { Lang, Order } from "@/shared/types";

export const ORDER_CARD_COLUMNS =
  "id, order_number, status, payment_method, payment_status, total, created_at, order_items(id, name, image, quantity)";

/** One order in a list. Orders that are still under way also show their steps. */
export default function OrderCard({ order, lang }: { order: Order; lang: Lang }) {
  const items = order.order_items ?? [];
  return (
    <Link href={`/orders/${order.id}`} className="card block p-5 transition hover:shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{translate(lang, "orders.order", { n: order.order_number })}</p>
          <p className="text-sm text-ink-soft">{translate(lang, "orders.placed", { date: formatDate(order.created_at, lang) })}</p>
        </div>
        {/* Orders under way show their one status in the steps below. */}
        {!isOpen(order) && <StatusBadge status={orderStage(order)} lang={lang} />}
      </div>
      {isOpen(order) && <div className="mt-5"><Timeline order={order} lang={lang} /></div>}
      <div className="mt-4 flex items-center gap-3">
        <div className="flex shrink-0 gap-1.5">
          {items.slice(0, 3).map((i) => (
            <span key={i.id} className="relative h-14 w-12 overflow-hidden rounded-lg bg-sand"><ProductImage src={i.image} alt="" initial={i.name} sizes="48px" /></span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-1 text-sm text-ink-soft">{items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}</p>
          <p><b className="font-semibold">{formatNPR(order.total)}</b> <span className="text-sm text-ink-soft">({translate(lang, `pay.${order.payment_status}` as DictKey)})</span></p>
        </div>
        <span className="hidden shrink-0 text-sm font-semibold text-brand-dark sm:block">{translate(lang, "orders.view")}</span>
      </div>
    </Link>
  );
}
