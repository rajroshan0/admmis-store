import type { Lang } from "@/shared/types";

/** The shop people can visit. Change the address, hours, phone or map pin here. */
export const shop = {
  mapsName: "ADMMIS FASHION",
  /** Tax number, shown in the terms of service. */
  pan: "625005676",
  phone: "+9779807618283",
  phoneShown: "+977 980-7618283",
  email: "admmis.org@gmail.com",
  lat: 26.7303232,
  lng: 85.9272043,
  /** The shop's own entry on Google Maps, from its link. */
  placeId: "0x39ec41deb0cac79b:0x49af12c6f6e40e45",
  opens: "08:00",
  closes: "20:00",
  en: { address: "Janaki Chowk, near Janaki Temple, Janakpur", walk: "4 minutes’ walk (300 m) from Janaki Temple", hours: "8:00 am – 8:00 pm" },
  ne: { address: "जानकी चोक, जानकी मन्दिर नजिक, जनकपुर", walk: "जानकी मन्दिरबाट ४ मिनेट पैदल (३०० मिटर)", hours: "बिहान ८:०० – बेलुका ८:००" },
};

/** The shop's own pages, shown as icons in the footer. One left empty is not shown. */
export const social = {
  facebook: "https://www.facebook.com/admmis.fashion111/",
  instagram: "https://www.instagram.com/admmis.org2026/",
  tiktok: "https://www.tiktok.com/@admmis.fashion",
  youtube: "https://www.youtube.com/@hritikraj1725",
  whatsapp: "",
};

/** Opens the shop's Google listing, with its photos and reviews. */
export const shopUrl = `https://www.google.com/maps/place/${encodeURIComponent(shop.mapsName).replace(/%20/g, "+")}/@${shop.lat},${shop.lng},17z/data=!4m6!3m5!1s${shop.placeId}!8m2!3d${shop.lat}!4d${shop.lng}`;

export const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${shop.lat},${shop.lng}`;

/** Google's free map for web pages, with the walk from Janaki Temple to the shop. It needs no key. */
export const mapUrl = (lang: Lang) =>
  `https://www.google.com/maps/embed?origin=mfe&pb=!1m6!4m5!3e2!4m1!2sJanaki+Temple,+Janakpur!4m1!2s${encodeURIComponent(shop.mapsName)},+Janakpur!5m1!1s${lang}`;
