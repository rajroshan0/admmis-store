import { GARMENTS } from "@/lib/looks";
import type { Product } from "@/shared/types";

/** How many clothes can be chosen for each model. The same number is in set_front_page() in the database. */
export const FRONT_LIMIT = 6;

/** The picture of the model wearing it, or null when there isn't one yet. */
export const wornPhoto = (p: Pick<Product, "slug" | "studio_worn">) =>
  p.studio_worn ?? GARMENTS.find((g) => g.slug === p.slug)?.worn ?? null;
