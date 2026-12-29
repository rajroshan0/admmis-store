import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { EVERYDAY_IMAGE, HIM_IMAGE, STUDIO_TRYON_IMAGE } from "@/lib/looks";
import { wearerOf, type PhotoSlot, type TryOnSubject } from "@/lib/tryon";

export const PRIVATE_TRYON_BUCKET = "personal-tryon";
export const CONSENT_VERSION = "personal-tryon-v3";
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Try-on is on, or the site runs on the owner's computer, where its buttons always show. */
export const isTryOnShown = () => isPersonalTryOnEnabled() || process.env.NODE_ENV === "development";

export function isPersonalTryOnEnabled() {
  const key = process.env.ANYAIGC_API_KEY?.trim();
  return process.env.PERSONAL_TRYON_ENABLED === "true" && Boolean(key) && key !== "YOUR_EXISTING_API_KEY";
}

export function quotaDayInKathmandu(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.TRYON_TIMEZONE || "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function tryOnLimits() {
  const userLimit = Number(process.env.TRYON_DAILY_USER_LIMIT ?? 2);
  const globalLimit = Number(process.env.TRYON_DAILY_GLOBAL_LIMIT ?? 100);
  return {
    userLimit: Number.isInteger(userLimit) && userLimit > 0 && userLimit <= 10 ? userLimit : 2,
    globalLimit: Number.isInteger(globalLimit) && globalLimit > 0 && globalLimit <= 10_000 ? globalLimit : 100,
  };
}

export function isAllowedImageType(value: string): value is (typeof ALLOWED_IMAGE_TYPES)[number] {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(value.toLowerCase());
}

function fileExtension(mimeType: string) {
  return mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : "webp";
}

function mimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "image/png";
  if (
    bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) return "image/webp";
  return null;
}

export function validateImage(bytes: Uint8Array, claimedType: string) {
  const detectedType = mimeFromBytes(bytes);
  if (bytes.length < 100 || bytes.length > MAX_IMAGE_BYTES) return null;
  if (!detectedType || !isAllowedImageType(claimedType) || detectedType !== claimedType.toLowerCase()) return null;
  return detectedType;
}

export function imageExtension(mimeType: string) {
  return fileExtension(mimeType);
}

export interface TryOnImage {
  data: Uint8Array;
  mimeType: string;
}

async function getCustomerPhoto(userId: string, slot: PhotoSlot): Promise<TryOnImage | null> {
  const admin = createAdminClient();
  const { data: photo, error } = await admin.from("personal_tryon_photos")
    .select("photo_path").eq("user_id", userId).eq("slot", slot).maybeSingle();
  if (error) throw new Error("profile_photo_unavailable");
  if (!photo) return null;
  const { data: file, error: downloadError } = await admin.storage.from(PRIVATE_TRYON_BUCKET).download(photo.photo_path);
  if (downloadError || !file) throw new Error("profile_photo_unavailable");
  const data = new Uint8Array(await file.arrayBuffer());
  const mimeType = validateImage(data, file.type.split(";")[0].trim());
  if (!mimeType) throw new Error("profile_photo_invalid");
  return { data, mimeType };
}

export async function studioImage(file: string): Promise<TryOnImage> {
  return { data: await readFile(join(process.cwd(), "public", file)), mimeType: "image/webp" };
}

/** The people to dress: the shop's own models, or the customer's private photos (a couple can send one or two). */
export async function getPeopleImages(subject: TryOnSubject, ownPhoto: boolean, userId: string): Promise<TryOnImage[]> {
  if (!ownPhoto) {
    const files = subject === "couple" ? [EVERYDAY_IMAGE, HIM_IMAGE] : [subject === "man" ? HIM_IMAGE : EVERYDAY_IMAGE];
    return Promise.all(files.map(studioImage));
  }
  const slots: PhotoSlot[] = subject === "couple" ? ["couple_1", "couple_2"] : ["me"];
  const photos = (await Promise.all(slots.map((slot) => getCustomerPhoto(userId, slot)))).filter((p) => p !== null);
  if (photos.length === 0) throw new Error("profile_photo_required");
  return photos;
}

export type TryOnProduct = Awaited<ReturnType<typeof getTryOnProduct>>;

