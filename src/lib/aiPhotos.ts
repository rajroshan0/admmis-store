/** Where a product's pictures go, and the AI photos made for those places. Used by the page and by the server. */
import { wearerOf, type Wearer } from "@/lib/tryon";

export const PHOTO_KINDS = ["card", "worn", "rail"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export interface AiPhoto {
  id: string;
  product_id: string;
  kind: PhotoKind;
  wearer: Wearer | null;
  color: string | null;
  status: "working" | "ready" | "failed";
  url: string | null;
  error: string | null;
  created_at: string;
}

/** Who can wear a product. Children's and home products never go on a model. */
export function modelsFor(category: string | null | undefined): Wearer[] {
  const own = wearerOf(category);
  return own ? [own, own === "woman" ? "man" : "woman"] : category === "accessories" ? ["woman", "man"] : [];
}

/** A picture still "working" after this long was interrupted, for example by a restart. */
export const PHOTO_TIMEOUT = 8 * 60_000;
export const photoStatus = (p: Pick<AiPhoto, "status" | "created_at">) =>
  p.status === "working" && Date.now() - Date.parse(p.created_at) > PHOTO_TIMEOUT ? "failed" : p.status;

/** The folder of a picture says which place it was made for: "card-woman", "card-man", "worn" or "rail". */
export const placeOf = (kind: PhotoKind, wearer: Wearer | null) => (kind === "card" ? `card-${wearer}` : kind);
/** The model on a card picture, or null for an ordinary product photo. */
export const cardWearer = (url: string) => (/\/product-images\/(?:ai\/)?card-(woman|man)\//.exec(url)?.[1] ?? null) as Wearer | null;

const isAi = (url: string) => url.includes("/product-images/ai/");

/**
 * The photos the AI copies the clothes from: real product photos, or else the team's own model photos.
 * Never earlier AI photos, or small mistakes would grow.
 */
export function sourcePhotos(images: string[]): string[] {
  const own = images.filter((url) => !isAi(url));
  const real = own.filter((url) => !cardWearer(url));
  return (real.length > 0 ? real : own).slice(0, 3);
}
