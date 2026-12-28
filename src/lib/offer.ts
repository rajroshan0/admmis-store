/**
 * The offer shown in the home-page hero, the sticker and the scrolling strip.
 * Edit this file to change the campaign, then redeploy.
 *
 * NOTE: this is advertising text only. Real discounts come from each product's
 * "old price" (compare_at_price) in the admin panel; the shop does not apply
 * a site-wide discount automatically.
 */
export const offer = {
  /** Set to false to hide the offer sticker and strip completely. */
  active: true,
  /** Big number on the sticker, e.g. 25 -> "25%". */
  percent: 25,
  title: {
    en: "New Year offer",
    ne: "नयाँ वर्ष अफर",
  },
  /** Short line used in the scrolling strip. */
  strip: {
    en: "New Year discount: up to 25% off",
    ne: "नयाँ वर्ष छुट: २५% सम्म",
  },
  /** Shown in the strip and banner. It must also exist in Admin → Promo codes, or the checkout refuses it. "" hides it. */
  code: "ADMMIS2027",
  /** The snowy strip's words. */
  sale: {
    en: "New Year Sale",
    ne: "नयाँ वर्ष सेल",
    offEn: "up to 25% off",
    offNe: "२५% सम्म छुट",
  },
  /**
   * The clock in the snowy strip, in Nepal time. It hides itself when the time has passed.
   * For the end of the sale, put that day in "to" and change the words to "ends in" / "सकिन बाँकी".
   */
  countdown: {
    to: "2027-01-01T00:00:00+05:45",
    en: "2027 starts in",
    ne: "२०२७ आउन बाँकी",
  },
  /** Falling snow and the bears, with this year on the sign. Set to "" when winter is over. */
  snowYear: "2027",
  /** Where the hero button goes. */
  href: "/shop",
};

/** Hero photo: drop a file with one of these names into /public/images. */
export const HERO_IMAGE_NAMES = ["hero-model.jpg", "hero-model.jpeg", "hero-model.webp", "hero-model.png"];
