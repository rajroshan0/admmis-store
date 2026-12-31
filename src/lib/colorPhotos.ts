import type { Product } from "@/shared/types";

/** Photo address → the colour it shows, as chosen in the admin area. */
export type PhotoColors = Record<string, string>;

const same = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** The first photo that shows this colour, or null when nobody has said which one does. */
export const photoOf = (p: Pick<Product, "images" | "image_colors">, color: string | null | undefined) =>
  p.images.find((url) => same(p.image_colors?.[url], color)) ?? null;

/** Only photos and colours the product still has. */
export const tidyColors = (tags: PhotoColors, images: string[], colors: string[]): PhotoColors =>
  Object.fromEntries(images.flatMap((url) => {
    const color = colors.find((c) => same(c, tags[url]));
    return color ? [[url, color]] : [];
  }));

/** The colours in stock without a photo of their own. Empty when there is only one colour. */
export function colorsWithoutPhoto(p: Product): string[] {
  const colors = [...new Map((p.product_variants ?? []).flatMap((v) => (v.stock > 0 && v.color?.trim() ? [[v.color.trim().toLowerCase(), v.color.trim()]] : []))).values()];
  return colors.length > 1 ? colors.filter((c) => !photoOf(p, c)) : [];
}
