import "server-only";
import crypto from "node:crypto";
import { settleOrder } from "@/lib/payments";
import { site } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

/**
 * eSewa ePay v2 integration.
 * Docs: https://developer.esewa.com.np/pages/Epay-V2
 *
 * Flow:  1) we sign the payment fields with HMAC-SHA256 and POST the browser to eSewa
 *        2) eSewa redirects back to our success URL with ?data=<base64 JSON>
 *        3) we verify that JSON's signature (+ ask eSewa's status API) before marking the order paid
 */

/** eSewa's public test key, printed in their documentation. Anyone can sign a "paid" message with it. */
const TEST_SECRET = "8gBm/:&EnhH.1/q";
const TEST_CODE = "EPAYTEST";

/** True on a developer's computer, where eSewa's test account is fine. */
export function isLocalSite(): boolean {
  if (process.env.RENDER) return false;
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(site.url).hostname);
  } catch {
    return false;
  }
}

function isLiveEsewaUrl(value: string): boolean {
  try {
    const { protocol, hostname } = new URL(value);
    // The test servers are rc.esewa.com.np and rc-epay.esewa.com.np.
    return protocol === "https:" && ["esewa.com.np", "epay.esewa.com.np"].includes(hostname);
  } catch {
    return false;
  }
}

let warned = false;

/**
 * Whether eSewa can be offered. The public website refuses the test account, because a payment
 * made with it is not real money. The customer then simply does not see eSewa.
 */
export function esewaReady(): boolean {
  const secret = process.env.ESEWA_SECRET_KEY;
  const ok =
    !!secret &&
    (isLocalSite() ||
      (secret !== TEST_SECRET &&
        !!process.env.ESEWA_PRODUCT_CODE &&
        process.env.ESEWA_PRODUCT_CODE !== TEST_CODE &&
        isLiveEsewaUrl(process.env.ESEWA_FORM_URL ?? "") &&
        isLiveEsewaUrl(process.env.ESEWA_STATUS_URL ?? "")));
  if (!ok && !warned) {
    warned = true;
    console.warn("eSewa is switched off: its live settings (ESEWA_…) are missing or still the test ones.");
  }
  return ok;
}

function config() {
  const secret = process.env.ESEWA_SECRET_KEY;
  if (!secret || !esewaReady()) throw new Error("eSewa is not set up (see .env.example).");
  return {
    secret,
    productCode: process.env.ESEWA_PRODUCT_CODE || TEST_CODE,
    formUrl:
      process.env.ESEWA_FORM_URL || "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
    statusUrl:
      process.env.ESEWA_STATUS_URL || "https://rc.esewa.com.np/api/epay/transaction/status/",
  };
}

function sign(message: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(message).digest("base64");
}

export interface EsewaFormPayload {
  formUrl: string;
  fields: Record<string, string>;
}

export interface EsewaCallbackData {
  transaction_code?: string;
  status?: string;
  total_amount?: string | number;
  transaction_uuid?: string;
  product_code?: string;
  signed_field_names?: string;
  signature?: string;
  [key: string]: unknown;
}

/** Build the signed form fields the browser must POST to eSewa. */
export function buildPaymentForm(params: {
  orderId: string;
  transactionUuid: string;
  total: number;
}): EsewaFormPayload {
  const cfg = config();
  const total = String(params.total);
  const signedFieldNames = "total_amount,transaction_uuid,product_code";
  const message = `total_amount=${total},transaction_uuid=${params.transactionUuid},product_code=${cfg.productCode}`;

  return {
    formUrl: cfg.formUrl,
    fields: {
      // eSewa refuses the payment unless its parts add up to the total. The total already has
      // the promo code taken off and the delivery fee added, so it goes in as one amount.
      amount: total,
      tax_amount: "0",
      total_amount: total,
      transaction_uuid: params.transactionUuid,
      product_code: cfg.productCode,
      product_service_charge: "0",
      product_delivery_charge: "0",
      success_url: `${site.url}/api/payments/esewa/success`,
      failure_url: `${site.url}/api/payments/esewa/failure/${params.orderId}`,
      signed_field_names: signedFieldNames,
      signature: sign(message, cfg.secret),
    },
  };
}

