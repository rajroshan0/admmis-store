"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type FormEvent } from "react";
import PhotoPlaces, { type Photos } from "@/components/admin/PhotoPlaces";
import VariantPicker from "@/components/admin/VariantPicker";
import { saveError, variantName } from "@/lib/adminShared";
import { tidyColors } from "@/lib/colorPhotos";
import { colorsIn, type VariantRow } from "@/lib/productOptions";
import { refreshShop } from "@/lib/refreshShop";
import { createClient } from "@/lib/supabase/client";
import { slugify } from "@/shared/format";
import type { Category, Product } from "@/shared/types";

const TICK = "h-5 w-5 shrink-0 accent-[#d42a5b]";

/** A Nepali field with a tick box that copies the English text. */
function NepaliField({ id, label, english, value, onChange, same, onSame, long }: {
  id: string; label: string; english: string; value: string; onChange: (v: string) => void; same: boolean; onSame: (v: boolean) => void; long?: boolean;
}) {
  const field = { id, className: `input ${long ? "min-h-[110px]" : ""} ${same ? "!bg-sand/60 text-ink-soft" : ""}`, value: same ? english : value, readOnly: same };
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {long ? <textarea {...field} onChange={(e) => onChange(e.target.value)} /> : <input {...field} onChange={(e) => onChange(e.target.value)} />}
      <label className="flex min-h-[44px] items-center gap-2.5 text-sm">
        <input type="checkbox" className={TICK} checked={same} onChange={(e) => onSame(e.target.checked)} /> Same as English
      </label>
    </div>
  );
}

const isSame = (en: string | null | undefined, ne: string | null | undefined) => !ne?.trim() || ne.trim() === en?.trim();

