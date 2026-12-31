"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cardWearer, modelsFor, photoStatus, placeOf, sourcePhotos, type AiPhoto, type PhotoKind } from "@/lib/aiPhotos";
import { saveError } from "@/lib/adminShared";
import { photoOf, type PhotoColors } from "@/lib/colorPhotos";
import { promptToCopy } from "@/lib/photoPrompts";
import { resizeImage } from "@/lib/resizeImage";
import { createClient } from "@/lib/supabase/client";
import { wearerOf, type Wearer } from "@/lib/tryon";

export interface Photos {
  images: string[];
  worn: string | null;
  rail: string | null;
  /** Photo address → the colour it shows. */
  tags: PhotoColors;
}
type Change = (update: (now: Photos) => Photos) => void;

interface Place {
  key: string;
  kind: PhotoKind;
  wearer: Wearer | null;
  title: string;
  hint: string;
}

/** What went wrong, in words that say what to do next. */
function reason(code: string | null) {
  if (code === "backdrop" || code === "not_full_body") return "The AI picture couldn't be cut out. Try again.";
  if (code === "provider_http_401" || code === "provider_http_403") return "The AI company refused the key. Check ANYAIGC_API_KEY.";
  if (code === "provider_http_402" || code === "provider_http_429") return "The AI balance or speed limit was reached. Check your anyaigc balance.";
  if (code?.startsWith("product_image")) return "The product's own photo could not be read.";
  return "The AI photo could not be made. Try again.";
}

const PICTURES = "image/jpeg,image/png,image/webp";

async function upload(file: File, folder: string) {
  const { blob, ext } = await resizeImage(file, 1400, 0.82);
  const path = `${folder}${crypto.randomUUID()}.${ext}`;
  const bucket = createClient().storage.from("product-images");
  const { error } = await bucket.upload(path, blob, { contentType: blob.type, cacheControl: "31536000" });
  if (error) throw new Error(error.message);
  return bucket.getPublicUrl(path).data.publicUrl;
}

