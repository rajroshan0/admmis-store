import "server-only";
import { billFileName, billPdf } from "@/lib/bill";
import { site } from "@/lib/site";

const settings = () => ({ url: process.env.BILL_EMAIL_URL?.trim(), secret: process.env.BILL_EMAIL_SECRET?.trim() });

/** True when the shop can send emails by itself. */
export const billEmailReady = () => Boolean(settings().url && settings().secret);

export type BillEmailResult = "sent" | "daily_limit" | "unsure" | "failed";

/** The same Gmail script sends bills and new-order emails. */
export const shopEmailReady = billEmailReady;

interface Mail {
  to: string;
  /** Stops the script from sending the same email twice. */
  request: string;
  subject: string;
  text: string;
}

/** Hands one bill to the Google script in the shop's Gmail (docs/google-bill-email.gs). */
export const sendBillEmail = async (sale: Parameters<typeof billPdf>[0], mail: Mail): Promise<BillEmailResult> =>
  sendShopEmail(mail, { fileName: billFileName(sale), pdf: Buffer.from(await billPdf(sale)).toString("base64") });

/** One email from the shop's Gmail, with or without a PDF. */
export async function sendShopEmail(mail: Mail, attachment?: { fileName: string; pdf: string }): Promise<BillEmailResult> {
  const { url, secret } = settings();
  try {
    const response = await fetch(url!, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...mail, ...attachment, secret, from: site.name }),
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
    console.error("Shop email not sent:", String(result).slice(0, 40), response.status);
    return "failed";
  } catch (error) {
    // The customer's address stays out of the log.
    console.error("Shop email: no answer from Google:", (error as Error)?.name);
    return "unsure";
  }
}
