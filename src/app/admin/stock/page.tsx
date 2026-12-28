import PageTitle from "@/components/admin/PageTitle";
import StockTable from "@/components/admin/StockTable";
import { getCosts } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import type { Product } from "@/shared/types";

export const metadata = { title: "Stock and prices" };

export default async function StockPage() {
  const { supabase } = await requireAdmin();
  const [{ data }, costs] = await Promise.all([
    supabase.from("products").select("*, product_variants(id, product_id, size, color, stock)").order("created_at", { ascending: false }).limit(1000),
    getCosts(supabase),
  ]);
  return (
    <div>
      <PageTitle title="Stock and prices" sub="Change any number, then press Save. Cost price is what you pay; customers never see it." />
      <StockTable products={(data ?? []) as unknown as Product[]} costs={Object.fromEntries(costs)} />
    </div>
  );
}
