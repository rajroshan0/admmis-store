import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { shop } from "@/lib/shop";
import { site } from "@/lib/site";

// ⚠️ TEMPLATE TEXT. Have a lawyer in Nepal review and adapt these before you launch.
// Replace the [bracketed] parts with your real business details.

type Page = { title: string; body: string[] };

function pages(): Record<string, Page> {
  const contact = [site.supportEmail, site.supportPhone].filter(Boolean).join(" / ") || "[your contact details]";
  return {
    privacy: {
      title: "Privacy policy",
      body: [
        `${site.name} ("we", "us") respects your privacy. This page explains what we collect and why.`,
        "What we collect: your name, mobile number, email address, delivery address and order history. We use this to create your account, deliver your orders and contact you about them. A profile photo is optional.",
        "Your profile: a cover picture, username, short text about you, date of birth and style choices are optional, and only you can see them on our site. If you allow it in Settings, AI Fashion uses your style choices and who you shop for, never your name, date of birth or address. You can change or remove all of these at any time from your account page.",
        "Location: we ask your phone or browser for your position only when you tap “Tap to detect location”, one time, to fill in your delivery address. A rounded position is sent to OpenStreetMap to find the address, without your name or account. We store only the address you save, never the position, and we never follow where you go. Address data © OpenStreetMap contributors (openstreetmap.org/copyright).",
        "Favourites and reviews: the products you mark with a heart are only visible to you. If you write a review or a comment, your first name, your words and any photos or video you add are public on our site. You can delete them at any time from the product's page.",
        "Try-on photos: if you use try-on with your own photo, we store that photo and the finished picture privately, in your account. Only you can see them on our site, and we never use them in advertising. They stay until you delete them, which you can do at any time from try-on or your account page.",
        "AI Fashion: when you ask the AI stylist something, we keep your question and its answer in your account and send your question to our AI partner, AnyAIGC, and the AI services it uses, which may process it outside Nepal. We don't send your name or contact details with it, so please leave them out of your messages. You can clear your chat at any time. Pictures made there are kept and deleted in the same way as try-on pictures, and are shared only when you share them yourself.",
        "Who makes the try-on picture: when you press the create button, we send your photo and the clothes you picked to our AI partner, AnyAIGC, and the AI services it uses. They may process them outside Nepal and under their own terms. Deleting a photo from our site does not recall a copy already sent to them. If you prefer not to send a photo, use one of our shop models instead.",
        "Chat with the shop: your messages, the photos you send and the photos we send you are kept in your account. Only you and the people who run the shop can read them. The shopkeeper can get your name, your question and your photo in Telegram, and we may email you when there is an answer. Please don't write passwords or card details there.",
        "Notifications: only if you turn them on, we keep an address that your browser gives us for that phone or computer, and use it to send you order news, answers from the shop and offers. They travel through the notification service of your browser’s maker (for example Google, Apple, Mozilla or Microsoft), which cannot read them. You can turn them off at any time under Settings in your account or in your browser.",
        "Payments: online payments are handled by eSewa. We never see or store your eSewa password, MPIN or card details. We only receive a confirmation that a payment succeeded.",
        "Sharing: we share your name, phone number and address with delivery partners only so they can deliver your order. We do not sell your personal information.",
        "Storage and security: your data is stored with our hosting provider (Supabase) and protected with access controls. You can ask us to correct or delete your account data at any time.",
        `Contact: ${contact}.`,
      ],
    },
    terms: {
      title: "Terms of service",
      body: [
        `By placing an order or using try-on with ${site.name} you agree to these terms.`,
        "Prices are in Nepalese Rupees (NPR). We may change prices or stock at any time; the price shown when you place your order is the price you pay.",
        "Orders: an order is confirmed when we accept it. We may cancel an order if an item is unavailable or the details look incorrect; any online payment will be refunded.",
        "Delivery: we deliver across Nepal, usually in 2–5 days. This is an estimate, and remote places can take longer. Please provide a correct address and a phone number that can be reached.",
        "Cash on delivery: please keep the exact amount ready. Repeated refusal of delivery may lead to cash-on-delivery being disabled for your account.",
        "Reviews: only customers whose order was delivered can review a product, and one review per product. Be honest and respectful. Add only photos and videos you made, and only show people who agreed to it. We look at reviews before showing them. We show critical reviews too, and leave out only what is fake, offensive, unlawful or about something else.",
        "Try-on: use only photos of yourself, or of an adult who has agreed to it. Everyone in the photo must be 18 or older. Do not upload nude, offensive or unlawful photos. We may limit or stop try-on for anyone who misuses it.",
        "Try-on pictures are made by AI and are only a preview. The real fit, size, colour and details can differ, so please check the product photos and size before you order.",
        `Our shop: ${shop.en.address}. Open ${shop.en.hours}.`,
        `PAN No: ${shop.pan}`,
        `Contact: ${contact}.`,
      ],
    },
    returns: {
      title: "Returns & exchange",
      body: [
        "You can return or exchange clothes bought on our website and in our shop.",
        "Bought online: contact us within 3 days of delivery with your order number and a photo of the item.",
        `Bought in our shop: bring the item and your bill within 3 days to ${shop.en.address}, ${shop.en.hours}. The bill on your phone is fine.`,
        "Exchange: you can take another size, colour or item that is in stock. If the price is different, you pay the difference or we give it back.",
        "Eligible items: unused, unwashed items with original tags and packaging. Items that arrive damaged or incorrect are always eligible.",
        "How it works: we will arrange an exchange or refund once we have received and checked the item. Refunds for eSewa payments go back to the original eSewa account; cash-on-delivery refunds are sent to a wallet or bank account of your choice. For items bought in our shop, we give the money back in the shop.",
        "Not eligible: innerwear, items made to order, and items damaged after delivery.",
        `Contact: ${contact}.`,
      ],
    },
  };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = pages()[slug];
  return { title: page?.title ?? "Not found" };
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = pages()[slug];
  if (!page) notFound();
  return (
    <div className="container-page max-w-2xl py-10 sm:py-16">
      <h1 className="text-3xl font-semibold sm:text-4xl">{page.title}</h1>
      <div className="mt-6 space-y-4 leading-relaxed text-ink-soft">
        {page.body.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    </div>
  );
}
