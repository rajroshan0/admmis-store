import { fetchAll } from "@/lib/admin";
import { nepalDay, nepalDayStart } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";
import type { Order } from "@/shared/types";

/** One table cell. Text that Excel would run as a formula gets a ' in front; customers type names and addresses. */
function cell(value: unknown) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

/** Every order in the period as a file for Excel or an accountant. */
export async function GET(request: Request) {
  const { supabase } = await requireAdmin();
  const asked = Number(new URL(request.url).searchParams.get("days"));
  const days = Number.isInteger(asked) && asked > 0 && asked <= 3660 ? asked : 30;
  const orders = await fetchAll<Order>((a, b) => supabase.from("orders").select("*, order_items(name, size, color, quantity, unit_price)")
    .gte("created_at", nepalDayStart(days - 1).toISOString()).order("created_at").order("id").range(a, b));
  const rows = [
    ["Order", "Date", "Customer", "Phone", "City", "Items", "Subtotal", "Discount", "Delivery", "Total", "Payment", "Payment status", "Order status"],
    ...orders.map((o) => [
      o.order_number, nepalDay(o.created_at), o.shipping_name, o.shipping_phone, o.shipping_city,
      (o.order_items ?? []).map((i) => `${i.name}${[i.size, i.color].some(Boolean) ? ` (${[i.size, i.color].filter(Boolean).join(", ")})` : ""} x ${i.quantity}`).join("; "),
      o.subtotal, o.discount, o.shipping_fee, o.total, o.payment_method, o.payment_status, o.status,
    ]),
  ];
  // The first character tells Excel the file holds Nepali letters.
  return new Response("\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="admmis-orders-${nepalDay()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