/** One box for every place a product's picture is used. Each takes your own picture or one made by AI. */
export default function PhotoPlaces({ photos, onChange, category, colors, productId, needProduct, ready, onBusy }: {
  photos: Photos;
  onChange: Change;
  category: string | null;
  colors: string[];
  productId: string | null;
  /** Saves a new product as hidden, because AI photos belong to a product. Gives its id, or null if that failed. */
  needProduct: () => Promise<string | null>;
  /** The AI key is set. */
  ready: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const landing = wearerOf(category);
  const models = modelsFor(category);
  const places: Place[] = [
    ...models.map((m): Place => ({ key: placeOf("card", m), kind: "card", wearer: m, title: `Card, worn by the ${m}`, hint: "Shop cards and the product page" })),
    ...(landing
      ? [
          { key: "worn", kind: "worn", wearer: landing, title: `Landing page, worn by the ${landing}`, hint: "Head to shoes. Best on a see-through or green background" } satisfies Place,
          { key: "rail", kind: "rail", wearer: null, title: "Landing page, on the rail", hint: "The garment alone. Best on a see-through or green background" } satisfies Place,
        ]
      : []),
  ];

  const [chosen, setChosen] = useState("");
  const color = colors.includes(chosen) ? chosen : colors[0] ?? "";
  const [jobs, setJobs] = useState<AiPhoto[]>([]);
  const [busy, setBusy] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");
  const starting = useRef(false);

  const source = sourcePhotos(photos.images);
  const products = photos.images.filter((url) => !cardWearer(url));
  const working = jobs.some((j) => photoStatus(j) === "working");

  const load = useCallback(async (id: string) => {
    const { data } = await createClient().from("ai_photos").select("*").eq("product_id", id).order("created_at", { ascending: false }).limit(60);
    if (data) setJobs(data as AiPhoto[]);
  }, []);
  useEffect(() => { if (productId) void load(productId); }, [productId, load]);
  useEffect(() => {
    if (!working || !productId) return;
    const timer = setInterval(() => void load(productId), 4000);
    return () => clearInterval(timer);
  }, [working, productId, load]);
  useEffect(() => onBusy(busy.length > 0), [busy, onBusy]);

  const fail = (key: string, text: string) => setErrors((now) => ({ ...now, [key]: text }));
  async function during(key: string, work: () => Promise<void>) {
    fail(key, "");
    setBusy((now) => [...now, key]);
    try {
      await work();
    } catch (e) {
      fail(key, e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy((now) => now.filter((k) => k !== key));
    }
  }

  const current = (place: Place) =>
    place.kind === "card" ? photos.images.find((url) => cardWearer(url) === place.wearer) ?? null : photos[place.kind];

  function put(place: Place, url: string | null, shows: string | null = null) {
    onChange((now) => {
      if (place.kind !== "card") return { ...now, [place.kind]: url };
      const at = now.images.findIndex((x) => cardWearer(x) === place.wearer);
      const images = now.images.filter((x) => x !== url && cardWearer(x) !== place.wearer);
      if (url) images.splice(at < 0 ? images.length : at, 0, url);
      return { ...now, images, ...(url && shows && { tags: { ...now.tags, [url]: shows } }) };
    });
  }

  const addProducts = (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    void during("product", async () => {
      for (const file of list) {
        const url = await upload(file, "").catch(() => { throw new Error(`${file.name} could not be uploaded. Use a JPG, PNG or WebP picture.`); });
        onChange((now) => ({ ...now, images: [...now.images, url] }));
      }
    });
  };

  const addOwn = (place: Place, file: File | undefined) => {
    if (!file) return;
    void during(place.key, async () => {
      if (place.kind === "card") {
        return put(place, await upload(file, `${place.key}/`).catch(() => { throw new Error("The picture could not be uploaded. Use a JPG, PNG or WebP picture."); }));
      }
      const form = new FormData();
      const small = await resizeImage(file, 1600, 1, true).catch(() => { throw new Error("This picture could not be read. Use a JPG, PNG or WebP picture."); });
      form.set("file", small.blob, "picture.png");
      form.set("kind", place.kind);
      if (place.wearer) form.set("wearer", place.wearer);
      const res = await fetch("/api/admin/photos/landing", { method: "POST", body: form });
      const answer = await res.json().catch(() => null);
      if (!res.ok) throw new Error(answer?.error ?? "The picture could not be saved. Please try again.");
      put(place, answer.url);
    });
  };

  async function make(list: Place[]) {
    if (starting.current) return;
    starting.current = true;
    try {
      const id = productId ?? (await needProduct());
      if (!id) return;
      for (const place of list) {
        await during(place.key, async () => {
          const res = await fetch("/api/admin/photos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productId: id, kind: place.kind, wearer: place.wearer, color, category, images: photos.images }),
          }).catch(() => null);
          const answer = await res?.json().catch(() => null);
          if (!res?.ok) throw new Error(answer?.error ?? "No connection. Please try again.");
          setJobs((now) => [answer.photo, ...now]);
        });
      }
    } finally {
      starting.current = false;
    }
  }

  const forget = (job: AiPhoto) =>
    during(job.kind === "card" ? `card-${job.wearer}` : job.kind, async () => {
      const { error } = await createClient().from("ai_photos").delete().eq("id", job.id);
      if (error) throw new Error(saveError(error));
      setJobs((now) => now.filter((j) => j.id !== job.id));
    });

  async function copy(place: Place) {
    try {
      await navigator.clipboard.writeText(promptToCopy(place.kind, place.wearer, color));
      setCopied(place.key);
      setTimeout(() => setCopied(""), 2500);
    } catch {
      fail(place.key, "Copying isn't allowed in this browser.");
    }
  }

  /** Which colour a photo shows. Only asked when there is a choice. */
  const tag = (url: string) => colors.length > 1 && (
    <label className="mt-1.5 block">
      <span className="sr-only">Colour in this photo</span>
      <select
        className={`min-h-[44px] w-full rounded-lg border bg-white px-2 text-sm ${colorOf(url) ? "border-ink font-medium" : "border-line text-ink-soft"}`}
        value={colorOf(url)}
        onChange={(e) => onChange((now) => ({ ...now, tags: { ...now.tags, [url]: e.target.value } }))}
      >
        <option value="">Which colour?</option>
        {colors.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </label>
  );
  const colorOf = (url: string) => colors.find((c) => c.toLowerCase() === photos.tags[url]?.trim().toLowerCase()) ?? "";
  const missing = colors.length > 1 && photos.images.length > 0 ? colors.filter((c) => !photoOf({ images: photos.images, image_colors: photos.tags }, c)) : [];

  const isMain = (url: string) => photos.images[0] === url;
  const makeMain = (url: string) => onChange((now) => ({ ...now, images: [url, ...now.images.filter((x) => x !== url)] }));
  const jobOf = (place: Place) => jobs.find((j) => placeOf(j.kind, j.wearer) === place.key && (j.url === null || j.url !== current(place)));
  const empty = places.filter((p) => !current(p) && !busy.includes(p.key) && !["working", "ready"].includes(jobOf(p) ? photoStatus(jobOf(p)!) : ""));
  const why = !ready ? "Add ANYAIGC_API_KEY to use AI." : source.length === 0 ? "To use AI, add a photo of the product first." : "";
  const main = <span className="absolute left-2 top-2 rounded-full bg-ink px-2.5 py-1 text-xs font-semibold text-paper">Main photo</span>;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-semibold">Photos of the product</h3>
        <p className="mb-3 text-sm text-ink-soft">Your own real photos. You can choose many at once. The AI copies the clothes from the first three.</p>
        {colors.length > 1 && photos.images.length > 0 && (
          <p className="mb-3 rounded-xl bg-sand/60 px-4 py-3 text-sm">
            <b>Choose the colour under each photo.</b> When a customer taps that colour, they see that photo. Leave it empty when a photo shows all colours.
            {missing.length > 0 && <> <span className="font-medium text-brand-dark">No photo yet for: {missing.join(", ")}.</span></>}
          </p>
        )}
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {products.map((src) => (
            <li key={src} className="text-sm">
              <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-sand">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="h-full w-full object-cover" />
                {isMain(src) && main}
              </div>
              {tag(src)}
              <div className="flex flex-wrap gap-x-3">
                {!isMain(src) && <button type="button" className="studio-link !text-sm" onClick={() => makeMain(src)}>Make main</button>}
                <button type="button" className="studio-link !text-sm" onClick={() => onChange((now) => ({ ...now, images: now.images.filter((x) => x !== src) }))}>Remove</button>
              </div>
            </li>
          ))}
          <li>
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); addProducts(e.dataTransfer.files); }}
              className="flex aspect-[4/5] cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-line p-2 text-center text-sm font-medium focus-within:border-ink hover:border-ink"
            >
              {busy.includes("product") ? "Uploading…" : "Add photos"}
              <input type="file" accept={PICTURES} multiple className="sr-only" disabled={busy.includes("product")} onChange={(e) => { addProducts(e.target.files); e.target.value = ""; }} />
            </label>
          </li>
        </ul>
        {errors.product && <p role="alert" className="mt-2 text-sm font-medium text-brand-dark">{errors.product}</p>}
      </div>

      {places.length === 0 ? (
        <p className="rounded-xl bg-sand/60 px-4 py-3 text-sm">Choose the category Women, Men or Accessories above to get boxes for the models and the landing page.</p>
      ) : (
        <div>
          <h3 className="font-semibold">Photos for cards and the landing page</h3>
          <p className="mb-3 text-sm text-ink-soft">Add your own picture from anywhere, or let the AI make it.</p>
          {colors.length > 1 && (
            <div role="group" aria-label="Colour of the AI photos" className="mb-4 flex flex-wrap items-center gap-2">
              <span className="text-sm text-ink-soft">Colour for AI</span>
              {colors.map((c) => <button key={c} type="button" aria-pressed={c === color} onClick={() => setChosen(c)} className={`chip min-h-[44px] ${c === color ? "chip-active" : ""}`}><span className="first-letter:uppercase">{c}</span></button>)}
            </div>
          )}
          <ul className="grid grid-cols-2 gap-x-3 gap-y-6 xl:grid-cols-4">
            {places.map((place) => {
              const url = current(place);
              const job = jobOf(place);
              const status = job && photoStatus(job);
              const suggested = status === "ready" ? job!.url : null;
              const shown = suggested ?? url;
              const wait = busy.includes(place.key);
              return (
                <li key={place.key} className="flex flex-col text-sm">
                  <div className="mb-2 min-h-[5.25rem]">
                    <p className="font-medium leading-snug">{place.title}</p>
                    <p className="mt-0.5 text-xs text-ink-soft">{place.hint}</p>
                  </div>
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); addOwn(place, e.dataTransfer.files[0]); }}
                    className={`relative aspect-[4/5] overflow-hidden rounded-xl ${shown ? "bg-sand" : "border-2 border-dashed border-line"}`}
                  >
                    {shown && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={shown} alt={place.title} className={`h-full w-full ${place.kind === "card" ? "object-cover" : "object-contain p-2"}`} />
                    )}
                    {(wait || status === "working") && (
                      <p role="status" className="absolute inset-0 flex items-center justify-center bg-paper/85 p-3 text-center font-medium">{wait ? "Please wait…" : "The AI is making it. About a minute."}</p>
                    )}
                    {!shown && !wait && status !== "working" && <p className="flex h-full items-center justify-center text-ink-mute">Empty</p>}
                    {!suggested && url && isMain(url) && main}
                    {suggested && <span className="absolute left-2 top-2 rounded-full bg-marigold px-2.5 py-1 text-xs font-semibold text-night">New from AI</span>}
                  </div>
                  {!suggested && url && place.kind === "card" && tag(url)}
                  {suggested ? (
                    <div className="flex flex-wrap gap-x-4">
                      <button type="button" className="studio-link !text-sm" onClick={() => put(place, suggested, job!.color)}>Use this</button>
                      <button type="button" disabled={wait} className="studio-link !text-sm" onClick={() => forget(job!)}>Don’t use</button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-x-4">
                      <label className="studio-link cursor-pointer !text-sm focus-within:outline focus-within:outline-2">
                        {url ? "Replace" : "Add my picture"}
                        <input type="file" accept={PICTURES} className="sr-only" disabled={wait} onChange={(e) => { addOwn(place, e.target.files?.[0]); e.target.value = ""; }} />
                      </label>
                      {status !== "working" && <button type="button" disabled={wait || Boolean(why)} className="studio-link !text-sm disabled:opacity-40" onClick={() => make([place])}>Make with AI</button>}
                      {url && place.kind === "card" && !isMain(url) && <button type="button" className="studio-link !text-sm" onClick={() => makeMain(url)}>Make main</button>}
                      {url && <button type="button" className="studio-link !text-sm" onClick={() => put(place, null)}>Remove</button>}
                    </div>
                  )}
                  {(errors[place.key] || status === "failed") && <p role="alert" className="font-medium text-brand-dark">{errors[place.key] || reason(job!.error)}</p>}
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            {empty.length > 1 && (
              <button type="button" className="btn-ghost" disabled={Boolean(why) || busy.length > 0} onClick={() => make(empty)}>Make the {empty.length} empty ones with AI</button>
            )}
            <p className="text-sm text-ink-soft">{why || "Each AI photo uses your AI balance. Compare it with the real garment before you use it."}</p>
          </div>
          <details className="mt-4 text-sm">
            <summary className="flex min-h-[44px] cursor-pointer items-center font-medium">Making the picture in another AI app?</summary>
            <p className="max-w-prose text-ink-soft">
              Copy the instructions, then attach the pictures they mention. That way your picture fits the site.
            </p>
            <div className="flex flex-wrap gap-x-5">
              {places.map((p) => <button key={p.key} type="button" className="studio-link !text-sm" onClick={() => copy(p)}>{copied === p.key ? "Copied" : `Copy for: ${p.title.toLowerCase()}`}</button>)}
            </div>
            <div className="flex flex-wrap gap-x-5">
              <a className="studio-link !text-sm" href="/images/studio/models/woman.webp" download="model-woman.webp">Download the woman model</a>
              <a className="studio-link !text-sm" href="/images/studio/models/man.webp" download="model-man.webp">Download the man model</a>
              <a className="studio-link !text-sm" href="/images/studio/background-tryon.webp" download="showroom.webp">Download the showroom</a>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
