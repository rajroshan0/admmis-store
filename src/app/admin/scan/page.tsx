import Link from "next/link";
import CodeReader from "@/components/admin/CodeReader";
import NeedsCodes from "@/components/admin/NeedsCodes";
import PageTitle from "@/components/admin/PageTitle";
import ProductImage from "@/components/ProductImage";
import { variantName } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";
import { codesMissing, readCode, type LabelItem } from "@/lib/itemCode";
import { discountPercent, formatNPR } from "@/shared/format";
import type { Product } from "@/shared/types";

export const metadata = { title: "Scan a label" };

type Found = LabelItem & { products: Pick<Product, "id" | "name_en" | "price" | "compare_at_price" | "images" | "is_active"> & { product_variants: LabelItem[] } };

export default async function ScanPage({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const { supabase } = await requireAdmin();
  const asked = (await searchParams).code;
  const typed = typeof asked === "string" ? asked : "";
  const code = readCode(typed);
  // Without a code this only checks that the codes exist.
  const query = supabase.from("product_variants").select("id, code, size, color, stock, label_price, product_id");
  const { data, error } = await (code ? query.eq("code", code) : query).limit(1);
  if (error && !codesMissing(error)) throw new Error(error.message);
  const row = code ? (data?.[0] as (LabelItem & { product_id: string }) | undefined) : undefined;
  const { data: product } = row
    ? await supabase.from("products").select("id, name_en, price, compare_at_price, images, is_active, product_variants(id, code, size, color, stock, label_price)").eq("id", row.product_id).maybeSingle()
    : { data: null };
  const item = row && product ? ({ ...row, products: product } as unknown as Found) : null;
  const p = item?.products;
  const off = p ? discountPercent(p.price, p.compare_at_price) : 0;
  const others = p?.product_variants.filter((v) => v.id !== item!.id) ?? [];

  return (
    <div className="max-w-2xl">
      <PageTitle title="Scan a label" sub="Scan the QR code, or type the code printed under it." />
      {error ? <NeedsCodes /> : <CodeReader key={typed} code={code ?? typed} />}

      {typed && !error && !item && (
        <p role="alert" className="mt-5 rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-dark">
          {code ? `There is no item with the code ${code}. Check the label and try again.` : "That is not an item code. A code looks like A1042."}
        </p>
      )}

      {item && p && (
        <section className="card mt-5 p-5" aria-label="Item">
          <div className="flex gap-4">
            <div className="relative h-36 w-28 shrink-0 overflow-hidden rounded-xl bg-sand">
              <ProductImage src={p.images[0]} alt="" initial={p.name_en} sizes="112px" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xl font-semibold leading-snug">{p.name_en}</h2>
              <p className="mt-1">{variantName(item)} <span className="text-ink-soft">· {item.code}</span></p>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-3">
                <b className="text-3xl font-semibold">{formatNPR(p.price)}</b>
                {off > 0 && <span className="text-ink-mute line-through">{formatNPR(p.compare_at_price!)}</span>}
                {off > 0 && <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-sm font-semibold text-brand-dark">{off}% off</span>}
              </p>
              <p className={`mt-2 font-medium ${item.stock > 0 ? "text-ok" : "text-brand-dark"}`}>{item.stock > 0 ? `${item.stock} in stock` : "None in stock"}</p>
            </div>
          </div>
          {item.label_price !== null && item.label_price !== p.price && (
            <p className="mt-4 rounded-xl bg-marigold-light px-4 py-3 text-sm">
              The last label printed says {formatNPR(item.label_price)}. The right price is <b>{formatNPR(p.price)}</b>. <Link href="/admin/labels" className="font-semibold underline">Print a new label</Link>
            </p>
          )}
          {!p.is_active && <p className="mt-4 text-sm text-ink-soft">This product is hidden, so customers can’t open its label.</p>}
          {others.length > 0 && (
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mb-2 font-sans text-sm font-semibold">Other sizes and colours</h3>
              <ul className="grid gap-x-6 sm:grid-cols-2">
                {others.map((v) => (
                  <li key={v.id}>
                    <Link href={`/admin/scan?code=${v.code}`} className="flex min-h-[44px] items-center justify-between gap-3 text-sm hover:underline">
                      <span>{variantName(v)}</span>
                      <span className={v.stock > 0 ? "text-ink-soft" : "font-semibold text-brand-dark"}>{v.stock > 0 ? `${v.stock} in stock` : "None"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            {item.stock > 0 && <Link href={`/sell?add=${item.code}`} className="btn-primary">Sell this</Link>}
            <Link href={`/admin/products/${p.id}`} className="studio-link !text-sm">Edit this product</Link>
          </div>
        </section>
      )}
    </div>
  );
}
