import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkTransactionStatus, esewaReady, isLocalSite } from "@/lib/esewa";
import { alertNewOrder } from "@/lib/orderAlert";
import { createAdminClient } from "@/lib/supabase/admin";

/** How long an unpaid eSewa order keeps its stock after the last payment attempt. The customer is told "1 hour". */
const HOLD_MS = 60 * 60_000;
/** Leaves a customer who is paying right now alone. */
const SETTLE_AFTER_MS = 5 * 60_000;
const SWEEP_EVERY_MS = 2 * 60_000;

type Attempt = { transaction_uuid: string; created_at: string; paid_ref: string | null };

/** Records a payment eSewa has confirmed. Safe to call twice. */
export async function markPaid(admin: SupabaseClient, orderId: string, transactionUuid: string, ref: string | null) {
  // Kept per attempt, so a second payment for the same order shows up in the admin area.
  await admin.from("payment_attempts").update({ paid_ref: ref ?? "paid" }).eq("transaction_uuid", transactionUuid).is("paid_ref", null);
  const { data: changed, error } = await admin
    .from("orders")
    .update({ payment_status: "paid", esewa_ref_id: ref, paid_at: new Date().toISOString() })
    .eq("id", orderId)
    .in("payment_status", ["unpaid", "failed"])
    .select("id");
  if (error) return error;
  if (changed.length > 0) alertNewOrder(orderId);
  // A paid order that is still waiting moves forward. A cancelled one stays cancelled
  // (and shows as "paid" in admin so you remember to refund it).
  const { error: moveError } = await admin
    .from("orders")
    .update({ status: "confirmed" })
    .eq("id", orderId)
    .eq("status", "pending")
    .eq("payment_status", "paid");
  return moveError;
}

/**
 * Asks eSewa about every unconfirmed attempt of one unpaid order and records a payment it finds.
 * "unpaid" means eSewa clearly said no to all of them; "unknown" means it is unfinished or did not answer.
 */
export async function settleOrder(
  admin: SupabaseClient,
  order: { id: string; total: number; esewa_transaction_uuid: string | null },
): Promise<{ result: "paid" | "unpaid" | "unknown"; lastAttempt: number }> {
  const { data, error } = await admin
    .from("payment_attempts")
    .select("transaction_uuid, created_at, paid_ref")
    .eq("order_id", order.id);
  const attempts = (data ?? []) as Attempt[];
  const uuids = attempts.filter((a) => !a.paid_ref).map((a) => a.transaction_uuid);
  // An order from before attempts were remembered: only its latest one is known.
  const incomplete = !!error || (!!order.esewa_transaction_uuid && !attempts.some((a) => a.transaction_uuid === order.esewa_transaction_uuid));
  if (incomplete && order.esewa_transaction_uuid) uuids.push(order.esewa_transaction_uuid);

  const lastAttempt = Math.max(0, ...attempts.map((a) => Date.parse(a.created_at)));
  const answers = await Promise.all(
    uuids.map(async (uuid) => ({ uuid, status: await checkTransactionStatus({ transactionUuid: uuid, total: order.total }) })),
  );
  let paid = false;
  for (const { uuid, status } of answers) {
    if (status?.status !== "COMPLETE") continue;
    const failed = await markPaid(admin, order.id, uuid, status.refId ?? null);
    if (failed) console.error("Could not record eSewa payment", failed.message);
    else paid = true;
  }
  if (paid) return { result: "paid", lastAttempt };
  const allNo = !incomplete && answers.every((a) => a.status && ["NOT_FOUND", "CANCELED"].includes(a.status.status));
  return { result: allNo ? "unpaid" : "unknown", lastAttempt };
}

/** Same, for one order page. Never throws: the page must open even when eSewa is down. */
export async function settleQuietly(order: { id: string; total: number; esewa_transaction_uuid: string | null }): Promise<boolean> {
  if (!order.esewa_transaction_uuid || !esewaReady()) return false;
  try {
    return (await settleOrder(createAdminClient(), order)).result === "paid";
  } catch (e) {
    console.error("Could not check an eSewa payment", e);
    return false;
  }
}

let lastSweep = 0;

/**
 * Finds missed eSewa payments, and cancels eSewa orders left unpaid for an hour so their stock
 * goes back on sale. Runs after pages are sent, at most every two minutes, so visitors never wait for it.
 * Never runs from a developer's computer, which shares the live database but not the live eSewa account.
 */
export async function releaseUnpaidOrders(): Promise<void> {
  if (isLocalSite() || !esewaReady() || Date.now() - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = Date.now();
  try {
    const admin = createAdminClient();
    // Without the table from migration 008 older attempts are unknown, so nothing is cancelled.
    const { error: noTable } = await admin.from("payment_attempts").select("transaction_uuid").limit(1);
    if (noTable) return;

    const { data } = await admin
      .from("orders")
      .select("id, total, created_at, esewa_transaction_uuid")
      .eq("payment_method", "esewa")
      .eq("status", "pending")
      .in("payment_status", ["unpaid", "failed"])
      .lt("created_at", new Date(Date.now() - SETTLE_AFTER_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(40);

    for (const order of data ?? []) {
      const { result, lastAttempt } = await settleOrder(admin, order);
      const since = Math.max(lastAttempt, Date.parse(order.created_at));
      if (result !== "unpaid" || Date.now() - since < HOLD_MS) continue;
      // The database puts the stock and any promo code back when an order becomes cancelled.
      const { error } = await admin
        .from("orders")
        .update({ status: "cancelled" })
        .eq("id", order.id)
        .eq("status", "pending")
        .in("payment_status", ["unpaid", "failed"]);
      if (error) console.error("Could not release an unpaid order", error.message);
    }
  } catch (e) {
    console.error("Unpaid order check failed", e);
  }
}
