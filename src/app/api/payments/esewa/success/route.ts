import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkTransactionStatus, orderIdOf, parseAmount, verifyCallback } from "@/lib/esewa";
import { markPaid } from "@/lib/payments";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

function redirectTo(path: string) {
  return NextResponse.redirect(new URL(path, site.url), 303);
}

/**
 * eSewa redirects the customer here after a payment attempt: ?data=<base64 JSON>.
 * We never trust the redirect itself. We verify the signature, match the amount
 * to the order, and (when reachable) confirm with eSewa's status API before
 * marking the order as paid.
 */
export async function GET(request: NextRequest) {
  const verified = verifyCallback(request.nextUrl.searchParams.get("data"));
  if (!verified.ok) {
    console.warn("eSewa callback rejected: bad or missing signature");
    return redirectTo("/cart?payment=invalid");
  }
  const { data } = verified;

  const transactionUuid = String(data.transaction_uuid ?? "");
  const admin = createAdminClient();
  // Any attempt counts, not only the latest: the customer may have paid in an older tab.
  const { data: order } = await admin
    .from("orders")
    .select("id, payment_status, total")
    .eq("id", orderIdOf(transactionUuid) ?? "00000000-0000-0000-0000-000000000000")
    .maybeSingle();

  if (!order) {
    console.warn("eSewa callback for unknown transaction", transactionUuid);
    return redirectTo("/cart?payment=invalid");
  }

  const orderPath = `/orders/${order.id}`;

  if (order.payment_status === "paid") {
    // A page refresh, or a second payment for the same order. The second kind is noted, so it can be refunded.
    if (data.status === "COMPLETE") await markPaid(admin, order.id, transactionUuid, data.transaction_code ?? null);
    return redirectTo(`${orderPath}?paid=1`);
  }

  if (data.status !== "COMPLETE") {
    await admin
      .from("orders")
      .update({ payment_status: "failed" })
      .eq("id", order.id)
      .eq("payment_status", "unpaid");
    return redirectTo(`${orderPath}?payment=failed`);
  }

  if (parseAmount(data.total_amount) !== order.total) {
    console.error("eSewa amount mismatch", { order: order.id, got: data.total_amount, want: order.total });
    return redirectTo(`${orderPath}?payment=pending`);
  }

  // Second opinion straight from eSewa. If it is unreachable we rely on the verified signature.
  const remote = await checkTransactionStatus({ transactionUuid, total: order.total });
  if (remote && remote.status !== "COMPLETE") {
    console.error("eSewa status check disagrees", { order: order.id, status: remote.status });
    return redirectTo(`${orderPath}?payment=pending`);
  }

  const error = await markPaid(admin, order.id, transactionUuid, remote?.refId ?? data.transaction_code ?? null);
  if (error) {
    console.error("Could not record eSewa payment", error.message);
    return redirectTo(`${orderPath}?payment=pending`);
  }
  return redirectTo(`${orderPath}?paid=1`);
}
