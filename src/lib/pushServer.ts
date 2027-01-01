import "server-only";
import { generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pushCopy, type PushCopy } from "@/lib/pushCopy";
import { site } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Lang, OrderStatus } from "@/shared/types";

export interface Device {
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: Lang;
}
export interface Note {
  title: string;
  body: string;
  /** A page of this shop, like /shop */
  url: string;
  /** A newer notification with the same tag takes the place of the older one. */
  tag: string;
  image?: string | null;
  /** How long it may wait for a phone that is off. */
  hours: number;
}

/** The tables are missing until 018_notifications.sql has been run. */
export const pushMissing = (error: { code?: string } | null) => ["PGRST205", "42P01"].includes(error?.code ?? "");

/**
 * The browser says where its notifications go. Only the real services of Google, Mozilla, Apple and Microsoft
 * are accepted, so nobody can make this server call another address.
 */
export function isPushAddress(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && !url.username &&
      /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*notify\.windows\.com)$/.test(url.hostname);
  } catch {
    return false;
  }
}

let known: { publicKey: string; privateKey: string } | null = null;

/** The shop's own pair of keys, made once and kept in the database. Null until the tables exist. */
export async function pushKeys(admin: SupabaseClient = createAdminClient()) {
  if (known) return known;
  const read = () => admin.from("push_keys").select("public_key, private_key").eq("id", 1).maybeSingle();
  let { data, error } = await read();
  if (!data && !error) {
    const made = generateVAPIDKeys();
    // Two visitors at the same moment: the first pair stays.
    await admin.from("push_keys").upsert({ id: 1, public_key: made.publicKey, private_key: made.privateKey }, { onConflict: "id", ignoreDuplicates: true });
    ({ data, error } = await read());
  }
  if (error && !pushMissing(error)) throw new Error(error.message);
  return (known = data && { publicKey: data.public_key as string, privateKey: data.private_key as string });
}

/** Sends one notification. "gone" means this device no longer wants any. */
export async function pushOne(device: Device, note: Note, keys: NonNullable<typeof known>): Promise<"arrived" | "gone" | "failed"> {
  const { hours, ...shown } = note;
  try {
    await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(shown), {
      vapidDetails: { subject: site.url.startsWith("https://") ? site.url : `mailto:${site.supportEmail}`, ...keys },
      TTL: hours * 3600,
      urgency: "high",
      timeout: 10_000,
    });
    return "arrived";
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : 0;
    if (status === 404 || status === 410) return "gone";
    // The address of a device is private, so it stays out of the log.
    console.error("Notification not sent:", status || (error as Error)?.name);
    return "failed";
  }
}

/** Sends to many devices, 20 at a time, and forgets the ones that are gone. Gives how many it reached. */
export async function pushMany(admin: SupabaseClient, devices: Device[], note: (words: PushCopy) => Note): Promise<number> {
  const keys = devices.length > 0 ? await pushKeys(admin) : null;
  if (!keys) return 0;
  let arrived = 0;
  for (let i = 0; i < devices.length; i += 20) {
    const some = devices.slice(i, i + 20);
    const results = await Promise.all(some.map((d) => pushOne(d, note(pushCopy(d.lang)), keys)));
    arrived += results.filter((r) => r === "arrived").length;
    const gone = some.filter((_, n) => results[n] === "gone").map((d) => d.endpoint);
    if (gone.length > 0) await admin.from("push_devices").delete().in("endpoint", gone);
  }
  return arrived;
}

/** Every device of one customer. Never throws: a notification must not disturb an order or a chat. */
export async function pushCustomer(customer: string, note: (words: PushCopy) => Note | null): Promise<number> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from("push_devices").select("endpoint, p256dh, auth, lang").eq("user_id", customer).limit(20);
    if (error) {
      if (!pushMissing(error)) console.error("Notification devices not read:", error.message);
      return 0;
    }
    if (!note(pushCopy("en"))) return 0;
    return await pushMany(admin, data as Device[], (words) => note(words)!);
  } catch (error) {
    console.error("Notification failed:", (error as Error)?.message);
    return 0;
  }
}

/** What a customer hears about an order. Null for the steps that are not worth a message. */
export function orderNote(order: { id: string; order_number: number; status: OrderStatus }, courier: string) {
  return (words: PushCopy): Note | null => {
    const text = words.order[order.status];
    return text ? {
      title: text.title.replace("{n}", String(order.order_number)),
      body: order.status === "shipped" && courier ? `${words.courier.replace("{c}", courier)}. ${text.body}` : text.body,
      url: `/orders/${order.id}`,
      tag: `order-${order.id}`,
      hours: 48,
    } : null;
  };
}