function tryOnPrompt(subject: TryOnSubject, people: number, garments: TryOnProduct[]) {
  const couple = subject === "couple";
  const wearer = (g: TryOnProduct) => (couple ? (g.wearer === "man" ? "the man" : "the woman") : "the person");
  const colour = (value: string) => value.replace(/[^\p{L}\p{N} /-]/gu, "");
  return [
    "Edit the labelled reference images below into one photorealistic fashion photograph.",
    couple
      ? people > 1
        ? "PERSON 1 and PERSON 2 are a couple. Show both of them standing side by side in one picture."
        : "The PERSON image shows a couple. Show both of them standing side by side."
      : "Show only the one person from the PERSON image.",
    "Everyone shown is an adult. If anyone in a PERSON image looks under 18, do not create a picture.",
    ...garments.map((g, i) => `Dress ${wearer(g)} in GARMENT ${i + 1}. Its colour is "${colour(g.color)}"; if its photos show another colour, recolour only that garment.`),
    !couple && garments.length > 1 ? "The person wears both garments together, layered naturally." : "",
    couple && garments.length === 1 ? "The other person keeps their own clothes." : "",
    couple ? "If it is unclear who a garment is for, use the order of the people from left to right." : "",
    `FACE, the most important rule: ${couple ? "each person" : "the person"} must be instantly recognisable as the same real individual in the PERSON image${people > 1 ? "s" : ""}. Copy the face exactly: face shape, forehead, eyebrows, eyes, nose, lips, jaw, chin, skin tone, moles, bindi, nose ring, facial hair, glasses, hairline and hairstyle. Do not beautify, slim, smooth, lighten, make younger or replace the face with a similar-looking one. Keep the same expression and natural skin texture, in sharp focus.`,
    "Keep the real body shape and size. If the PERSON image shows only part of the body, continue it naturally in the same proportions.",
    "Take only the clothes from the GARMENT images: keep their texture, pattern, stitching, logo and design, and ignore any people or background in them.",
    "BACKGROUND: use the SHOWROOM image itself as the backdrop, unchanged: the same window, building, sky, ceiling and floor, in the same position and colours. Do not invent another room and do not add furniture, plants, racks or people. Ignore the background of the PERSON images.",
    `POSE: ${couple ? "they stand" : "the person stands"} on the showroom floor like a professional fashion model in a clothing catalogue: facing the camera, upright and confident, shoulders relaxed, weight on one leg, one foot slightly forward, arms natural and not hiding the clothes.`,
    "FRAMING: full body from the top of the head to the shoes, centred, filling about 85% of the picture height, with a little space below the shoes. Match the showroom's soft evening light and add a natural shadow and faint reflection on the floor.",
    "Modest, everyday styling. No text, logos or graphics added. Return exactly one image.",
  ].filter(Boolean).join(" ");
}

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** A named picture for the AI, so the instructions can refer to it. */
export const labelled = (label: string, image: TryOnImage): Part[] => [
  { text: label },
  { inlineData: { mimeType: image.mimeType, data: Buffer.from(image.data).toString("base64") } },
];

export async function getProviderImageResponse(subject: TryOnSubject, people: TryOnImage[], garments: TryOnProduct[]) {
  const showroom = await studioImage(STUDIO_TRYON_IMAGE);
  return generateImage([
    { text: tryOnPrompt(subject, people.length, garments) },
    ...people.flatMap((image, i) => labelled(people.length > 1 ? `PERSON ${i + 1}` : "PERSON", image)),
    ...garments.flatMap((g, i) => g.images.flatMap((image) => labelled(`GARMENT ${i + 1}`, image))),
    ...labelled("SHOWROOM", showroom),
  ], "3:4");
}

