import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { variantName } from "@/lib/adminShared";
import { readCode } from "@/lib/itemCode";
import { salesMissing, type ShopItem, type ShopPayment } from "@/lib/sell";
import { sellCopy } from "@/lib/sellCopy";
import { chatMissing, customerName, steadyId, storeChatPhoto, tellCustomer } from "@/lib/shopChatServer";
import { absoluteUrl, site } from "@/lib/site";
import { telegramPhoto, telegramReady } from "@/lib/telegram";
import { formatNPR } from "@/shared/format";

interface Line { code: string; quantity: number }
interface Order { lines: Line[]; discount: number; percent: boolean }
type Button = { text: string; callback_data: string } | { text: string; url: string };
export interface BotAnswer { text: string; buttons?: Button[][]; sold?: boolean }

const PAY: Record<string, ShopPayment> = { c: "cash", e: "esewa", k: "card", o: "other" };
const MAX_LINES = 5;

const HELP = [
  "Send the code from the price tag, for example A1011. You get the price and the stock.",
  "",
  "To sell, add the pieces and the discount:",
  "A1011 x2",
  "A1011 -100   (Rs. 100 off)",
  "A1011 A1020 -5%   (two items, 5% off)",
].join("\n");

/** "A1011 x2 A1020 -5%". Null when something in it is not understood. */
export function readOrder(message: string): Order | null {
  // "A1011-100" and "A1011 - 100" mean the same as "A1011 -100". A scanned link stays as it is.
  const words = message.trim().replace(/^a\s+(?=\d)/i, "A").replace(/^(a?\d.*)$/is, (all) => all.replace(/\s*-\s*/g, " -")).split(/[\s,+]+/).filter(Boolean);
  const order: Order = { lines: [], discount: 0, percent: false };
  let last: Line | null = null;
  for (const word of words) {
    const off = /^-(\d{1,7})(%?)$/.exec(word), many = /^(?:x(\d{1,3})|(\d{1,3})x?)$/i.exec(word), code = readCode(word);
    if (off) {
      if (order.discount) return null;
      order.discount = Number(off[1]);
      order.percent = off[2] === "%";
    } else if (many && last) {
      const n = Number(many[1] ?? many[2]);
      if (n < 1) return null;
      last.quantity += n - 1;
      last = null;
    } else if (code) {
      last = order.lines.find((l) => l.code === code) ?? null;
      if (last) last.quantity += 1;
      else order.lines.push(last = { code, quantity: 1 });
    } else return null;
  }
  return order.lines.length > 0 && !(order.percent && order.discount > 100) ? order : null;
}

const pack = (lines: Line[]) => lines.map((l) => `${l.code}x${l.quantity}`).join(",");
const unpack = (text: string): Line[] => text.split(",").map((x) => ({ code: x.split("x")[0], quantity: Number(x.split("x")[1]) }));
const nameOf = (i: ShopItem) => `${i.name}${i.size || i.color ? ` (${variantName(i)})` : ""}`;

function explain(error: { code?: string; message: string }): BotAnswer {
  const why = error.message;
  if (salesMissing(error)) return { text: "The bot is not ready yet. An admin has to run 014_telegram_staff.sql in Supabase first." };
  if (why.includes("not_connected")) return { text: `This is the staff bot of ${site.name}. Work here? Open ${absoluteUrl("/sell")}, press "Get my code" and send me that code.` };
  if (why.includes("not_allowed")) return { text: "You may not sell in the shop any more. Ask an admin." };
  if (why.includes("wrong_code")) return { text: 'That code is wrong or too old. Get a new one on the Sell page, under "Use Telegram".' };
  if (why.includes("discount_limit")) return { text: "That discount is more than you can give. An admin has to make this sale." };
  console.error("Telegram bot failed:", why);
  return { text: "That did not work, and nothing was sold. Please try again." };
}

/** One bot message. `telegram` is the sender's own number at Telegram, which they can't change. */
export class ShopBot {
  constructor(private db: SupabaseClient, private telegram: number) {}

