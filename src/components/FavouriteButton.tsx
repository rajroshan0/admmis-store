"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HeartIcon } from "@/components/Icons";
import { useLang } from "@/components/LangProvider";
import { toggleFavourite, useFavourites } from "@/lib/favourites";
import { reviewsCopy } from "@/lib/reviewsCopy";

/** The heart. Visitors who aren't logged in go to the login page and come back. */
export default function FavouriteButton({ productId, name, wide = false }: { productId: string; name: string; wide?: boolean }) {
  const { lang } = useLang();
  const labels = reviewsCopy(lang);
  const { userId, ids } = useFavourites();
  const router = useRouter();
  const pathname = usePathname();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setFailed(false), 4000);
    return () => clearTimeout(timer);
  }, [failed]);
  const on = ids.has(productId);
  const label = on ? labels.removeFavourite : labels.addFavourite;

  async function onClick() {
    if (!userId) return router.push(`/login?next=${encodeURIComponent(pathname)}`);
    setFailed(!(await toggleFavourite(productId)));
  }

  return wide ? (
    <>
      <button type="button" aria-pressed={on} onClick={onClick} className="btn-ghost mt-3 w-full">
        <HeartIcon filled={on} width={20} height={20} className={on ? "text-brand" : ""} /> {label}
      </button>
      {failed && <p role="alert" className="mt-2 text-sm text-brand-dark">{labels.error}</p>}
    </>
  ) : (
    <>
      <button type="button" aria-pressed={on} aria-label={`${label}: ${name}`} onClick={onClick} className="absolute right-0 top-0 z-10 flex h-14 w-14 items-center justify-center">
        <span className={`flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white shadow-card transition hover:text-brand ${on ? "text-brand" : "text-ink"}`}>
          <HeartIcon filled={on} width={22} height={22} />
        </span>
      </button>
      {failed && <p role="alert" className="absolute inset-x-2 top-14 z-10 rounded-lg bg-white px-3 py-2 text-xs font-medium text-brand-dark shadow-card">{labels.error}</p>}
    </>
  );
}
