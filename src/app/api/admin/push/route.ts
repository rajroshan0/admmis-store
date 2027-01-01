import { after, NextResponse } from "next/server";
import { z } from "zod";
import { adminClient } from "@/lib/adminApi";
import { getSessionUser } from "@/lib/auth";
import { BODY_MAX, OFFERS_A_DAY, TITLE_MAX } from "@/lib/pushOffers";
import { pushCustomer, pushMany, type Device, type Note } from "@/lib/pushServer";
import { createAdminClient } from "@/lib/supabase/admin";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });
const line = (max: number) => z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().min(1).max(max));
const schema = z.object({
  key: z.string().uuid(),
  title: line(TITLE_MAX),
  body: line(BODY_MAX),
  link: z.string().max(300).regex(/^\/(?![/\\])[^\\\s]*$/),
  /** Only to the admin's own devices. */
  test: z.boolean(),
});

/** Sends an offer to every device that wants offers, or a test to the admin. */
export async function POST(request: Request) {
  const [supabase, user] = await Promise.all([adminClient(), getSessionUser()]);
  if (!supabase || !user) return refuse("Only admins can do this.", 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse("Write a title and a message first.", 400);
  const { key, title, body, link, test } = parsed.data;

  const slug = /^\/product\/([\w-]+)$/.exec(link)?.[1];
  const image = slug ? ((await supabase.from("products").select("images").eq("slug", slug).eq("is_active", true).maybeSingle()).data?.images as string[] | undefined)?.[0] ?? null : null;
  const note: Note = { title, body, url: link, image, tag: `offer-${key}`, hours: 24 };
  if (test) return NextResponse.json({ told: await pushCustomer(user.id, () => note) });

  const admin = createAdminClient();
  const [{ count: today, error }, { count: devices }] = await Promise.all([
    admin.from("push_offers").select("id", { count: "exact", head: true }).gt("created_at", new Date(Date.now() - 86_400_000).toISOString()),
    admin.from("push_devices").select("id", { count: "exact", head: true }).eq("offers", true),
  ]);
  if (error || devices === null) return refuse("Could not send. Please try again.", 503);
  if ((today ?? 0) >= OFFERS_A_DAY) return refuse(`You sent ${OFFERS_A_DAY} offers in the last 24 hours. Please wait, or people will turn notifications off.`, 429);
  if (devices === 0) return refuse("No customer has turned on notifications yet.", 409);
  // The same key a second time is a double tap, not a second offer.
  const { error: failed } = await admin.from("push_offers").insert({ id: key, title, body, link, image, sent_by: user.id, devices });
  if (failed) return failed.code === "23505" ? NextResponse.json({ devices }) : refuse("Could not send. Please try again.", 503);

  after(async () => {
    let arrived = 0;
    try {
      // In order of id, so devices that are forgotten on the way don't make others be skipped.
      for (let last = "00000000-0000-0000-0000-000000000000"; ;) {
        const { data, error: unread } = await admin.from("push_devices").select("id, endpoint, p256dh, auth, lang").eq("offers", true).gt("id", last).order("id").limit(500);
        if (unread) throw new Error(unread.message);
        if (data.length === 0) break;
        arrived += await pushMany(admin, data as Device[], () => note);
        last = data[data.length - 1].id as string;
      }
    } catch (e) {
      console.error("Offer not sent to everybody:", (e as Error)?.message);
    }
    await admin.from("push_offers").update({ arrived }).eq("id", key);
  });
  return NextResponse.json({ devices });
}
