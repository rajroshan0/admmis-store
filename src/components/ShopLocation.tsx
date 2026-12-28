import { directionsUrl, mapUrl, shop } from "@/lib/shop";
import { absoluteUrl, site } from "@/lib/site";
import type { Lang } from "@/shared/types";

const COPY = {
  en: { title: "Visit our shop", hours: "Open", directions: "Get directions", call: "Call us", map: "Map of the walk from Janaki Temple to our shop" },
  ne: { title: "हाम्रो पसलमा आउनुहोस्", hours: "खुला समय", directions: "बाटो हेर्नुहोस्", call: "फोन गर्नुहोस्", map: "जानकी मन्दिरबाट हाम्रो पसलसम्मको बाटोको नक्सा" },
};

/** Where the shop is, at the end of the home page. The map loads only when someone scrolls near it. */
export default function ShopLocation({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  const info = shop[lang];
  const forGoogle = {
    "@context": "https://schema.org",
    "@type": "ClothingStore",
    name: site.name,
    url: absoluteUrl("/"),
    telephone: shop.phone,
    email: shop.email,
    address: { "@type": "PostalAddress", streetAddress: "Janaki Chowk, near Janaki Temple", addressLocality: "Janakpur", addressCountry: "NP" },
    geo: { "@type": "GeoCoordinates", latitude: shop.lat, longitude: shop.lng },
  };
  return (
    <section id="shop-location" className="container-page mt-16 scroll-mt-24 sm:mt-24">
      <div className="card grid overflow-hidden md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="p-4 sm:px-6">
          <h2 className="text-xl font-bold sm:text-2xl">{c.title}</h2>
          <p className="mt-1.5 text-sm font-medium">{info.address}</p>
          <p className="text-sm text-ink-soft">{info.walk}</p>
          <p className="text-sm text-ink-soft">{c.hours}: {info.hours}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={directionsUrl} target="_blank" rel="noreferrer" className="btn-primary !px-4">{c.directions}</a>
            <a href={`tel:${shop.phone}`} aria-label={`${c.call}: ${shop.phoneShown}`} className="btn-ghost !px-4">{shop.phoneShown}</a>
          </div>
        </div>
        <iframe
          src={mapUrl(lang)}
          title={c.map}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="h-40 w-full border-0 bg-sand md:h-full"
        />
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(forGoogle) }} />
    </section>
  );
}
