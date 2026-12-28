import { after, NextResponse } from "next/server";
import { z } from "zod";
import { modelsFor, PHOTO_KINDS, sourcePhotos } from "@/lib/aiPhotos";
import { adminSession, dailyPhotoLimit, isAiReady, makePhoto } from "@/lib/aiPhotosServer";
import { nepalDayStart } from "@/lib/adminShared";
import { createAdminClient } from "@/lib/supabase/admin";
import { wearerOf } from "@/lib/tryon";

export const maxDuration = 300;

const body = z.object({
  productId: z.uuid(),
  kind: z.enum(PHOTO_KINDS),
  wearer: z.enum(["woman", "man"]).nullable(),
  color: z.string().max(60),
  // As the form shows them now, saved or not. Only the shop's own pictures can be read (fetchPublicProductImage).
  category: z.string().max(60).nullable(),
  images: z.array(z.string().max(500)).max(40),
});

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Starts one AI photo of a product. Admins only. */
export async function POST(request: Request) {
  const session = await adminSession();
  if ("refused" in session) return refuse(session.refused!, session.status!);
  const { supabase, user } = session;
  if (!isAiReady()) return refuse("Add ANYAIGC_API_KEY first.", 503);

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse("Something in the request was not valid.", 400);
  const { productId, kind, color, category } = parsed.data;
  const wearer = kind === "rail" ? null : parsed.data.wearer;
  const images = sourcePhotos(parsed.data.images);
  if (images.length === 0) return refuse("Add a photo of the product first.", 409);
  if (kind !== "rail" && (!wearer || !modelsFor(category).includes(wearer))) return refuse("This product can't be shown on this model.", 409);
  if (kind !== "card" && !wearerOf(category)) return refuse("Only women's and men's clothes go on the landing page.", 409);
  if (kind === "worn" && wearer !== wearerOf(category)) return refuse("The landing page shows this product on the other model.", 409);

  const limit = dailyPhotoLimit();
  const { count, error: countError } = await supabase.from("ai_photos")
    .select("id", { count: "exact", head: true }).gte("created_at", nepalDayStart().toISOString());
  if (countError || count === null) return refuse("This part needs the new database file first (006_admin_area.sql).", 503);
  if (count >= limit) return refuse(`Today's limit of ${limit} AI photos is reached. It starts again at midnight.`, 429);

  const { data: job, error } = await createAdminClient().from("ai_photos")
    .insert({ product_id: productId, kind, wearer, color: color.trim() || null, created_by: user.id }).select("*").single();
  if (error) return refuse("The photo could not be started. Please try again.", 503);
  after(() => makePhoto(job.id, { kind, wearer, color, images }));
  return NextResponse.json({ photo: job }, { status: 202 });
}
