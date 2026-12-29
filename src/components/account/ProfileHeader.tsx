"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, type RefObject } from "react";
import { saveDetails, saveProfile } from "@/components/account/useSave";
import { UserIcon } from "@/components/Icons";
import type { AccountCopy } from "@/lib/accountCopy";
import type { ProfileCopy } from "@/lib/profileCopy";
import { resizeImage } from "@/lib/resizeImage";
import { createClient } from "@/lib/supabase/client";

interface Picture {
  path: string | null;
  url: string | null;
}

/** Cover, photo, name and "about me". Both pictures are private to the customer. */
export default function ProfileHeader({ userId, name, username, about, since, photo, cover, labels, text }: {
  userId: string;
  name: string;
  username: string;
  about: string;
  since: string;
  photo: Picture;
  /** Null when the database can't store a cover yet. */
  cover: Picture | null;
  labels: AccountCopy;
  text: ProfileCopy;
}) {
  const router = useRouter();
  const photoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"photo" | "cover" | null>(null);
  const [failed, setFailed] = useState(false);

  async function change(which: "photo" | "cover", file: File | null) {
    const old = (which === "photo" ? photo : cover)?.path;
    const store = (path: string | null) =>
      which === "photo" ? saveProfile(userId, { avatar_path: path }) : saveDetails(userId, { cover_path: path });
    const files = createClient().storage.from("profile-images");
    setBusy(which);
    setFailed(false);
    try {
      let next: string | null = null;
      if (file) {
        // Making the picture smaller also removes the place and time that phones hide inside photos.
        const { blob, ext } = await resizeImage(file, which === "photo" ? 640 : 1600);
        next = `${userId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await files.upload(next, blob, { contentType: blob.type });
        if (error) throw error;
      }
      const error = await store(next);
      if (error) {
        if (next) await files.remove([next]);
        throw error;
      }
      if (old) await files.remove([old]);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  const input = (which: "photo" | "cover", ref: RefObject<HTMLInputElement | null>, label: string) => (
    <input
      ref={ref}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      className="hidden"
      aria-label={label}
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void change(which, file);
      }}
    />
  );
  const photoLabel = photo.url ? labels.changePhoto : labels.addPhoto;
  const coverLabel = cover?.url ? text.changeCover : text.addCover;
  const small = "btn-ghost !min-h-[44px] !px-4 bg-white";

  return (
    <header className="card overflow-hidden">
      <div className="profile-cover relative h-36 sm:h-52 lg:h-60" aria-busy={busy === "cover"}>
        {cover?.url && <Image src={cover.url} alt="" fill unoptimized priority sizes="72rem" className="object-cover" />}
        {cover && (
          <div className="absolute right-3 top-3 flex gap-2">
            {input("cover", coverInput, coverLabel)}
            {cover.path && (
              <button type="button" className={small} disabled={!!busy} aria-label={text.removeCover} onClick={() => void change("cover", null)}>
                {labels.removePhoto}
              </button>
            )}
            <button type="button" className={small} disabled={!!busy} onClick={() => coverInput.current?.click()}>
              {busy === "cover" ? labels.saving : coverLabel}
            </button>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-x-6 gap-y-3 px-5 pb-6 sm:flex-row sm:px-8">
        <div className="relative z-10 -mt-14 flex shrink-0 items-end gap-3 sm:flex-col sm:items-center sm:gap-1">
          <span className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-sand text-ink-soft shadow-card sm:h-32 sm:w-32" aria-busy={busy === "photo"}>
            {photo.url ? <Image src={photo.url} alt="" fill unoptimized sizes="8rem" className="object-cover" /> : <UserIcon width={40} height={40} />}
          </span>
          {input("photo", photoInput, photoLabel)}
          <div className="flex gap-3">
            <button type="button" className="studio-link !text-sm" disabled={!!busy} onClick={() => photoInput.current?.click()}>
              {busy === "photo" ? labels.saving : photoLabel}
            </button>
            {photo.path && (
              <button type="button" className="studio-link !text-sm" disabled={!!busy} aria-label={`${labels.removePhoto}: ${labels.changePhoto}`} onClick={() => void change("photo", null)}>
                {labels.removePhoto}
              </button>
            )}
          </div>
        </div>
        <div className="min-w-0 sm:pt-5">
          <h1 className="text-balance text-3xl font-bold [overflow-wrap:anywhere]">{name || labels.helloNoName}</h1>
          <p className="mt-0.5 text-sm text-ink-soft">{[username && `@${username}`, since].filter(Boolean).join(" · ")}</p>
          {about && <p className="mt-2 max-w-2xl whitespace-pre-line [overflow-wrap:anywhere]">{about}</p>}
          {failed && <p role="alert" className="mt-2 text-sm font-medium text-brand-dark">{labels.photoError}</p>}
        </div>
      </div>
    </header>
  );
}
