import "server-only";
import { billFileName, billPdf } from "@/lib/bill";
import type { ShopSale } from "@/lib/sell";
import { site } from "@/lib/site";

const settings = () => ({ url: process.env.BILL_EMAIL_URL?.trim(), secret: process.env.BILL_EMAIL_SECRET?.trim() });

/** True when the shop can send emails by itself. */
export const billEmailReady = () => Boolean(settings().url && settings().secret);

export type BillEmailResult = "sent" | "daily_limit" | "unsure" | "failed";

/** Hands one bill to the Google script in the shop's Gmail (docs/google-bill-email.gs). `request` stops it from sending twice. */
export async function sendBillEmail(sale: ShopSale, mail: { to: string; request: string; subject: string; text: string }): Promise<BillEmailResult> {
  const { url, secret } = settings();
  const pdf = Buffer.from(await billPdf(sale)).toString("base64");
  try {
    const response = await fetch(url!, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...mail, secret, from: site.name, fileName: billFileName(sale), pdf }),
      cache: "no-store",
      signal: AbortSignal.timeout(40_000),
    });
    const answer = await response.text();
    let result: unknown;
    try {
      result = (JSON.parse(answer) as { result?: unknown }).result;
    } catch {
      // Google answers with a web page when the address is wrong or not open to "Anyone".
      result = "no_answer";
    }
    if (result === "sent" || result === "daily_limit") return result;
    console.error("Bill email not sent:", String(result).slice(0, 40), response.status);
    return "failed";
  } catch (error) {
    // The customer's address stays out of the log.
    console.error("Bill email: no answer from Google:", (error as Error)?.name);
    return "unsure";
  }
}
