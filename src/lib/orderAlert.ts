import "server-only";
import { after } from "next/server";
import { shopEmailReady, sendShopEmail } from "@/lib/billEmail";
import { variantName } from "@/lib/adminShared";
import { absoluteUrl, site } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatNPR } from "@/shared/format";
import type { Order } from "@/shared/types";

/** Where new-order emails go. */
const alertAddress = () => process.env.ORDER_EMAIL_TO?.trim() || site.supportEmail;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Emails the shop about a new order, after the customer has their answer. Cash orders when they are placed,
 * eSewa orders when they are paid. A failed email never disturbs the order: it waits in the admin area as always.
 */
export function alertNewOrder(orderId: string) {
  if (!shopEmailReady()) return;
  after(async () => {
    try {
      const { data } = await createAdminClient().from("orders").select("*, order_items(name, size, color, quantity, unit_price)").eq("id", orderId).maybeSingle();
      if (!data) return;
      const o = data as unknown as Order;
      const mail = {
        to: alertAddress(),
        request: `order-${o.id}`,
        subject: oneLine(`New order ${o.order_number}: ${formatNPR(o.total)}, ${o.shipping_city}`),
        text: [
          `New order ${o.order_number}`,
          `${formatNPR(o.total)}, ${o.payment_method === "cod" ? "cash on delivery" : "paid with eSewa"}`,
          "",
          ...(o.order_items ?? []).map((i) => `${i.quantity} × ${i.name} (${variantName(i)}): ${formatNPR(i.unit_price * i.quantity)}`),
          ...(o.discount > 0 ? [`Discount: ${formatNPR(o.discount)}`] : []),
          `Delivery: ${o.shipping_fee === 0 ? "free" : formatNPR(o.shipping_fee)}`,
          "",
          oneLine(o.shipping_name),
          oneLine(o.shipping_phone),
          oneLine([o.shipping_address, o.shipping_city, o.shipping_district].filter(Boolean).join(", ")),
          ...(o.notes ? [`Note: ${oneLine(o.notes)}`] : []),
          "",
          `Open the order: ${absoluteUrl(`/admin/orders/${o.id}`)}`,
        ].join("\n"),
      };
      // The script sends the same request only once, so asking again after a lost answer is safe.
      if ((await sendShopEmail(mail)) === "unsure") await sendShopEmail(mail);
    } catch (error) {
      console.error("New-order email failed:", (error as Error)?.message);
    }
  });
}
