import FrontPage, { type FrontItem } from "@/components/admin/FrontPage";
import NeedsCodes from "@/components/admin/NeedsCodes";
import PageTitle from "@/components/admin/PageTitle";
import { requireAdmin } from "@/lib/auth";
import { fetchAll } from "@/lib/admin";
import { stockOf } from "@/lib/card";
import { wornPhoto } from "@/lib/frontPage";
import { wearerOf } from "@/lib/tryon";
import type { Product } from "@/shared/types";

export const metadata = { title: "Front page" };

export default async function FrontPageAdmin() {
  const { supabase } = await requireAdmin();
  const products = await fetchAll<Product>((from, to) =>
    supabase.from("products").select("*, product_variants(id, product_id, size, color, stock), categories(id, slug, name_en, name_ne)")
      .order("created_at", { ascending: false }).order("id").range(from, to));
  const items = products.flatMap((p): FrontItem[] => {
    const wearer = wearerOf(p.categories?.slug);
    return wearer ? [{ id: p.id, name: p.name_en, image: p.images[0] ?? null, wearer, worn: wornPhoto(p), stock: stockOf(p), active: p.is_active, place: p.landing_order ?? null }] : [];
  });

  return (
    <div>
      <PageTitle title="Front page" sub="Choose which clothes the models wear first, and which hang at the front of the rail." />
      {products[0]?.landing_order === undefined && products.length > 0
        ? <NeedsCodes file="017_colour_photos_front_page.sql" what="Then you can choose the clothes here." />
        : <FrontPage items={items} />}
    </div>
  );
}
