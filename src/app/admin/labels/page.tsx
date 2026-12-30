import LabelMaker, { type LabelProduct } from "@/components/admin/LabelMaker";
import NeedsCodes from "@/components/admin/NeedsCodes";
import PageTitle from "@/components/admin/PageTitle";
import { requireAdmin } from "@/lib/auth";
import { isLocalSite } from "@/lib/esewa";
import { codesMissing } from "@/lib/itemCode";
import { site } from "@/lib/site";

export const metadata = { title: "Price labels" };

export default async function LabelsPage() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("products")
    .select("id, name_en, price, compare_at_price, images, is_active, product_variants(id, code, size, color, stock, label_price)")
    .order("created_at", { ascending: false }).limit(1000);
  if (error && !codesMissing(error)) throw new Error(error.message);
  return (
    <div>
      <PageTitle title="Price labels" sub="Choose how many labels you need, then print. Each size and colour has its own code." />
      {isLocalSite() && (
        <p className="mb-4 rounded-xl bg-marigold-light px-4 py-3 text-sm">
          <b>Only for trying out:</b> labels printed here open your own computer, not the live shop. Print the real ones from the admin area of the live website.
        </p>
      )}
      {error ? <NeedsCodes /> : <LabelMaker products={(data ?? []) as unknown as LabelProduct[]} siteUrl={site.url} />}
    </div>
  );
}
