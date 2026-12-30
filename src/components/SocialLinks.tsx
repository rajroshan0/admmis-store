import { social } from "@/lib/shop";
import { SOCIAL_PATHS } from "@/lib/socialIcons";

const ICONS: Record<keyof typeof social, { name: string; icon: React.ReactNode }> = {
  facebook: { name: "Facebook", icon: <path fill="currentColor" d={SOCIAL_PATHS.facebook} /> },
  instagram: {
    name: "Instagram",
    icon: (
      <g fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="4" y="4" width="16" height="16" rx="4.6" />
        <circle cx="12" cy="12" r="3.7" />
        <circle cx="16.6" cy="7.4" r="1" fill="currentColor" stroke="none" />
      </g>
    ),
  },
  tiktok: { name: "TikTok", icon: <path fill="currentColor" d={SOCIAL_PATHS.tiktok} /> },
  youtube: { name: "YouTube", icon: <path fill="currentColor" fillRule="evenodd" d={SOCIAL_PATHS.youtube} /> },
  whatsapp: {
    name: "WhatsApp",
    icon: (
      <>
        <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d="M4 20l1.2-4.200A8.2 8.2 0 1 1 8.3 19L4 20Z" />
        <path fill="currentColor" d="M9.3 7.900c-.3 0-.7.1-.9.4-.7.7-.8 1.7-.4 2.7 1 2.3 2.8 4 5 4.9 1 .400 2 .200 2.6-.500.3-.300.4-.700.3-1l-1.8-1.100c-.2-.1-.4-.1-.6.100l-.6.700c-1.2-.5-2.1-1.4-2.6-2.500l.6-.600c.2-.2.2-.4.1-.6L10 8.200c-.1-.2-.4-.3-.7-.3Z" />
      </>
    ),
  },
};

/** The shop's social pages. Only the ones with a link in src/lib/shop.ts appear. */
export default function SocialLinks() {
  const shown = (Object.keys(ICONS) as (keyof typeof social)[]).filter((k) => social[k]);
  if (shown.length === 0) return null;
  return (
    <ul className="mt-4 flex flex-wrap gap-2">
      {shown.map((k) => (
        <li key={k}>
          <a
            href={social[k]}
            target="_blank"
            rel="noreferrer"
            aria-label={ICONS[k].name}
            title={ICONS[k].name}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-ink transition hover:bg-ink hover:text-paper"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">{ICONS[k].icon}</svg>
          </a>
        </li>
      ))}
    </ul>
  );
}
