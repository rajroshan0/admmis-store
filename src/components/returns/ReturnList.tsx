import UndoReturn from "@/components/returns/UndoReturn";
import { showDate, variantName } from "@/lib/adminShared";
import type { GoodsReturn } from "@/lib/returns";
import type { ReturnsCopy } from "@/lib/returnsCopy";
import { formatNPR } from "@/shared/format";

/** What came back, what was given instead, and the money. Customers see it too; only admins get the undo button. */
export default function ReturnList({ list, words, admin = false }: { list: GoodsReturn[]; words: ReturnsCopy; admin?: boolean }) {
  if (list.length === 0) return null;
  return (
    <section className="card mt-5 p-5">
      <h2 className="text-lg font-semibold">{words.history}</h2>
      <ul className="divide-y divide-line">
        {list.map((r) => (
          <li key={r.id} className="py-3 text-sm last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <p className="text-ink-soft">{showDate(r.created_at, true)}</p>
              {admin && <UndoReturn id={r.id} words={words} />}
            </div>
            {(["back", "out"] as const).map((way) => {
              const items = r.goods_return_items.filter((i) => i.direction === way);
              return items.length > 0 && (
                <div key={way} className="mt-1.5">
                  <p className="font-medium">{way === "back" ? words.returned : words.given}</p>
                  {items.map((i) => (
                    <p key={i.id} className="flex justify-between gap-4">
                      <span className="min-w-0">{i.name} ({variantName(i)}) × {i.quantity}</span>
                      <span className="shrink-0">{formatNPR(i.amount)}</span>
                    </p>
                  ))}
                </div>
              );
            })}
            {r.delivery > 0 && <p className="mt-1.5 flex justify-between gap-4"><span>{words.deliveryBack}</span><span>{formatNPR(r.delivery)}</span></p>}
            <p className="mt-1.5 flex justify-between gap-4 font-semibold">
              <span>{r.money === 0 ? words.even : r.money > 0 ? words.moneyBack : words.paidMore}{r.money_method && ` (${words.payments[r.money_method]})`}</span>
              {r.money !== 0 && <span>{formatNPR(Math.abs(r.money))}</span>}
            </p>
            {admin && !r.restocked && <p className="mt-1 text-ink-soft">{words.noRestock}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