  async message(text: string): Promise<BotAnswer> {
    const words = text.trim();
    const code = /^(?:\/start\s+)?(T[0-9A-F]{12})$/i.exec(words)?.[1];
    if (code) {
      const { data, error } = await this.db.rpc("telegram_link", { p_code: code.toUpperCase(), p_telegram: this.telegram });
      return error ? explain(error) : { text: `Connected. Hello ${data}!\n\n${HELP}\n\nTo disconnect this Telegram, send /stop.` };
    }
    if (/^\/stop\b/i.test(words)) {
      const { error } = await this.db.rpc("telegram_unlink", { p_telegram: this.telegram });
      return error ? explain(error) : { text: "Disconnected. This Telegram can no longer see prices or sell." };
    }
    const order = readOrder(words.slice(0, 300));
    if (!order) {
      // Only people who work here learn how it is used.
      const { error } = await this.db.rpc("telegram_items", { p_telegram: this.telegram, p_codes: [] });
      return error ? explain(error) : { text: HELP };
    }
    if (order.lines.length > MAX_LINES) return { text: `Up to ${MAX_LINES} different items fit in one message. Use the Sell page for more.` };
    const single = order.lines.length === 1 && order.lines[0].quantity === 1 && !order.discount;
    return this.show(order, single);
  }

  /**
   * A reply to a customer's question. Null when the message replied to is not a question, so it is read like any other.
   * `place` names this message: Telegram may bring it twice, and it is still saved once.
   */
  async reply(to: number | null, place: string, text: string, photo: string | null): Promise<BotAnswer | null> {
    const { data: customer, error } = to === null ? { data: null, error: null } : await this.db.rpc("telegram_chat_of", { p_telegram: this.telegram, p_message: to });
    if (error && !chatMissing(error)) throw new Error(error.message);
    if (!customer) return photo ? { text: "Who is this photo for? Reply to the customer's question with it." } : null;
    if (!text && !photo) return { text: "Only text and photos can be sent to a customer. Send a picture as a photo, not as a file." };
    if (text.length > 1000) return { text: "Not sent: this is too long. Up to 1,000 letters fit in one message." };
    if (photo && !telegramReady()) return { text: "Not sent: photos need TELEGRAM_TOKEN in Render. Text works, and Admin works too." };
    // Checked before the photo is fetched and stored: somebody may no longer be an admin.
    const { error: stopped } = await this.db.rpc("telegram_items", { p_telegram: this.telegram, p_codes: [] });
    if (stopped) return explain(stopped);
    const key = steadyId(`telegram-answer:${place}`);
    let path: string | null = null;
    try {
      if (photo) path = await storeChatPhoto(customer, key, await telegramPhoto(photo));
    } catch (error) {
      // Nothing is saved yet, so the shopkeeper can simply send it again.
      console.error("Chat photo from Telegram failed:", (error as Error)?.message);
    }
    if (photo && !path) return { text: "Not sent: this photo could not be loaded. Please send it again, or answer in Admin." };
    const { data, error: failed } = await this.db.rpc("telegram_answer", { p_telegram: this.telegram, p_customer: customer, p_key: key, p_body: text, p_photo: path });
    if (failed) {
      if (failed.code !== "P0001") throw new Error(failed.message);
      return { text: failed.message.includes("not_allowed") ? "Not sent: only admins can answer customers." : "Not sent. Please try again, or answer in Admin." };
    }
    if ((data as { email: boolean }).email) tellCustomer(customer, key);
    return { text: `Sent to ${await customerName(this.db, customer)}.` };
  }