/** Sends one request to the AI provider. Each successful call costs money. */
export async function callProvider<T>(apiKey: string | undefined, model: string, body: object, timeout: number): Promise<T> {
  if (!apiKey || apiKey === "YOUR_EXISTING_API_KEY") throw new Error("provider_not_configured");
  const baseUrl = (process.env.ANYAIGC_BASE_URL || "https://anyaigc.ai").replace(/\/+$/, "");
  let base: URL;
  try { base = new URL(baseUrl); } catch { throw new Error("provider_not_configured"); }
  if (base.protocol !== "https:" || base.host !== "anyaigc.ai" || base.pathname !== "/") {
    throw new Error("provider_not_configured");
  }
  const response = await fetch(`${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    cache: "no-store",
  });
  if (!response.ok) {
    // Keep provider response bodies out of logs because they may echo user prompt data.
    throw new Error(`provider_http_${response.status}`);
  }
  return await response.json() as T;
}

/** Asks the AI provider for a picture. */
export async function generateImage(parts: Part[], aspectRatio: string): Promise<TryOnImage> {
  const imageSize = process.env.TRYON_IMAGE_SIZE === "2K" ? "2K" : "1K";
  const payload = await callProvider<{
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
  }>(process.env.ANYAIGC_API_KEY, process.env.ANYAIGC_MODEL || "gemini-nano-banana-3", {
    contents: [{ role: "user", parts }],
    generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio, imageSize } },
  }, 300_000);
  const output = payload.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData;
  if (!output?.data || !output.mimeType || !isAllowedImageType(output.mimeType)) throw new Error("provider_image_missing");
  const data = Buffer.from(output.data, "base64");
  const mimeType = validateImage(data, output.mimeType);
  if (!mimeType) throw new Error("provider_image_invalid");
  return { data, mimeType };
}

export async function fetchPublicProductImage(source: string) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  let url: URL;
  try {
    url = new URL(source, siteUrl);
  } catch {
    throw new Error("product_image_invalid");
  }
  if (!(["https:", "http:"].includes(url.protocol)) || url.username || url.password) {
    throw new Error("product_image_invalid");
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let supabaseOrigin = "";
  try { if (supabaseUrl) supabaseOrigin = new URL(supabaseUrl).origin; } catch { throw new Error("product_image_invalid"); }
  const siteOrigin = new URL(siteUrl).origin;
  const siteImage = url.origin === siteOrigin && url.pathname.startsWith("/images/");
  const storageImage = url.origin === supabaseOrigin && url.pathname.startsWith("/storage/v1/object/public/product-images/");
  if (!siteImage && !storageImage) throw new Error("product_image_invalid");
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "no-store", redirect: "error" });
  if (!response.ok) throw new Error("product_image_unavailable");
  const mimeType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!isAllowedImageType(mimeType)) throw new Error("product_image_invalid");
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length > MAX_IMAGE_BYTES) throw new Error("product_image_too_large");
  const detected = validateImage(data, mimeType);
  if (!detected) throw new Error("product_image_invalid");
  return { data, mimeType: detected };
}

export async function getTryOnProduct(productId: string, color: string) {
  const admin = createAdminClient();
  const { data: product, error: productError } = await admin.from("products")
    .select("id,slug,name_en,images,is_active,categories(slug)").eq("id", productId).eq("is_active", true).maybeSingle();
  if (productError || !product) throw new Error("product_unavailable");
  // Only adult clothes can be tried on: products in the Women and Men categories.
  const wearer = wearerOf((product.categories as unknown as { slug: string } | null)?.slug);
  if (!wearer) throw new Error("product_unavailable");
  const { data: variants, error: variantError } = await admin.from("product_variants")
    .select("color").eq("product_id", productId).not("color", "is", null);
  const variant = variants?.find((row) => row.color?.trim().toLowerCase() === color.trim().toLowerCase());
  if (variantError || !variant?.color) throw new Error("product_colour_unavailable");

  // Up to three photos of the garment.
  const sources = ((product.images ?? []) as string[]).slice(0, 3);
  if (sources.length === 0) throw new Error("product_image_unavailable");
  const images = await Promise.all(sources.map(fetchPublicProductImage));
  return {
    productId: product.id as string,
    productSlug: product.slug as string,
    productName: product.name_en as string,
    color: variant.color as string,
    wearer,
    images,
  };
}

export async function getUserForRequest() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !publicKey) throw new Error("auth_not_configured");
  const { headers } = await import("next/headers");
  const authorization = (await headers()).get("authorization");
  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  if (match) {
    const client = createSupabaseClient(url, publicKey, { global: { headers: { Authorization: `Bearer ${match[1]}` } }, auth: { persistSession: false } });
    const { data: { user } } = await client.auth.getUser();
    return user;
  }
  const { createClient } = await import("@/lib/supabase/server");
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  return user;
}

export async function signedPrivateImage(path: string | null | undefined) {
  if (!path) return null;
  const { data, error } = await createAdminClient().storage.from(PRIVATE_TRYON_BUCKET).createSignedUrl(path, 600);
  return error ? null : data.signedUrl;
}
