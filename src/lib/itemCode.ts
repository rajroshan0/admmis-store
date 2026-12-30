/** The columns added by supabase/migrations/011_item_codes.sql, with the product they belong to. */
export interface LabelItem {
  id: string;
  code: string;
  size: string | null;
  color: string | null;
  stock: number;
  /** The price on the last printed label. */
  label_price: number | null;
}

/** What the QR code holds. The price is not in it, so a label's code never goes out of date. */
export const labelLink = (siteUrl: string, code: string) => `${siteUrl}/s/${code}`;

/** Finds the item code in a scanned link or in what somebody typed: "A1042", "a 1042", "1042". */
export function readCode(text: string | null | undefined): string | null {
  const value = (text ?? "").trim().slice(0, 300);
  const found = /\/s\/(a\d{4,9})\/?(?:[?#].*)?$/i.exec(value) ?? /^(a?\d{4,9})$/i.exec(value.replace(/[\s-]/g, ""));
  if (!found) return null;
  const code = found[1].toUpperCase();
  return code.startsWith("A") ? code : `A${code}`;
}

/** True when 011_item_codes.sql has not been run yet. */
export const codesMissing = (error: { code?: string } | null) => error?.code === "42703" || error?.code === "PGRST204";
