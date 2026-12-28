/** The ready-made choices when adding a product. */
import { bySize } from "@/lib/card";

export const SIZE_SETS = [
  { key: "letters", label: "S, M, L", sizes: ["XS", "S", "M", "L", "XL", "XXL", "3XL", "Free size"] },
  { key: "waist", label: "Waist", sizes: ["26", "28", "30", "32", "34", "36", "38", "40"] },
  { key: "kids", label: "Kids", sizes: ["0-1 Y", "1-2 Y", "2-3 Y", "3-4 Y", "5-6 Y", "7-8 Y", "9-10 Y", "11-12 Y"] },
  { key: "shoes", label: "Shoes", sizes: ["36", "37", "38", "39", "40", "41", "42", "43"] },
] as const;
export const COLORS = ["Black", "White", "Red", "Blue", "Green", "Pink", "Grey", "Brown"];
export const PIECES = [1, 2, 3, 5, 10, 15, 20, 50];

export interface VariantRow {
  id?: string;
  size: string;
  color: string;
  stock: string;
}

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Each word once, whatever its capitals, in the order given. */
export const unique = (words: string[]) =>
  words.map((w) => w.trim()).filter((w, i, all) => w && all.findIndex((x) => same(x, w)) === i);

export const sizesIn = (rows: VariantRow[]) => unique(rows.map((r) => r.size)).sort(bySize);
export const colorsIn = (rows: VariantRow[]) => unique(rows.map((r) => r.color));

/**
 * Switches one size or colour on or off. Switching on adds it for every size or colour already chosen.
 * Rows that stay keep their stock.
 */
export function toggleOption(rows: VariantRow[], field: "size" | "color", value: string): VariantRow[] {
  const other = field === "size" ? "color" : "size";
  if (rows.some((r) => same(r[field], value))) {
    const left = rows.filter((r) => !same(r[field], value));
    // The last size goes but there are colours: keep one row for each colour.
    return left.length > 0 || rows.every((r) => !r[other].trim()) ? left : rows.map((r) => ({ ...r, [field]: "" }));
  }
  // Rows without a size (or colour) yet simply take this one.
  if (rows.length > 0 && rows.every((r) => !r[field].trim())) return rows.map((r) => ({ ...r, [field]: value }));
  const others = rows.length > 0 ? unique(rows.map((r) => r[other])) : [];
  return [...rows, ...(others.length > 0 ? others : [""]).map((o) => ({ size: "", color: "", stock: "", [field]: value, [other]: o }))];
}
