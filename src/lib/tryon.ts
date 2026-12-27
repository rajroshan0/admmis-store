/** Shared by the try-on screen and the try-on API. */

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

/** A product's page with this colour already chosen, ready to add to the cart. */
export function productHref(slug: string, color?: string | null) {
  return `/product/${slug}${color ? `?color=${encodeURIComponent(color)}` : ""}`;
}
