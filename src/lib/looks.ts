import type { Lang } from "@/shared/types";

export interface Garment {
  /** The last part of the product's web address. The garment is hidden if the shop has no such product. */
  slug: string;
  /** Transparent cut-out that hangs on the rail. */
  rail: string;
  /** Size on the rail, in rem. */
  width: number;
  height: number;
  /** True when the cut-out already shows its own hanger. */
  ownHanger?: boolean;
  /** 1024x1536 transparent image of that category's model wearing it (woman or man). Leave out if there isn't one yet. */
  worn?: string;
}

/** Landing-page clothes rail, left to right. Images live in /public/images/studio. */
export const GARMENTS: Garment[] = [
  {
    slug: "brown-knit-two-piece-co-ord-set-ny2t",
    rail: "/images/studio/rail/brown-knit.webp",
    width: 9,
    height: 5.95,
    worn: "/images/studio/worn/woman-brown-knit.webp",
  },
  {
    slug: "women-s-winter-coat-ml8r",
    rail: "/images/studio/rail/winter-coat.webp",
    width: 6.9,
    height: 12,
    worn: "/images/studio/worn/woman-winter-coat.webp",
  },
  { slug: "hoodie-fg9t", rail: "/images/studio/rail/hoodie.webp", width: 8.9, height: 11.15, ownHanger: true },
];

export const EVERYDAY_IMAGE = "/images/studio/models/woman.webp";
export const HIM_IMAGE = "/images/studio/models/man.webp";
export const STUDIO_IMAGE = "/images/studio/background-janaki-mandir.webp";
/** The same showroom cut to the 3:4 shape of a try-on picture. Remake it if STUDIO_IMAGE changes (see docs). */
export const STUDIO_TRYON_IMAGE = "/images/studio/background-tryon.webp";

const copy = {
  en: {
    rail: "Take a piece off the rail",
    empty: "New pieces are on the way.",
    everyday: "Tee and jeans",
    everydayHint: "Pick something from the rail.",
    views: "Who are you shopping for?",
    woman: "Women",
    man: "Men",
    couple: "Couple",
    tryOn: "Try on",
    close: "Close",
    hangBack: "Hang it back",
    notWorn: "Press Try on to see it worn",
    view: "View product",
    soldOut: "Sold out",
    note: "AI styling preview. Check the product photos for the exact look.",
    shopWomen: "Shop women",
    shopMen: "Shop men",
    model: "Model wearing: {name}",
    her: "Model in a white t-shirt and jeans",
    him: "Model in a charcoal t-shirt and jeans",
  },
  ne: {
    rail: "रेलबाट पहिरन छान्नुहोस्",
    everyday: "टिसर्ट र जिन्स",
    everydayHint: "रेलबाट पहिरन छान्नुहोस्।",
    empty: "नयाँ पहिरन आउँदैछ।",
    views: "कसका लागि किन्दै हुनुहुन्छ?",
    woman: "महिला",
    man: "पुरुष",
    couple: "जोडी",
    tryOn: "लगाएर हेर्नुहोस्",
    close: "बन्द गर्नुहोस्",
    hangBack: "फेरि झुन्ड्याउनुहोस्",
    notWorn: "हेर्न “लगाएर हेर्नुहोस्” थिच्नुहोस्",
    view: "सामान हेर्नुहोस्",
    soldOut: "स्टक सकियो",
    note: "AI बाट बनाइएको झलक। वास्तविक रूपका लागि सामानको फोटो हेर्नुहोस्।",
    shopWomen: "महिलाका पहिरन",
    shopMen: "पुरुषका पहिरन",
    model: "मोडलको पहिरन: {name}",
    her: "सेतो टिसर्ट र जिन्समा मोडल",
    him: "टिसर्ट र जिन्समा मोडल",
  },
};

export type StudioCopy = (typeof copy)["en"];
export const studioCopy = (lang: Lang): StudioCopy => copy[lang];