/** The order a payment belongs to: every transaction id starts with its order's id. */
export function orderIdOf(transactionUuid: string): string | null {
  const id = transactionUuid.slice(0, 36);
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : null;
}

/** Decode eSewa's ?data= payload and verify its signature. */
export function verifyCallback(
  dataParam: string | null,
): { ok: true; data: EsewaCallbackData } | { ok: false } {
  if (!dataParam) return { ok: false };
  try {
    // "+" can arrive as a space when the query string was not strictly encoded.
    const b64 = dataParam.replace(/ /g, "+");
    const data = JSON.parse(Buffer.from(b64, "base64").toString("utf8")) as EsewaCallbackData;
    if (!data.signature || !data.signed_field_names) return { ok: false };

    const cfg = config();
    const message = data.signed_field_names
      .split(",")
      .map((name) => `${name}=${data[name] ?? ""}`)
      .join(",");
    const expected = Buffer.from(sign(message, cfg.secret));
    const received = Buffer.from(String(data.signature));
    if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
      return { ok: false };
    }
    if (data.product_code !== cfg.productCode) return { ok: false };
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

export function parseAmount(value: string | number | undefined): number {
  return Number(String(value ?? "").replace(/,/g, ""));
}

/** Ask eSewa directly whether a transaction completed. Returns null if eSewa could not be reached. */
export async function checkTransactionStatus(params: {
  transactionUuid: string;
  total: number;
}): Promise<{ status: string; refId?: string } | null> {
  const cfg = config();
  const url = new URL(cfg.statusUrl);
  url.searchParams.set("product_code", cfg.productCode);
  url.searchParams.set("total_amount", String(params.total));
  url.searchParams.set("transaction_uuid", params.transactionUuid);
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const json = (await res.json()) as { status?: unknown; ref_id?: string | null };
    // Only a clear answer counts; an error page or "service unavailable" is no answer.
    return typeof json.status === "string" ? { status: json.status, refId: json.ref_id ?? undefined } : null;
  } catch {
    return null;
  }
}

/**
 * Create a fresh eSewa attempt for an order the signed-in user owns.
 * A new transaction_uuid is issued every time so a failed attempt can be retried.
 */
export async function prepareEsewaPayment(
  userClient: Awaited<ReturnType<typeof createClient>>,
  orderId: string,
): Promise<{ ok: true; payload: EsewaFormPayload } | { ok: false; error: string }> {
  // RLS guarantees the user can only read their own orders.
  const { data: order } = await userClient
    .from("orders")
    .select("id, status, payment_method, payment_status, total, esewa_transaction_uuid")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) return { ok: false, error: "not_found" };
  if (!esewaReady()) return { ok: false, error: "method_disabled" };
  if (order.payment_method !== "esewa") return { ok: false, error: "wrong_method" };
  if (order.status === "cancelled") return { ok: false, error: "cancelled" };
  if (order.payment_status === "paid" || order.payment_status === "refunded") {
    return { ok: false, error: "already_paid" };
  }

  const admin = createAdminClient();
  // They may have paid already, in another tab or without coming back to the shop.
  if (order.esewa_transaction_uuid && (await settleOrder(admin, order)).result === "paid") {
    return { ok: false, error: "already_paid" };
  }

  const transactionUuid = `${order.id}-${Date.now().toString(36)}`;
  const { error: attemptError } = await admin
    .from("payment_attempts")
    .insert({ transaction_uuid: transactionUuid, order_id: order.id });
  // Payment still works without migration 008; only the older attempts are then not remembered.
  if (attemptError) console.error("Could not remember the payment attempt", attemptError.message);
  const { error } = await admin
    .from("orders")
    .update({ esewa_transaction_uuid: transactionUuid })
    .eq("id", order.id);
  if (error) return { ok: false, error: "db" };

  return {
    ok: true,
    payload: buildPaymentForm({
      orderId: order.id,
      transactionUuid,
      total: order.total,
    }),
  };
}
