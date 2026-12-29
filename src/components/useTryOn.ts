"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { resizeImage } from "@/lib/resizeImage";
import type { PhotoSlot, TryOnItem, TryOnSubject } from "@/lib/tryon";
import type { TryOnCopy } from "@/lib/tryonCopy";

export interface Look {
  id: string;
  items: TryOnItem[];
  status: string;
  imageUrl: string | null;
  liked?: boolean;
}
interface Account {
  photos: Partial<Record<PhotoSlot, string | null>>;
  looks: Look[];
  remaining: number;
  limit: number;
}
export interface TryOnRequest {
  subject: TryOnSubject;
  ownPhoto: boolean;
  consent: boolean;
  items: { productId: string; color: string }[];
}

export const TRYON_API = "/api/personal-tryon";

/** Calls the try-on API; failures throw an Error whose message is the API's error code. */
async function call<T>(path = "", init?: RequestInit): Promise<T> {
  const res = await fetch(TRYON_API + path, { cache: "no-store", ...init });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String(body.error ?? "other"));
  return body as T;
}

/** The signed-in customer's photos, pictures and daily allowance. Loads once `active` is true. AI Fashion has its own allowance. */
export function useTryOn(active: boolean, labels: TryOnCopy, source: "studio" | "ai_fashion" = "studio") {
  const [account, setAccount] = useState<Account | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [busy, setBusy] = useState<"" | "photo" | "picture">("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Look | null>(null);
  const alive = useRef(true);

  const fail = useCallback((reason: unknown, fallback = "other") => {
    const code = reason instanceof Error ? reason.message : "";
    if (code === "not_authenticated") setSignedOut(true);
    else setError(labels.errors[code] ?? labels.errors[fallback]);
  }, [labels]);

  const refresh = useCallback(async () => {
    const next = await call<Account>(`?source=${source}`);
    if (alive.current) setAccount(next);
  }, [source]);

  useEffect(() => {
    alive.current = true;
    if (active) refresh().catch((reason) => fail(reason, "load"));
    return () => {
      alive.current = false;
    };
  }, [active, refresh, fail]);

  async function change(work: () => Promise<unknown>, fallback: string) {
    setBusy("photo");
    setError("");
    try {
      await work();
      await refresh();
      return true;
    } catch (reason) {
      fail(reason, fallback);
      return false;
    } finally {
      setBusy("");
    }
  }

  const uploadPhoto = (slot: PhotoSlot, file: File) =>
    change(async () => {
      const { blob, ext } = await resizeImage(file);
      const form = new FormData();
      form.set("slot", slot);
      form.set("photo", new File([blob], `photo.${ext}`, { type: blob.type }));
      await call("/photos", { method: "POST", body: form });
    }, "photo");

  const removePhoto = (slot: PhotoSlot) => change(() => call(`/photos?slot=${slot}`, { method: "DELETE" }), "delete");

  const removeLook = (id: string) =>
    change(async () => {
      await call(`/${id}`, { method: "DELETE" });
      setResult(null);
    }, "delete");

  async function create(request: TryOnRequest) {
    setBusy("picture");
    setError("");
    setResult(null);
    try {
      const { jobId } = await call<{ jobId: string }>("", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...request, source, idempotencyKey: crypto.randomUUID() }),
      });
      for (let i = 0; i < 120 && alive.current; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        const job = await call<Omit<Look, "id"> & { failureCode: string | null }>(`/${jobId}`);
        if (job.status === "failed") throw new Error(job.failureCode ?? "other");
        if (job.status === "succeeded" && job.imageUrl) {
          setResult({ ...job, id: jobId });
          await refresh();
          return;
        }
      }
      throw new Error("slow");
    } catch (reason) {
      if (!alive.current) return;
      fail(reason);
      refresh().catch(() => undefined);
    } finally {
      if (alive.current) setBusy("");
    }
  }

  /** Puts the models or photos back on show. */
  const clear = () => {
    setResult(null);
    setError("");
  };

  return { account, signedOut, busy, error, result, setResult, uploadPhoto, removePhoto, removeLook, create, clear };
}
