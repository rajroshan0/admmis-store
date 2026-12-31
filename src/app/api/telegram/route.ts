import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { SHOP_TAG } from "@/lib/data";
import { sameSecret, sharedSecret, telegramSecret } from "@/lib/sharedSecret";
import { ShopBot, type BotAnswer } from "@/lib/shopBot";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const chat = z.object({ id: z.number(), type: z.string() });
const from = z.object({ id: z.number(), is_bot: z.boolean() });
const updateSchema = z.object({
  message: z.object({
    chat, from: from.optional(), message_id: z.number(), text: z.string().optional(), caption: z.string().optional(),
    // The same photo in several sizes, the biggest last.
    photo: z.array(z.object({ file_id: z.string().max(300) })).optional(),
    reply_to_message: z.object({ message_id: z.number() }).optional(),
  }).optional(),
  callback_query: z.object({ from, data: z.string().optional(), message: z.object({ chat, message_id: z.number() }).optional() }).optional(),
});

/**
 * Telegram brings every message to the shop's bot here (switched on with startStaffBot in docs/google-bill-email.gs).
 * The answer goes back in the same request, so the token is needed only for customer photos.
 */
export async function POST(request: Request) {
  const secret = sharedSecret();
  if (!secret) return NextResponse.json({ error: "off" }, { status: 503 });
  if (!sameSecret(request.headers.get("x-telegram-bot-api-secret-token") ?? "", telegramSecret(secret))) return NextResponse.json({ error: "wrong_secret" }, { status: 401 });
  // Anything unknown is accepted and ignored, or Telegram would send it again and again.
  const nothing = NextResponse.json({});
  const update = updateSchema.safeParse(await request.json().catch(() => null));
  if (!update.success) return nothing;
  const { message, callback_query: press } = update.data;
  const place = message?.chat ?? press?.message?.chat, who = message?.from ?? press?.from;
  // Prices and sales belong in a private chat, not in a group.
  if (!place || place.type !== "private" || !who || who.is_bot) return nothing;

  let answer: BotAnswer;
  try {
    const bot = new ShopBot(createAdminClient(), who.id);
    if (press?.message) answer = await bot.press(press.data ?? "", `${place.id}:${press.message.message_id}`);
    else {
      const said = message!.text ?? message!.caption ?? "";
      answer = (await bot.reply(message!.reply_to_message?.message_id ?? null, `${place.id}:${message!.message_id}`, said.trim(), message!.photo?.at(-1)?.file_id ?? null))
        ?? (await bot.message(said));
    }
  } catch (error) {
    console.error("Telegram bot failed:", (error as Error)?.message);
    // Nobody knows yet if a sale or an answer to a customer was saved. Telegram asks again, and it is never saved twice.
    if (press || message?.reply_to_message) return NextResponse.json({ error: "failed" }, { status: 500 });
    answer = { text: "That did not work. Please try again." };
  }
  if (answer.sold) revalidateTag(SHOP_TAG);
  return NextResponse.json({
    ...(press?.message ? { method: "editMessageText", message_id: press.message.message_id } : { method: "sendMessage" }),
    chat_id: place.id,
    text: answer.text,
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: answer.buttons ?? [] },
  });
}