  /** Price of one item, or a sale to check before it is made. */
  private async show({ lines, discount, percent }: Order, priceOnly: boolean, note = ""): Promise<BotAnswer> {
    const { data, error } = await this.db.rpc("telegram_items", { p_telegram: this.telegram, p_codes: lines.map((l) => l.code) });
    if (error) return explain(error);
    const { items, limit } = data as { items: ShopItem[]; limit: number | null };
    const found = lines.map((l) => ({ ...l, item: items.find((i) => i.code === l.code) }));
    const unknown = found.filter((l) => !l.item).map((l) => l.code);
    if (unknown.length > 0) return { text: `There is no item with the code ${unknown.join(", ")}.` };

    if (priceOnly) {
      const i = found[0].item!;
      return {
        text: [
          nameOf(i), `Code: ${i.code}`, "",
          `Price: ${formatNPR(i.price)}`,
          ...(i.old_price && i.old_price > i.price ? [`Old price: ${formatNPR(i.old_price)}`] : []),
          i.stock > 0 ? `In stock: ${i.stock}` : "Sold out",
        ].join("\n"),
        ...(i.stock > 0 && { buttons: [[{ text: "Sell 1 piece", callback_data: `q|0|${pack(lines)}` }]] }),
      };
    }

    const short = found.find((l) => l.quantity > l.item!.stock);
    if (short) return { text: `${nameOf(short.item!)}: only ${short.item!.stock} in stock. If you have more in your hand, ask an admin to correct the stock.` };
    const subtotal = found.reduce((sum, l) => sum + l.item!.price * l.quantity, 0);
    const off = percent ? Math.floor((subtotal * discount) / 100) : discount;
    if (off > subtotal) return { text: "The discount is more than the price." };
    if (limit !== null && off * 100 > limit * subtotal) return { text: `That is more than the ${limit}% you can give, which is ${formatNPR(Math.floor((limit * subtotal) / 100))} here. An admin has to make this sale.` };

    const total = subtotal - off, all = pack(lines);
    const pay = (key: string): Button => ({ text: sellCopy("en").payments[PAY[key]], callback_data: `s|${key}|${off}|${total}|${all}` });
    // Telegram allows 64 signs behind a button.
    if (("callback_data" in pay("c")) && `s|c|${off}|${total}|${all}`.length > 64) return { text: "That is too much for one message. Use the Sell page." };
    const quick = [5, 10].filter((p) => limit === null || p <= limit).map((p) => ({ p, rs: Math.floor((subtotal * p) / 100) })).filter((q) => q.rs !== off && q.rs > 0);
    return {
      text: [
        ...(note ? [note, ""] : []),
        "Not sold yet. Check:",
        ...found.map((l) => `${l.quantity} × ${nameOf(l.item!)}: ${formatNPR(l.item!.price * l.quantity)}`),
        ...(off > 0 ? [`Discount: ${formatNPR(off)}`] : []),
        `To pay: ${formatNPR(total)}`, "",
        "When you have the money, tap how it was paid. That makes the sale.",
        `Other discount? Send: ${lines.map((l) => `${l.code}${l.quantity > 1 ? ` x${l.quantity}` : ""}`).join(" ")} -50`,
      ].join("\n"),
      buttons: [
        [pay("c"), pay("e")],
        [pay("k"), pay("o")],
        [...(off > 0 ? [{ text: "No discount", callback_data: `q|0|${all}` }] : []), ...quick.map((q) => ({ text: `${q.p}% off`, callback_data: `q|${q.rs}|${all}` }))],
        [{ text: "Stop", callback_data: "x" }],
      ].filter((row) => row.length > 0),
    };
  }

  /** A pressed button. `place` names the message it hangs on: one message makes one sale, however often it is pressed. */
  async press(data: string, place: string): Promise<BotAnswer> {
    if (data === "x") return { text: "Stopped. Nothing was sold." };
    const quote = /^q\|(\d{1,7})\|(A\d{4,9}x\d{1,4}(?:,A\d{4,9}x\d{1,4}){0,4})$/.exec(data);
    if (quote) return this.show({ lines: unpack(quote[2]), discount: Number(quote[1]), percent: false }, false);
    const sale = /^s\|([ceko])\|(\d{1,7})\|(\d{1,10})\|(A\d{4,9}x\d{1,4}(?:,A\d{4,9}x\d{1,4}){0,4})$/.exec(data);
    if (!sale) return { text: "That button is too old. Send the code again." };
    const [, how, off, total, all] = sale, lines = unpack(all);
    const { data: made, error } = await this.db.rpc("telegram_sell", {
      p_telegram: this.telegram, p_key: steadyId(`telegram-sale:${place}`),
      p_items: lines, p_discount: Number(off), p_payment: PAY[how], p_total: Number(total),
    });
    if (error) {
      const again = /price_changed/.test(error.message) ? "A price has changed." : /out_of_stock|item_unavailable/.test(error.message) ? "The stock has changed." : null;
      if (again) return this.show({ lines, discount: Number(off), percent: false }, false, again);
      // Only a clear "no" from the database means that nothing was sold. Otherwise Telegram asks again, with the same key.
      if (error.code !== "P0001" && !salesMissing(error)) throw new Error(error.message);
      return explain(error);
    }
    const { number, key } = made as { number: number; key: string };
    const { data: saved } = await this.db.from("shop_sales").select("discount, total, payment_method, shop_sale_items(name, size, color, quantity)").eq("receipt_key", key).maybeSingle();
    return {
      sold: true,
      text: [
        `Sold. Bill ${number}`,
        ...(saved?.shop_sale_items ?? []).map((i) => `${i.quantity} × ${i.name}${i.size || i.color ? ` (${variantName(i)})` : ""}`),
        ...(saved && saved.discount > 0 ? [`Discount: ${formatNPR(saved.discount)}`] : []),
        `Paid: ${formatNPR(saved?.total ?? Number(total))}, ${sellCopy("en").payments[(saved?.payment_method ?? PAY[how]) as ShopPayment]}`,
        "", "The stock on the website is updated.",
      ].join("\n"),
      buttons: [[{ text: "Bill for the customer", url: absoluteUrl(`/r/${key}`) }]],
    };
  }
}