export default function ProductForm({ categories, product, cost = null, used, aiReady }: {
  categories: Category[];
  product?: Product;
  cost?: number | null;
  /** Sizes and colours of the other products, most used first. */
  used: { sizes: string[]; colors: string[] };
  aiReady: boolean;
}) {
  const router = useRouter();
  const isEdit = !!product;

  const [nameEn, setNameEn] = useState(product?.name_en ?? "");
  const [nameNe, setNameNe] = useState(product?.name_ne ?? "");
  const [sameName, setSameName] = useState(isSame(product?.name_en, product?.name_ne));
  const [descEn, setDescEn] = useState(product?.description_en ?? "");
  const [descNe, setDescNe] = useState(product?.description_ne ?? "");
  const [sameDesc, setSameDesc] = useState(isSame(product?.description_en, product?.description_ne));
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [compareAt, setCompareAt] = useState(product?.compare_at_price ? String(product.compare_at_price) : "");
  const [costPrice, setCostPrice] = useState(cost === null ? "" : String(cost));
  const [categoryId, setCategoryId] = useState(product?.category_id ?? "");
  const [isActive, setIsActive] = useState(product?.is_active ?? true);
  const [isFeatured, setIsFeatured] = useState(product?.is_featured ?? false);
  const [photos, setPhotos] = useState<Photos>({ images: product?.images ?? [], worn: product?.studio_worn ?? null, rail: product?.studio_rail ?? null, tags: product?.image_colors ?? {} });
  const [variants, setVariants] = useState<VariantRow[]>(
    (product?.product_variants ?? []).map((v) => ({ id: v.id, size: v.size ?? "", color: v.color ?? "", stock: String(v.stock) })),
  );
  // What the database holds now. Kept up to date while saving, so pressing Save again after a problem never adds anything twice.
  const saved = useRef(new Map((product?.product_variants ?? []).map((v) => [v.id, { size: v.size, color: v.color, stock: v.stock }])));
  const [productId, setProductId] = useState<string | null>(product?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [photosBusy, setPhotosBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const category = categories.find((c) => c.id === categoryId)?.slug ?? null;
  const onPhotosBusy = useCallback((now: boolean) => setPhotosBusy(now), []);
  const newSlug = () => `${slugify(nameEn) || "product"}-${Math.random().toString(36).slice(2, 6)}`;

  /** AI photos belong to a product, so a new one is saved first, hidden from customers. */
  async function saveHidden() {
    setError(null);
    if (!nameEn.trim()) {
      setError("Write the English name first, then make the AI photo.");
      return null;
    }
    const { data, error: err } = await createClient().from("products")
      .insert({ slug: newSlug(), name_en: nameEn.trim(), price: /^\d{1,8}$/.test(price.trim()) ? Number(price) : 0, category_id: categoryId || null, images: photos.images, is_active: false })
      .select("id").single();
    if (err) {
      setError(saveError(err));
      return null;
    }
    setProductId(data.id);
    return data.id as string;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const priceNum = Number(price);
    const compareNum = compareAt.trim() ? Number(compareAt) : null;
    if (!nameEn.trim()) return setError("English name is required.");
    if (!price.trim() || !Number.isInteger(priceNum) || priceNum < 0) return setError("Price must be a whole number of rupees.");
    if (compareNum !== null && (!Number.isInteger(compareNum) || compareNum < 0)) return setError("Old price must be a whole number.");
    if (costPrice.trim() && !/^\d{1,8}$/.test(costPrice.trim())) return setError("Cost price must be a whole number of rupees.");
    const wrong = variants.find((v) => !/^\d{1,6}$/.test(v.stock.trim()));
    if (wrong) return setError(`How many pieces of ${variantName(wrong)}? Tap a number, or type 0 if there are none.`);

    setBusy(true);
    const supabase = createClient();
    const tags = tidyColors(photos.tags, photos.images, colorsIn(variants));
    try {
      const row = {
        name_en: nameEn.trim(),
        name_ne: (sameName ? nameEn : nameNe).trim() || null,
        description_en: descEn.trim() || null,
        description_ne: (sameDesc ? descEn : descNe).trim() || null,
        price: priceNum,
        compare_at_price: compareNum,
        category_id: categoryId || null,
        images: photos.images,
        is_active: isActive,
        is_featured: isFeatured,
        // Left out when unchanged, so the form also works before 006_admin_area.sql has been run.
        ...(photos.worn !== (product?.studio_worn ?? null) && { studio_worn: photos.worn }),
        ...(photos.rail !== (product?.studio_rail ?? null) && { studio_rail: photos.rail }),
        // The same for 017_colour_photos_front_page.sql.
        ...((product?.image_colors || Object.keys(tags).length > 0) && { image_colors: tags }),
      };

      let id = productId;
      if (id) {
        const { error: err } = await supabase.from("products").update(row).eq("id", id);
        if (err) throw err;
      } else {
        const { data, error: err } = await supabase.from("products").insert({ ...row, slug: newSlug() }).select("id").single();
        if (err) throw err;
        id = data.id as string;
        setProductId(id);
      }

      const removed = [...saved.current.keys()].filter((key) => !variants.some((v) => v.id === key));
      if (removed.length > 0) {
        const { error: err } = await supabase.from("product_variants").delete().in("id", removed);
        if (err) throw err;
        removed.forEach((key) => saved.current.delete(key));
      }
      const stale: string[] = [];
      const rows = [...variants];
      for (const [i, v] of rows.entries()) {
        const values = { size: v.size.trim() || null, color: v.color.trim() || null, stock: Number(v.stock) };
        const before = v.id ? saved.current.get(v.id) : undefined;
        if (!v.id || !before) {
          const { data, error: err } = await supabase.from("product_variants").insert({ product_id: id, ...values }).select("id").single();
          if (err) throw err;
          rows[i] = { ...v, id: data.id };
          saved.current.set(data.id, values);
          setVariants([...rows]);
          continue;
        }
        if (before.size === values.size && before.color === values.color && before.stock === values.stock) continue;
        // Saves only if nobody bought one in the meantime, so a sale is never undone.
        const { data: changed, error: err } = await supabase
          .from("product_variants").update(values).eq("id", v.id).eq("stock", before.stock).select("id");
        if (err) throw err;
        if (changed.length === 0) stale.push(variantName(before));
        else saved.current.set(v.id, values);
      }

      if (costPrice.trim() !== (cost === null ? "" : String(cost))) {
        const costs = supabase.from("product_costs");
        const { error: err } = costPrice.trim()
          ? await costs.upsert({ product_id: id, cost: Number(costPrice), updated_at: new Date().toISOString() })
          : await costs.delete().eq("product_id", id);
        if (err) throw err;
      }
      await refreshShop();
      if (stale.length > 0) {
        setBusy(false);
        return setError(`The stock of ${stale.join(", ")} changed while you were editing, probably because of an order. Everything else was saved. Reload the page to see the new number.`);
      }

      router.push("/admin/products");
      router.refresh();
    } catch (err) {
      setError(saveError(err as { code?: string; message?: string }));
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!product) return;
    if (!window.confirm("Delete this product permanently? Past orders keep their details. To just hide it, untick “Visible in shop” instead.")) return;
    setBusy(true);
    const { error: err } = await createClient().from("products").delete().eq("id", product.id);
    if (!err) await refreshShop();
    if (err) {
      setBusy(false);
      return setError(`Could not delete: ${err.message}`);
    }
    router.push("/admin/products");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="max-w-4xl space-y-6" noValidate>
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">Basics</h2>
        <div role="group" aria-label="Category">
          <p className="label">Category</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button key={c.id} type="button" aria-pressed={c.id === categoryId} onClick={() => setCategoryId(c.id === categoryId ? "" : c.id)} className={`chip min-h-[44px] ${c.id === categoryId ? "chip-active" : ""}`}>{c.name_en}</button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="p-name-en">Name (English) *</label>
            <input id="p-name-en" className="input" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required />
          </div>
          <NepaliField id="p-name-ne" label="Name (Nepali)" english={nameEn} value={nameNe} onChange={setNameNe} same={sameName} onSame={(on) => { setSameName(on); if (!on) setNameNe(nameNe || nameEn); }} />
          <div>
            <label className="label" htmlFor="p-desc-en">Description (English)</label>
            <textarea id="p-desc-en" className="input min-h-[110px]" value={descEn} onChange={(e) => setDescEn(e.target.value)} />
          </div>
          <NepaliField long id="p-desc-ne" label="Description (Nepali)" english={descEn} value={descNe} onChange={setDescNe} same={sameDesc} onSame={(on) => { setSameDesc(on); if (!on) setDescNe(descNe || descEn); }} />
          <div>
            <label className="label" htmlFor="p-price">Price (NPR) *</label>
            <input id="p-price" className="input" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="p-compare">Old price (NPR, shows a discount)</label>
            <input id="p-compare" className="input" inputMode="numeric" value={compareAt} onChange={(e) => setCompareAt(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="p-cost">Cost price (NPR, what you pay; customers never see it)</label>
            <input id="p-cost" className="input" inputMode="numeric" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} />
          </div>
          <div className="flex flex-col justify-end">
            <label className="flex min-h-[44px] items-center gap-2.5 text-sm">
              <input type="checkbox" className={TICK} checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              Visible in shop
            </label>
            <label className="flex min-h-[44px] items-center gap-2.5 text-sm">
              <input type="checkbox" className={TICK} checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
              Featured on home page
            </label>
          </div>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="mb-1 text-lg font-semibold">Sizes, colours and pieces</h2>
        <p className="mb-4 text-sm text-ink-soft">Tap what you have. Nothing needs typing.</p>
        <VariantPicker rows={variants} onChange={setVariants} category={category} used={used} />
      </section>

      <section id="photos" className="card scroll-mt-24 p-5">
        <h2 className="mb-4 text-lg font-semibold">Photos</h2>
        <PhotoPlaces
          photos={photos} onChange={setPhotos} category={category} colors={colorsIn(variants)}
          productId={productId} needProduct={saveHidden} ready={aiReady} onBusy={onPhotosBusy}
        />
      </section>

      {error && <p role="alert" className="rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-dark">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || photosBusy} className="btn-primary">{busy ? "Saving…" : isEdit ? "Save changes" : "Create product"}</button>
        <Link href="/admin/products" className="btn-ghost">Cancel</Link>
        {!isEdit && productId && <p className="text-sm text-ink-soft">Kept as a hidden product until you press Create product.</p>}
        {isEdit && <button type="button" onClick={onDelete} disabled={busy} className="btn-danger ml-auto">Delete product</button>}
      </div>
    </form>
  );
}
