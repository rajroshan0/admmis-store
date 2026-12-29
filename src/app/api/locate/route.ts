import { NextResponse } from "next/server";
import { z } from "zod";
import { getLang } from "@/lib/lang";
import { getUserForRequest } from "@/lib/personalTryonServer";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const requestSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** OpenStreetMap allows one question a second for the whole shop, and each customer needs only one now and then. */
const lastAsked = new Map<string, number>();
let nextTurn = 0;

/**
 * Turns the customer's position into an address they can check and edit. Called only when they tap the button.
 * The position is rounded to about 10 metres, sent without anything about the customer, and never stored or logged.
 */
export async function POST(request: Request) {
  const user = await getUserForRequest();
  if (!user) return refuse("not_authenticated", 401);
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse("invalid_request", 400);

  const now = Date.now();
  for (const [id, at] of lastAsked) if (now - at > 5000) lastAsked.delete(id);
  if (lastAsked.has(user.id) || nextTurn - now > 5000) return refuse("busy", 429);
  lastAsked.set(user.id, now);
  const turn = Math.max(now, nextTurn);
  nextTurn = turn + 1100;
  await new Promise((resolve) => setTimeout(resolve, turn - now));

  const query = new URLSearchParams({
    format: "jsonv2", zoom: "18", addressdetails: "1", "accept-language": await getLang(),
    lat: parsed.data.lat.toFixed(4), lon: parsed.data.lng.toFixed(4),
  });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${query}`, {
      // Their rules ask each website to say which one it is.
      headers: { "User-Agent": `${site.name} (${site.url})` },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error();
    const found = ((await res.json()) as { address?: Record<string, string> }).address;
    if (found?.country_code !== "np") return refuse("outside_nepal", 422);
    const short = (text: string | undefined, max: number) => (text ?? "").trim().slice(0, max);
    return NextResponse.json({
      address: short([...new Set([found.road, found.neighbourhood ?? found.suburb, found.city_district].filter(Boolean))].join(", "), 300),
      city: short(found.city ?? found.town ?? found.municipality ?? found.village, 100),
      district: short(found.county?.replace(/\s*(District|जिल्ला)$/i, ""), 100),
    });
  } catch {
    return refuse("unavailable", 502);
  }
}
