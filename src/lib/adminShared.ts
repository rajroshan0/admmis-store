/** Admin helpers that work in the browser and on the server. */

export interface TeamMember {
  id: string;
  name: string;
}

const KATHMANDU = 345 * 60_000; // Nepal is always UTC+5:45

/** "2027-01-05" in Nepal, for today or any other moment. */
export const nepalDay = (at: Date | string | number = Date.now()) =>
  new Date(new Date(at).getTime() + KATHMANDU).toISOString().slice(0, 10);

/** The moment a Nepal day begins. `back` counts days before today. */
export const nepalDayStart = (back = 0) =>
  new Date(Date.parse(`${nepalDay()}T00:00:00Z`) - KATHMANDU - back * 86_400_000);

export const showDate = (at: string, withTime = false) =>
  new Date(at).toLocaleString("en-GB", {
    timeZone: "Asia/Kathmandu",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime && { hour: "2-digit", minute: "2-digit" }),
  });

export const nameOf = (team: TeamMember[], id: string | null | undefined) =>
  team.find((m) => m.id === id)?.name ?? "Someone";

export const variantName = (v: { size: string | null; color: string | null }) =>
  [v.size, v.color].filter(Boolean).join(" · ") || "One size";

/** A plain sentence for a failed save. */
export function saveError(error: { code?: string; message?: string }) {
  if (/image_colors|set_front_page/.test(error.message ?? "")) return "This part needs the new database file first (017_colour_photos_front_page.sql).";
  if (error.code === "PGRST205" || error.code === "42P01" || error.code === "PGRST204" || error.code === "42703") {
    return "This part needs the new database files first (006_admin_area.sql and 007_favourites_reviews.sql).";
  }
  return `Could not save: ${error.message ?? "unknown error"}`;
}

interface SaleLike {
  status: string;
  payment_method: string;
  payment_status: string;
}
/** Counts as a sale: not cancelled, not refunded, and not an eSewa order that was never paid. */
export const isSale = (o: SaleLike) =>
  o.status !== "cancelled" && o.payment_status !== "refunded" && (o.payment_method !== "esewa" || o.payment_status === "paid");
