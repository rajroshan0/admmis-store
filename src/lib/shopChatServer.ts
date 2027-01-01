import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendShopEmail, shopEmailReady } from "@/lib/billEmail";
import type { ChatMessage } from "@/lib/shopChat";
import { pushCustomer } from "@/lib/pushServer";
import { absoluteUrl, site } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { telegram, telegramReady } from "@/lib/telegram";
import { formatNPR } from "@/shared/format";

const BUCKET = "shop-chat";
export const MAX_PHOTO = 5 * 1024 * 1024;

/** The chat tables are missing until 015_shop_chat.sql has been run. */
export const chatMissing = (error: { code?: string } | null) => ["PGRST205", "42P01", "PGRST202", "42883"].includes(error?.code ?? "");

/** The newest 200 messages, or only the ones after a moment. Row level security decides whose chat may be read. */
export async function readChat(supabase: SupabaseClient, customer: string, since?: string) {
  let query = supabase.from("shop_chat_messages").select("id, from_shop, body, photo, created_at, products(name_en, slug)").eq("user_id", customer);
  // A little overlap: two messages can be saved at the same moment.
  if (since) query = query.gt("created_at", new Date(Date.parse(since) - 10_000).toISOString());
  const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
  if (error) return { messages: [] as ChatMessage[], error };
  const rows = data as unknown as (Omit<ChatMessage, "product"> & { products: { name_en: string; slug: string } | null })[];
  return {
    messages: rows.reverse().map(({ products, ...m }): ChatMessage => ({
      ...m, photo: m.photo ? `/api/shop-chat/photo/${m.id}` : null, product: products && { name: products.name_en, slug: products.slug },
    })),
    error: null,
  };
}

/** What the file really is, whatever it is called. */
function imageType(file: Buffer): { type: string; ext: string } | null {
  if (file.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { type: "image/jpeg", ext: "jpg" };
  if (file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: "image/png", ext: "png" };
  if (file.subarray(0, 4).toString("latin1") === "RIFF" && file.subarray(8, 12).toString("latin1") === "WEBP") return { type: "image/webp", ext: "webp" };
  return null;
}

/** Saves a photo for one customer. Null when it is not a photo or too big. */
export async function storeChatPhoto(customer: string, key: string, file: Buffer): Promise<string | null> {
  const kind = imageType(file);
  if (!kind || file.length > MAX_PHOTO) return null;
  const path = `${customer}/${key}.${kind.ext}`;
  const { error } = await createAdminClient().storage.from(BUCKET).upload(path, file, { contentType: kind.type, upsert: true });
  if (error) throw new Error(error.message);
  return path;
}

/** For a photo whose message was not saved. */
export async function dropChatPhoto(path: string) {
  const { error } = await createAdminClient().storage.from(BUCKET).remove([path]);
  if (error) console.error("Chat photo not removed:", error.message);
}

export async function chatPhotoLink(path: string) {
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUrl(path, 3600);
  return error ? null : data.signedUrl;
}

/** The same text gives the same id, so a message that arrives twice is saved once. */
export const steadyId = (text: string) => {
  const h = createHash("sha256").update(text).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const nameOf = async (admin: SupabaseClient, customer: string) =>
  ((await admin.from("profiles").select("full_name").eq("id", customer).maybeSingle()).data?.full_name as string | null)?.trim() || "a customer";

/** Tells every admin who is connected to the bot. The question waits in Admin in any case. */
export function tellShop(customer: string, messageId: string) {
  if (!telegramReady()) return;
  after(async () => {
    try {
      const admin = createAdminClient();
      const [{ data: people }, { data: admins }, { data }, name] = await Promise.all([
        admin.from("shop_telegram").select("telegram_id, user_id"),
        admin.from("profiles").select("id").eq("role", "admin"),
        admin.from("shop_chat_messages").select("body, photo, products(name_en, slug, price)").eq("id", messageId).maybeSingle(),
        nameOf(admin, customer),
      ]);
      if (!data) return;
      const message = data as unknown as { body: string; photo: string | null; products: { name_en: string; slug: string; price: number } | null };
      const text = [
        `Question from ${name}`,
        ...(message.products ? [`About: ${message.products.name_en}, ${formatNPR(message.products.price)}`, absoluteUrl(`/product/${message.products.slug}`)] : []),
        "", ...(message.body ? [message.body] : []), ...(message.photo ? ["(With a photo)"] : []), "",
        "To answer, reply to this message with text or a photo.",
      ].join("\n");
      // Sent as a file, so the private photo needs no public address.
      const photo = message.photo ? (await admin.storage.from(BUCKET).download(message.photo)).data : null;
      for (const person of (people ?? []).filter((p) => (admins ?? []).some((a) => a.id === p.user_id))) {
        try {
          const sent = await telegram<{ message_id: number }>("sendMessage", {
            chat_id: person.telegram_id, text, link_preview_options: { is_disabled: true },
            reply_markup: { inline_keyboard: [[{ text: "Open in Admin", url: absoluteUrl(`/admin/chats?c=${customer}`) }]] },
          });
          const remember = (id: number) => admin.from("shop_chat_telegram").upsert({ telegram_id: person.telegram_id, message_id: id, user_id: customer });
          await remember(sent.message_id);
          if (photo) {
            const form = new FormData();
            form.set("chat_id", String(person.telegram_id));
            form.set("caption", `Photo from ${name}. Reply here to answer.`);
            form.set("photo", photo, "photo.jpg");
            await remember((await telegram<{ message_id: number }>("sendPhoto", form)).message_id);
          }
        } catch (error) {
          console.error("Question not sent to Telegram:", (error as Error)?.message);
        }
      }
    } catch (error) {
      console.error("Question not sent to Telegram:", (error as Error)?.message);
    }
  });
}

/** A notification and one email when the customer has left, not one for every message. */
export function tellCustomer(customer: string, messageId: string) {
  after(() => pushCustomer(customer, (words) => ({ ...words.answer, url: "/ai-fashion/shop", tag: "chat", hours: 24 })));
  if (!shopEmailReady()) return;
  after(async () => {
    try {
      const { data } = await createAdminClient().auth.admin.getUserById(customer);
      if (!data.user?.email) return;
      const mail = {
        to: data.user.email,
        request: `chat-${messageId}`,
        subject: `${site.name}: the shop answered you`,
        text: ["The shop answered your question.", "पसलले तपाईंको प्रश्नको जवाफ दिएको छ।", "", `Read it here: ${absoluteUrl("/ai-fashion/shop")}`, "", site.name].join("\n"),
      };
      if ((await sendShopEmail(mail)) === "unsure") await sendShopEmail(mail);
    } catch (error) {
      console.error("Chat email failed:", (error as Error)?.message);
    }
  });
}

export { nameOf as customerName };
