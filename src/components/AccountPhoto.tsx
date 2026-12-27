"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { UserIcon } from "@/components/Icons";
import type { AccountCopy } from "@/lib/accountCopy";
import { resizeImage } from "@/lib/resizeImage";
import { createClient } from "@/lib/supabase/client";

const BUCKET = "profile-images";

/** Round profile photo with add, change and remove. The file is private to the customer. */
export default function AccountPhoto({ userId, path, url, editable, labels }: {
  userId: string;
  path: string | null;
  url: string | null;
  editable: boolean;
  labels: AccountCopy;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(file: File | null) {
    setBusy(true);
    setFailed(false);
    const supabase = createClient();
    const photos = supabase.storage.from(BUCKET);
    try {
      let next: string | null = null;
      if (file) {
        const { blob, ext } = await resizeImage(file, 640);
        next = `${userId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await photos.upload(next, blob, { contentType: blob.type });
        if (error) throw error;
      }
      const { error } = await supabase.from("profiles").update({ avatar_path: next }).eq("id", userId);
      if (error) {
        if (next) await photos.remove([next]);
        throw error;
      }
      if (path) await photos.remove([path]);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-4">
      <span className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sand text-ink-soft" aria-busy={busy}>
        {url ? <Image src={url} alt="" fill unoptimized sizes="6rem" className="object-cover" /> : <UserIcon />}
      </span>
      {editable && (
        <div>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            aria-label={url ? labels.changePhoto : labels.addPhoto}
            onChange={(e) => e.target.files?.[0] && void save(e.target.files[0])}
          />
          <div className="flex flex-wrap items-center gap-x-4">
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? labels.saving : url ? labels.changePhoto : labels.addPhoto}
            </button>
            {path && (
              <button type="button" className="studio-link" disabled={busy} onClick={() => void save(null)}>
                {labels.removePhoto}
              </button>
            )}
          </div>
          {failed && <p role="alert" className="mt-2 text-sm text-brand-dark">{labels.photoError}</p>}
        </div>
      )}
    </div>
  );
}
