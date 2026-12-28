import ProductForm from "@/components/ProductForm";
import PageTitle from "@/components/admin/PageTitle";
import { isAiReady } from "@/lib/aiPhotosServer";
import { requireAdmin } from "@/lib/auth";
import { getCategories } from "@/lib/data";
import { getUsedOptions } from "@/lib/usedOptions";

export const metadata = { title: "Add product" };

export default async function NewProductPage() {
  const { supabase } = await requireAdmin();
  const [categories, used] = await Promise.all([getCategories(), getUsedOptions(supabase)]);
  return (
    <div>
      <PageTitle title="Add product" />
      <ProductForm categories={categories} used={used} aiReady={isAiReady()} />
    </div>
  );
}
