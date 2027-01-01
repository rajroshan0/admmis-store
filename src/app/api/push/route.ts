import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getLang } from "@/lib/lang";
import { pushCopy } from "@/lib/pushCopy";
import { isPushAddress, pushKeys, pushOne } from "@/lib/pushServer";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const deviceSchema = z.object({
  endpoint: z.string().min(20).max(1000).refine(isPushAddress),
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}=*$/), auth: z.string().regex(/^[\w-]{20,30}=*$/) }),
  /** Left out: keep what this device chose before. */
  offers: z.boolean().optional(),
});

/** New devices in this minute, for the whole shop. Stops somebody from filling the list with rubbish. */
let minute = 0;
let added = 0;
const MAX_A_MINUTE = 120;

/** The public key a browser needs before it can receive notifications. */
export async function GET() {
  try {
    const keys = await pushKeys();
    return keys ? answer({ key: keys.publicKey }) : answer({ error: "not_ready" }, 503);
  } catch (error) {
    console.error("Notification key not read:", (error as Error)?.message);
    return answer({ error: "failed" }, 503);
  }
}

/** Saves this device for the person who is logged in now, or for nobody. So after logging out it gets offers only. */
export async function POST(request: Request) {
  const parsed = deviceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return answer({ error: "invalid" }, 400);
  const { endpoint, keys, offers } = parsed.data;
  try {
    const [user, lang] = await Promise.all([getSessionUser(), getLang()]);
    const admin = createAdminClient();
    const own = await pushKeys(admin);
    if (!own) return answer({ error: "not_ready" }, 503);
    const row = { p256dh: keys.p256dh, auth: keys.auth, user_id: user?.id ?? null, lang, seen_at: new Date().toISOString(), ...(offers !== undefined && { offers }) };

    const { data: before, error } = await admin.from("push_devices").update(row).eq("endpoint", endpoint).select("offers");
    if (error) throw new Error(error.message);
    if (before.length > 0) return answer({ offers: before[0].offers });

    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) [minute, added] = [now, 0];
    if (++added > MAX_A_MINUTE) return answer({ error: "busy" }, 429);
    // The first notification is also the test: a device that can't receive it is not saved.
    const first = await pushOne({ endpoint, ...keys, lang }, { ...pushCopy(lang).welcome, url: "/shop", tag: "welcome", hours: 1 }, own);
    if (first !== "arrived") return answer({ error: "refused" }, 502);
    const { error: failed } = await admin.from("push_devices").upsert({ endpoint, ...row, offers: offers ?? true }, { onConflict: "endpoint" });
    if (failed) throw new Error(failed.message);
    return answer({ offers: offers ?? true });
  } catch (error) {
    console.error("Notification device not saved:", (error as Error)?.message);
    return answer({ error: "failed" }, 503);
  }
}

export async function DELETE(request: Request) {
  const parsed = z.object({ endpoint: z.string().max(1000) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return answer({ error: "invalid" }, 400);
  const { error } = await createAdminClient().from("push_devices").delete().eq("endpoint", parsed.data.endpoint);
  return error ? answer({ error: "failed" }, 503) : answer({ ok: true });
}
