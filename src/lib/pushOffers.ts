/** Offers sent from Admin → Notifications. Used by the form and the server. */
export const TITLE_MAX = 50;
export const BODY_MAX = 150;
/** More than this and people turn notifications off. */
export const OFFERS_A_DAY = 3;

export interface SentOffer {
  id: string;
  title: string;
  body: string;
  link: string;
  created_at: string;
  devices: number;
  arrived: number | null;
}
