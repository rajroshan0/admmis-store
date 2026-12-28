import { cookies } from "next/headers";
import Link from "next/link";
import PageTitle from "@/components/admin/PageTitle";
import ProductBrowser from "@/components/admin/ProductBrowser";
import { requireAdmin } from "@/lib/auth";
import { VIEW_COOKIE, type View } from "@/lib/productView";
import type { Product } from "@/shared/types";

export const metadata = { title: "Products" };

export default async function AdminProducts() {
  const { supabase } = await requireAdmin();
  const { data } = await supabase
    .from("products")
    .select("*, product_variants(id, product_id, size, color, stock), categories(id, slug, name_en, name_ne)")
    .order("created_at", { ascending: false });
  const view: View = (await cookies()).get(VIEW_COOKIE)?.value === "list" ? "list" : "grid";

  return (
    <div>
      <PageTitle title="Products">
        <Link href="/admin/products/new" className="btn-primary">Add product</Link>
      </PageTitle>
      <ProductBrowser products={(data ?? []) as unknown as Product[]} start={view} />
    </div>
  );
}
