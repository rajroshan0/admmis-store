/** Shared by the try-on screen and the try-on API. */
import type { Product } from "@/shared/types";

export type Wearer = "woman" | "man";
export type TryOnSubject = Wearer | "couple";

/** Customers keep one photo of themselves, and one or two for couple pictures. */
export const PHOTO_SLOTS = ["me", "couple_1", "couple_2"] as const;
export type PhotoSlot = (typeof PHOTO_SLOTS)[number];

export interface TryOnItem {
  productId: string;
  slug: string;
  name: string;
  color: string;
  wearer: Wearer;
}

/** Who a product is for, from its shop category. Other categories (kids, home...) can't be tried on. */
export function wearerOf(category: string | null | undefined): Wearer | null {
  return category === "women" ? "woman" : category === "men" ? "man" : null;
}

/** The colours in stock that can be tried on. Try-on needs a product photo to copy the garment from. */
export function tryOnColors(p: Product): string[] {
  if (!p.images[0]) return [];
  return [...new Set((p.product_variants ?? []).flatMap((v) => (v.stock > 0 && v.color ? [v.color.trim()] : [])))];
}

/** Opens the landing-page studio with this product chosen, or null when it can't be tried on. */
export function tryOnHref(p: Product): string | null {
  const wearer = wearerOf(p.categories?.slug);
  return wearer && tryOnColors(p).length > 0 ? `/?try=${wearer}&item=${encodeURIComponent(p.slug)}` : null;
}

/** A product's page with this colour already chosen, ready to add to the cart. */
export function productHref(slug: string, color?: string | null) {
  return `/product/${slug}${color ? `?color=${encodeURIComponent(color)}` : ""}`;
}
