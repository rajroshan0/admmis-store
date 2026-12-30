import { NextResponse } from "next/server";
import { z } from "zod";
import { billEmailReady, sendBillEmail } from "@/lib/billEmail";
import { getLang } from "@/lib/lang";
import { returnsOf } from "@/lib/returns";
import { isEmail, SALE_COLUMNS, type ShopSale } from "@/lib/sell";
import { billMessage, billSubject } from "@/lib/sellCopy";
import { absoluteUrl } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ sale: z.string().uuid(), to: z.string().trim().max(254).refine(isEmail), request: z.string().uuid() });

/** At most 30 emails an hour for each seller, so a lost phone can't use up the shop's Gmail. */
const LIMIT = 30, HOUR = 3_600_000;
const recent = new Map<string, number[]>();

const answer = (result: string, status: number) => NextResponse.json({ result }, { status, headers: { "Cache-Control": "no-store" } });

/** Emails the PDF bill. Sellers can send their own sales, admins every sale: the database decides which one they can read. */
export async function POST(request: Request) {
  if (!billEmailReady()) return answer("off", 503);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return answer("not_allowed", 401);
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return answer("invalid", 400);

  const { data, error } = await supabase.from("shop_sales").select(SALE_COLUMNS).eq("id", body.data.sale).maybeSingle();
  if (error) return answer("failed", 500);
  if (!data) return answer("not_allowed", 404);
  const sale = data as unknown as ShopSale;
  if (sale.cancelled_at) return answer("cancelled", 409);

  const now = Date.now();
  const sent = (recent.get(user.id) ?? []).filter((at) => now - at < HOUR);
  if (sent.length >= LIMIT) return answer("too_many", 429);
  recent.set(user.id, [...sent, now]);

  const lang = await getLang();
  const { list: returns } = await returnsOf(supabase, { sale_id: sale.id });
  const result = await sendBillEmail({ ...sale, returns }, {
    to: body.data.to,
    request: body.data.request,
    subject: billSubject(sale, lang),
    text: billMessage(sale, lang, absoluteUrl(`/r/${sale.receipt_key}`)).replace(/\*/g, ""),
  });
  return answer(result, result === "sent" ? 200 : result === "daily_limit" ? 429 : 502);
}
