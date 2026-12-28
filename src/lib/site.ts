import { shop } from "@/lib/shop";

// Store identity. Override with env vars, or edit the defaults here.
export const site = {
  name: process.env.NEXT_PUBLIC_STORE_NAME || "Admmis.fashion",
  /** The parent company this shop belongs to. */
  company: process.env.NEXT_PUBLIC_COMPANY_NAME || "ADMMIS",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, ""),
  supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || shop.phone,
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || shop.email,
  /** Direct link to the Android .apk (EAS build link, GitHub release or Supabase Storage). Empty = "coming soon". */
  apkUrl: process.env.NEXT_PUBLIC_APK_URL || "",
};

export function absoluteUrl(path: string): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}
