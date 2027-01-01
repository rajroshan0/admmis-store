import type { Lang, OrderStatus } from "@/shared/types";

/** Words around notifications, on the website and inside them. */
const copy = {
  en: {
    ask: { title: "Never miss an offer", order: "Know when your order moves", chat: "Know when we answer" },
    about: "We send offers, order news and answers from the shop. You can turn this off at any time.",
    on: "Turn on notifications",
    later: "Not now",
    working: "Please wait…",
    done: "Notifications are on.",
    blocked: "Notifications are blocked for this site. Allow them in your browser's settings for this site, then come back.",
    unsupported: "This browser can't show notifications. Open the shop in Chrome, or in Safari on an iPhone.",
    ios: "On an iPhone: open the shop in Safari, tap Share, then Add to Home Screen. Open the shop from your home screen and turn notifications on there.",
    failed: "That didn't work. Please try again.",
    settings: { title: "Notifications", device: "Notifications on this device", deviceHelp: "Order news and answers from the shop.", offers: "Offers and new clothes", offersHelp: "A message when there is a sale or something new." },
    welcome: { title: "Notifications are on", body: "Thank you! We will tell you about your orders, answers and offers." },
    answer: { title: "The shop answered you", body: "Tap to read the answer." },
    order: {
      confirmed: { title: "Order {n} is confirmed", body: "Thank you! We are getting your clothes ready." },
      shipped: { title: "Order {n} is on the way", body: "Please keep your phone near you. The courier may call." },
      delivered: { title: "Order {n} has arrived", body: "We hope you love it! Tap to write a review." },
      cancelled: { title: "Order {n} is cancelled", body: "Tap to see the order. Questions? Ask us any time." },
    } as Partial<Record<OrderStatus, { title: string; body: string }>>,
    courier: "Courier: {c}",
  },
  ne: {
    ask: { title: "कुनै अफर नछुटाउनुहोस्", order: "अर्डर कहाँ पुग्यो, थाहा पाउनुहोस्", chat: "जवाफ आउनासाथ थाहा पाउनुहोस्" },
    about: "हामी अफर, अर्डरको खबर र पसलको जवाफ पठाउँछौँ। जुनसुकै बेला बन्द गर्न सक्नुहुन्छ।",
    on: "सूचना खोल्नुहोस्",
    later: "अहिले होइन",
    working: "कृपया पर्खनुहोस्…",
    done: "सूचना खुल्यो।",
    blocked: "यो साइटको सूचना रोकिएको छ। ब्राउजरको सेटिङमा गएर यो साइटलाई अनुमति दिनुहोस्, अनि फर्कनुहोस्।",
    unsupported: "यो ब्राउजरमा सूचना देखिँदैन। पसललाई Chrome मा, वा iPhone मा Safari बाट खोल्नुहोस्।",
    ios: "iPhone मा: पसललाई Safari मा खोल्नुहोस्, Share थिच्नुहोस्, अनि Add to Home Screen छान्नुहोस्। त्यसपछि होम स्क्रिनबाट पसल खोलेर सूचना खोल्नुहोस्।",
    failed: "काम भएन। फेरि प्रयास गर्नुहोस्।",
    settings: { title: "सूचना", device: "यो फोन वा कम्प्युटरमा सूचना", deviceHelp: "अर्डरको खबर र पसलको जवाफ।", offers: "अफर र नयाँ कपडा", offersHelp: "सेल वा नयाँ सामान आउँदा एउटा सन्देश।" },
    welcome: { title: "सूचना खुल्यो", body: "धन्यवाद! अर्डर, जवाफ र अफरको खबर हामी यहाँ दिनेछौँ।" },
    answer: { title: "पसलले जवाफ दियो", body: "जवाफ पढ्न थिच्नुहोस्।" },
    order: {
      confirmed: { title: "अर्डर {n} पक्का भयो", body: "धन्यवाद! हामी तपाईंको सामान तयार गर्दैछौँ।" },
      shipped: { title: "अर्डर {n} बाटोमा छ", body: "फोन नजिकै राख्नुहोला, कुरियरले फोन गर्न सक्छ।" },
      delivered: { title: "अर्डर {n} आइपुग्यो", body: "मन परोस् भन्ने आशा छ! समीक्षा लेख्न थिच्नुहोस्।" },
      cancelled: { title: "अर्डर {n} रद्द भयो", body: "अर्डर हेर्न थिच्नुहोस्। केही सोध्नु छ भने हामीलाई लेख्नुहोस्।" },
    } as Partial<Record<OrderStatus, { title: string; body: string }>>,
    courier: "कुरियर: {c}",
  },
};

export type PushCopy = (typeof copy)["en"];
export const pushCopy = (lang: Lang): PushCopy => copy[lang];
