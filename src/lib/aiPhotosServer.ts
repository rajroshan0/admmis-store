import "server-only";
import sharp from "sharp";
import { placeOf, type PhotoKind } from "@/lib/aiPhotos";
import { cutOut, removeBackdrop, standLike, trimGarment } from "@/lib/cutout";
import { EVERYDAY_IMAGE, HIM_IMAGE, STUDIO_TRYON_IMAGE } from "@/lib/looks";
import { fetchPublicProductImage, generateImage, labelled, studioImage } from "@/lib/personalTryonServer";
import { BACKDROPS, backdropFor, photoPrompt } from "@/lib/photoPrompts";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Wearer } from "@/lib/tryon";

/** Pictures the team can make per day, to protect the AI balance from mistakes. */
export function dailyPhotoLimit() {
  const n = Number(process.env.ADMIN_DAILY_PHOTO_LIMIT ?? 40);
  return Number.isInteger(n) && n > 0 && n <= 500 ? n : 40;
}

export const isAiReady = () => Boolean(process.env.ANYAIGC_API_KEY?.trim()) && process.env.ANYAIGC_API_KEY !== "YOUR_EXISTING_API_KEY";

/** The admin's own session, or the reason to refuse. */
export async function adminSession() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { refused: "Please log in again.", status: 401 } as const;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") return { refused: "Only admins can do this.", status: 403 } as const;
  return { supabase, user } as const;
}

export interface PhotoRequest {
  kind: PhotoKind;
  wearer: Wearer | null;
  color: string;
  images: string[];
}

async function paint({ kind, wearer, color, images }: PhotoRequest): Promise<Buffer> {
  const garments = (await Promise.all(images.map(fetchPublicProductImage))).flatMap((image) => labelled("GARMENT", image));
  const prompt = { text: photoPrompt(kind, wearer, color) };
  const backdrop = backdropFor(color);

  if (kind === "rail") {
    const made = await generateImage([prompt, ...garments], "3:4");
    return trimGarment(await removeBackdrop(made.data, backdrop));
  }

  const model = await studioImage(wearer === "man" ? HIM_IMAGE : EVERYDAY_IMAGE);
  if (kind === "worn") {
    const onBackdrop = await sharp(model.data).flatten({ background: BACKDROPS[backdrop].rgb }).png().toBuffer();
    const made = await generateImage([prompt, ...labelled("MODEL", { data: onBackdrop, mimeType: "image/png" }), ...garments], "2:3");
    return standLike(await removeBackdrop(made.data, backdrop), model.data);
  }

  const made = await generateImage([prompt, ...labelled("MODEL", model), ...garments, ...labelled("SHOWROOM", await studioImage(STUDIO_TRYON_IMAGE))], "4:5");
  return sharp(made.data).resize({ width: 1000, height: 1250, fit: "cover", withoutEnlargement: true }).webp({ quality: 82, effort: 5 }).toBuffer();
}

/** Prepares the team's own picture for the landing page: cut out, and standing where the shop's model stands. */
export async function prepareLandingPhoto(kind: "worn" | "rail", wearer: Wearer | null, picture: Uint8Array): Promise<Buffer> {
  const cut = await cutOut(picture);
  if (kind === "rail") return trimGarment(cut);
  return standLike(cut, (await studioImage(wearer === "man" ? HIM_IMAGE : EVERYDAY_IMAGE)).data);
}

/** Makes the picture and records the result. Runs after the page has been answered. */
export async function makePhoto(id: string, request: PhotoRequest) {
  const admin = createAdminClient();
  try {
    const picture = await paint(request);
    const path = `ai/${placeOf(request.kind, request.wearer)}/${id}.webp`;
    const bucket = admin.storage.from("product-images");
    const { error } = await bucket.upload(path, picture, { contentType: "image/webp", cacheControl: "31536000" });
    if (error) throw new Error("storage");
    const { error: failed } = await admin.from("ai_photos").update({ status: "ready", url: bucket.getPublicUrl(path).data.publicUrl }).eq("id", id);
    if (failed) throw new Error("database");
  } catch (reason) {
    const code = reason instanceof Error ? reason.message.slice(0, 80) : "unknown";
    console.error("[ai-photos] failed:", code);
    await admin.from("ai_photos").update({ status: "failed", error: code }).eq("id", id);
  }
}
