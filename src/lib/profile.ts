/** Shared by the profile page, its forms and AI Fashion. */
import type { Style } from "@/lib/aiFashion";
import type { TryOnSubject } from "@/lib/tryon";

export const SHOPPING_FOR = ["male", "female", "both"] as const;
export type ShoppingFor = (typeof SHOPPING_FOR)[number];

export const MAX_ABOUT = 300;
export const USERNAME = /^[a-z0-9][a-z0-9_.]{2,19}$/;
/** Names that could be mistaken for the shop itself. */
const SHOP_NAMES = /^(admin|support|help|official|staff|owner)|admmis/;
export const usernameAllowed = (name: string) => USERNAME.test(name) && !SHOP_NAMES.test(name);

/** Private details the customer can add. Only they can read them. */
export interface ProfileDetails {
  coverPath: string | null;
  coverUrl: string | null;
  username: string;
  about: string;
  birthDate: string;
  styles: Style[];
  shoppingFor: ShoppingFor | null;
  /** May AI Fashion use the styles and who they shop for? */
  personalize: boolean;
}

/** The customer's choices as the starting point in AI Fashion. */
export interface StylePreferences {
  styles: Style[];
  who: TryOnSubject | null;
}
export const WHO: Record<ShoppingFor, TryOnSubject> = { male: "man", female: "woman", both: "couple" };
