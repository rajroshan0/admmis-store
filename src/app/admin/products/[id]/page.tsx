import { notFound } from "next/navigation";
import ProductForm from "@/components/ProductForm";
import PageTitle from "@/components/admin/PageTitle";
import { isAiReady } from "@/lib/aiPhotosServer";
import { requireAdmin } from "@/lib/auth";
import { getCategories } from "@/lib/data";
import { getUsedOptions } from "@/lib/usedOptions";
import type { Product } from "@/shared/types";

export const metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireAdmin();
  const [{ data }, categories, { data: cost }, used] = await Promise.all([
    supabase.from("products").select("*, product_variants(id, product_id, size, color, stock)").eq("id", id).maybeSingle(),
    getCategories(),
    supabase.from("product_costs").select("cost").eq("product_id", id).maybeSingle(),
    getUsedOptions(supabase),
  ]);
  if (!data) notFound();

  return (
    <div>
      <PageTitle title="Edit product" />
      <ProductForm categories={categories} product={data as unknown as Product} cost={cost?.cost ?? null} used={used} aiReady={isAiReady()} />
    </div>
  );
}
