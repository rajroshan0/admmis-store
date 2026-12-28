import { BoxIcon, CheckIcon, CloseIcon, DoneIcon, HomeIcon, ReceiptIcon, ReturnIcon, TruckIcon } from "@/components/Icons";
import { translate, type DictKey } from "@/shared/i18n";
import type { Lang, Order, OrderStatus, PaymentStatus } from "@/shared/types";

/** What a customer sees. "completed" and "returned" follow from a delivered order's payment, so nobody has to set them. */
export type OrderStage = OrderStatus | "completed" | "returned";

export function orderStage(o: Pick<Order, "status" | "payment_status">): OrderStage {
  if (o.status !== "delivered") return o.status;
  return o.payment_status === "paid" ? "completed" : o.payment_status === "refunded" ? "returned" : "delivered";
}

/** Still on its way, or waiting to be paid. */
export const isOpen = (o: Pick<Order, "status" | "payment_status">) => !["completed", "returned", "cancelled"].includes(orderStage(o));

const STATUS_STYLE: Record<OrderStage, string> = {
  pending: "bg-sand text-ink-soft",
  confirmed: "bg-blue-50 text-blue-800",
  processing: "bg-amber-50 text-amber-800",
  shipped: "bg-indigo-50 text-indigo-800",
  delivered: "bg-green-50 text-ok",
  completed: "bg-green-50 text-ok",
  returned: "bg-sand text-ink-soft",
  cancelled: "bg-brand-light text-brand-dark",
};

const PAY_STYLE: Record<PaymentStatus, string> = {
  unpaid: "bg-sand text-ink-soft",
  paid: "bg-green-50 text-ok",
  failed: "bg-brand-light text-brand-dark",
  refunded: "bg-sand text-ink-soft",
};

export function StatusBadge({ status, lang }: { status: OrderStage; lang: Lang }) {
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[status]}`}>
      {translate(lang, `status.${status}` as DictKey)}
    </span>
  );
}

export function PaymentBadge({ status, lang }: { status: PaymentStatus; lang: Lang }) {
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${PAY_STYLE[status]}`}>
      {translate(lang, `pay.${status}` as DictKey)}
    </span>
  );
}

const STEPS = [
  { stage: "pending", Icon: ReceiptIcon },
  { stage: "confirmed", Icon: CheckIcon },
  { stage: "processing", Icon: BoxIcon },
  { stage: "shipped", Icon: TruckIcon },
  { stage: "delivered", Icon: HomeIcon },
  { stage: "completed", Icon: DoneIcon },
] as const;

/** The steps of an order with icons, and one sentence about where it is now. */
export function Timeline({ order, lang }: { order: Pick<Order, "status" | "payment_status" | "payment_method">; lang: Lang }) {
  const stage = orderStage(order);
  const ended = stage === "cancelled" || stage === "returned";
  const unpaid = stage === "pending" && order.payment_method === "esewa" && order.payment_status !== "paid";
  const current = STEPS.findIndex((s) => s.stage === stage);
  const name = (key: OrderStage) => translate(lang, `status.${key}` as DictKey);
  const sentence = translate(lang, `step.${unpaid ? "unpaid" : stage}` as DictKey);

  if (ended) {
    const Icon = stage === "returned" ? ReturnIcon : CloseIcon;
    return (
      <p className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium ${STATUS_STYLE[stage]}`}>
        <Icon className="shrink-0" /> {sentence}
      </p>
    );
  }
  return (
    <div>
      <ol className="flex items-start" aria-label={translate(lang, "orders.track")}>
        {STEPS.map(({ stage: step, Icon }, i) => {
          const now = i === current;
          return (
            <li key={step} aria-current={now ? "step" : undefined} className="relative flex flex-1 flex-col items-center text-center">
              {i > 0 && <span aria-hidden="true" className={`absolute left-[-50%] top-[1.2rem] h-0.5 w-full ${i <= current ? "bg-ok" : "bg-line"}`} />}
              <span
                className={`relative z-[1] flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                  i <= current ? "border-ok bg-ok text-white" : "border-line bg-white text-ink-mute"
                } ${now ? "ring-4 ring-ok/20" : ""}`}
              >
                <Icon width={20} height={20} />
              </span>
              {/* Six names don't fit side by side on a phone; there the line below names the step. */}
              <span className={`sr-only mt-2 px-0.5 text-xs leading-tight sm:not-sr-only sm:mt-2 ${now ? "font-semibold" : "text-ink-soft"}`}>{name(step)}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-sm">
        <b className="sm:hidden">{name(stage)}: </b>
        {sentence}
      </p>
    </div>
  );
}

export function formatDate(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleDateString(lang === "ne" ? "ne-NP" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kathmandu",
  });
}
