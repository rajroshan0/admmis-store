import { nepalDay, nepalDayStart, variantName } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";
import { allSales, readPlace } from "@/lib/salesReport";

/** One table cell. Text that Excel would run as a formula gets a ' in front; customers type names and addresses. */
function cell(value: unknown) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

/** Every website order and shop sale in the period as a file for Excel or an accountant. */
export async function GET(request: Request) {
  const { supabase } = await requireAdmin();
  const asked = new URL(request.url).searchParams;
  const n = Number(asked.get("days"));
  const days = Number.isInteger(n) && n > 0 && n <= 3660 ? n : 30;
  const place = readPlace(asked.get("from"));
  const sales = await allSales(supabase, nepalDayStart(days - 1), place);
  const rows = [
    ["Where", "Number", "Date", "Customer", "Phone", "City", "Sold by", "Items", "Subtotal", "Discount", "Delivery", "Total", "Payment", "Payment status", "Status", "Given back", "Counts in the report"],
    ...sales.map((s) => {
      const items = s.items.map((i) => `${i.name}${i.size || i.color ? ` (${variantName(i).replace(" · ", ", ")})` : ""} x ${i.quantity}`).join("; ");
      const o = s.order, sale = s.sale;
      return [
        ...(o ? ["Online", o.order_number, nepalDay(o.created_at), o.shipping_name, o.shipping_phone, o.shipping_city, ""]
          : ["Shop", sale!.sale_number, nepalDay(s.created_at), "", "", "", sale!.seller_name]),
        items, s.subtotal, s.discount, o?.shipping_fee ?? 0, s.paid,
        ...(o ? [o.payment_method, o.payment_status, o.status] : [sale!.payment_method, "paid", s.cancelled ? "cancelled" : "sold"]),
        s.back, s.amount,
      ];
    }),
  ];
  // The first character tells Excel the file holds Nepali letters.
  return new Response("\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="admmis-${place ?? "all"}-sales-${nepalDay()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
