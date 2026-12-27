"use client";

import Image from "next/image";
import Link from "next/link";
import { TRYON_API, useTryOn } from "@/components/useTryOn";
import type { AccountCopy } from "@/lib/accountCopy";
import { productHref } from "@/lib/tryon";
import type { TryOnCopy } from "@/lib/tryonCopy";

/** The customer's private try-on pictures. */
export default function AccountLooks({ labels, text }: { labels: AccountCopy; text: TryOnCopy }) {
  const { account, busy, error, removeLook } = useTryOn(true, text);
  const looks = account?.looks.filter((l) => l.imageUrl) ?? [];

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-x-4">
        <h2 className="text-2xl font-semibold">{labels.looks}</h2>
        <Link href="/?try=woman" className="studio-link text-brand-dark">{labels.tryOn}</Link>
      </div>
      <p className="text-sm text-ink-soft">
        {account ? (looks.length > 0 ? labels.looksPrivate : labels.noLooks) : !error && text.loading}
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-brand-dark">{error}</p>}
      {looks.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {looks.map((look) => {
            const name = look.items.map((i) => i.name).join(", ");
            return (
              <li key={look.id}>
                <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-sand">
                  <Image src={look.imageUrl!} alt={text.result.replace("{name}", name)} fill unoptimized className="object-contain" />
                </div>
                {look.items.map((i) => (
                  <Link key={i.slug} href={productHref(i.slug, i.color)} className="mt-2 line-clamp-1 block text-sm font-medium hover:text-brand">
                    {i.name}
                  </Link>
                ))}
                <p className="flex gap-4">
                  <a href={`${TRYON_API}/${look.id}/download`} className="studio-link">{text.download}</a>
                  <button type="button" disabled={!!busy} aria-label={`${text.delete}: ${name}`} onClick={() => void removeLook(look.id)} className="studio-link">
                    {text.delete}
                  </button>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
