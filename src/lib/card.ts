import type { Product } from "@/shared/types";

/** What a product card shows. Safe to use in the browser and on the server. */

export const LOW_STOCK = 5;

export const stockOf = (p: Product) => (p.product_variants ?? []).reduce((sum, v) => sum + v.stock, 0);

/** Sold-out products go last; otherwise the order stays the same. */
export const soldOutLast = (products: Product[]) =>
  [...products].sort((a, b) => Number(stockOf(a) === 0) - Number(stockOf(b) === 0));

/** Dot colours for the colour names typed in the admin panel. A name that isn't here is shown as a word. */
export const DOTS: Record<string, string> = {
  black: "#1c1b1f", white: "#ffffff", grey: "#8d9096", gray: "#8d9096", charcoal: "#3f4247", silver: "#c3c7cc",
  red: "#c62f3b", maroon: "#6d1f2f", burgundy: "#6d1f2f", pink: "#ea9ab2", orange: "#e67e36", peach: "#f4b795",
  yellow: "#efc93d", mustard: "#c9962c", gold: "#c9a24b", green: "#3f7d54", olive: "#6f7040", mint: "#a5d6bd",
  teal: "#2b7d7d", blue: "#2f62b5", navy: "#1f2c50", "sky blue": "#8dbde6", purple: "#6c4595", lavender: "#b9a8dc",
  brown: "#6f4a30", camel: "#bf9560", tan: "#caa27a", beige: "#dfcfb3", cream: "#f3ead6", khaki: "#a99b70",
};

const SIZES = ["xxs", "xs", "s", "small", "m", "medium", "l", "large", "xl", "xxl", "2xl", "xxxl", "3xl"];
export const bySize = (a: string, b: string) => {
  const [x, y] = [a, b].map((s) => SIZES.indexOf(s.toLowerCase()));
  return x >= 0 && y >= 0 ? x - y : a.localeCompare(b, "en", { numeric: true });
};

/** The colours and sizes that are in stock, each listed once. */
export function optionsOf(p: Product) {
  const list = (pick: (v: NonNullable<Product["product_variants"]>[number]) => string | null) => {
    const names = (p.product_variants ?? []).flatMap((v) => (v.stock > 0 && pick(v)?.trim()) || []);
    return [...new Map(names.map((n) => [n.toLowerCase(), n])).values()];
  };
  return {
    colors: list((v) => v.color).map((name) => ({ name, dot: DOTS[name.toLowerCase()] ?? null })),
    sizes: list((v) => v.size).sort(bySize),
  };
}
