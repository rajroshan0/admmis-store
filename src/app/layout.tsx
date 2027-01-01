import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/500.css";
import "@fontsource/noto-sans-devanagari/700.css";
import "./globals.css";
import Header, { type HeaderUser } from "@/components/Header";
import Footer from "@/components/Footer";
import { CartProvider } from "@/components/CartProvider";
import { LangProvider } from "@/components/LangProvider";
import PushCard from "@/components/push/PushCard";
import { PushProvider } from "@/components/push/PushProvider";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import { isAiFashionShown } from "@/lib/aiFashionServer";
import { getSessionUser } from "@/lib/auth";
import { getLang } from "@/lib/lang";
import { site } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name} — clothes & everyday essentials`, template: `%s · ${site.name}` },
  description: "Shop clothing, accessories and home essentials online in Nepal. Pay with eSewa or cash on delivery.",
  applicationName: site.name,
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: site.name, statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    siteName: site.name,
    locale: "en_NP",
    title: `${site.name} — clothes & everyday essentials`,
    description: "Shop online in Nepal. Pay with eSewa or cash on delivery.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#120f30",
};

async function loadHeaderUser(): Promise<HeaderUser | null> {
  try {
    const user = await getSessionUser();
    if (!user) return null;
    const supabase = await createClient();
    const [{ data: profile }, { data: staff }, { data: chat }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("shop_staff").select("user_id").eq("user_id", user.id).maybeSingle(),
      supabase.from("shop_chats").select("last_at, last_from_shop, customer_seen_at").eq("user_id", user.id).maybeSingle(),
    ]);
    return { id: user.id, isAdmin: profile?.role === "admin", isStaff: Boolean(staff), avatarPath: profile?.avatar_path ?? null, newAnswer: Boolean(chat?.last_from_shop && Date.parse(chat.last_at) > Date.parse(chat.customer_seen_at)) };
  } catch {
    return null; // Supabase not configured yet, or temporarily unreachable
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [lang, user] = await Promise.all([getLang(), loadHeaderUser()]);

  return (
    // Browser extensions (translators and so on) add their own attributes to <html> before React starts.
    <html lang={lang} suppressHydrationWarning>
      <body>
        <LangProvider lang={lang}>
          <PushProvider userId={user?.id ?? null}>
          <CartProvider>
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
            >
              Skip to content
            </a>
            <Header user={user} storeName={site.name} aiFashion={isAiFashionShown()} />
            <main id="main">{children}</main>
            <Footer lang={lang} />
            <ServiceWorkerRegister />
            <PushCard />
          </CartProvider>
          </PushProvider>
        </LangProvider>
      </body>
    </html>
  );
}
