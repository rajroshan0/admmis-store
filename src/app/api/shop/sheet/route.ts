import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { SHOP_TAG } from "@/lib/data";
import { priceLine } from "@/lib/productList";
import { sameSecret, sharedSecret } from "@/lib/sharedSecret";
import { absoluteUrl } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { slugify } from "@/shared/format";

export const dynamic = "force-dynamic";

const cell = z.union([z.string().max(5000), z.number(), z.null()]).optional();
const bodySchema = z.object({
  secret: z.string().max(200),
  action: z.enum(["update", "create"]),
  /** Without it, "update" looks for the name. */
  id: z.string().uuid().optional(),
  name: cell, category: cell, price: cell, old_price: cell, cost: cell, show: cell,
  /** One line for each size, with its own pieces. */
  lines: z.array(z.object({ size: cell, colour: cell, pieces: cell })).max(200).optional(),
  // How the first version of the script sent it: the same pieces of every size and colour.
  sizes: cell, colours: cell, pieces: cell, description: cell,
});
type Cell = string | number | null | undefined;

/** Something the person at the Sheet can correct. The text is shown next to the line. */
class Wrong extends Error {}

const text = (value: Cell) => String(value ?? "").trim();

/** Whole rupees or pieces from a cell: 1500, "1,500" or "Rs. 1,500". Undefined when the cell is empty. */
function number(value: Cell, name: string, max: number): number | undefined {
  const plain = text(value).replace(/^(rs\.?|npr)\s*/i, "").replace(/,/g, "");
  if (!plain) return undefined;
  if (!/^\d+(\.0+)?$/.test(plain) || Number(plain) > max) throw new Wrong(`${name} must be a whole number.`);
  return Number(plain);
}
const rupees = (value: Cell, name: string) => number(value, name, 9_999_999);
const list = (value: Cell, name: string) => {
  const all = [...new Set(text(value).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean))];
  if (all.some((x) => x.length > 40)) throw new Wrong(`${name}: put a comma between them.`);
  return all;
};

type Admin = ReturnType<typeof createAdminClient>;
type Body = z.infer<typeof bodySchema>;

/** The database's own words are for the log only. */
function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

async function read(admin: Admin, id: string) {
  const [{ data, error }, { data: cost, error: noCost }] = await Promise.all([
    admin.from("products").select("id, name_en, price, compare_at_price, is_active, images, categories(name_en)").eq("id", id).maybeSingle(),
    admin.from("product_costs").select("cost").eq("product_id", id).maybeSingle(),
  ]);
  check(error ?? noCost);
  return data ? { ...(data as unknown as Parameters<typeof priceLine>[0] & { images: string[] }), cost: (cost?.cost as number | undefined) ?? null } : null;
}

/** Products with exactly this name, in small or big letters. */
async function named(admin: Admin, name: string) {
  const { data, error } = await admin.from("products").select("id").ilike("name_en", name.replace(/[\\%_]/g, "\\$&")).limit(2);
  check(error);
  return (data ?? []).map((p) => p.id as string);
}

/** Empty cells leave things as they are. */
async function update(admin: Admin, body: Body) {
  let id = body.id;
  if (!id) {
    const found = text(body.name) ? await named(admin, text(body.name)) : [];
    if (found.length === 0) throw new Wrong("No product on the website has this name. Choose Create to make it.");
    if (found.length > 1) throw new Wrong("More than one product has this name. Use the page Change prices.");
    id = found[0];
  }
  const now = await read(admin, id);
  if (!now) throw new Wrong("This product is no longer on the website.");
  const price = rupees(body.price, "New price");
  const old = rupees(body.old_price, "New old price");
  const cost = rupees(body.cost, "New cost");
  const show = text(body.show).toLowerCase();
  if (price === 0) throw new Wrong("The price can't be 0.");
  if (show && !["yes", "hidden"].includes(show)) throw new Wrong("Show must be Yes or Hidden.");
  if (show === "yes" && now.images.length === 0) throw new Wrong("Add a photo in Admin, Products first. Then you can show it.");
  if (price === undefined && old === undefined && cost === undefined && !show) throw new Wrong("Nothing to change. Fill in a yellow cell first.");
  if (old && old <= (price ?? now.price)) throw new Wrong("The old price must be higher than the price. Write 0 to remove it.");
  if (show === "yes" && (price ?? now.price) === 0) throw new Wrong("Set a price first.");

  const row = {
    ...(price !== undefined && { price }),
    // An old price that is not higher than the new price is no discount any more.
    ...(old !== undefined ? { compare_at_price: old || null } : price !== undefined && now.compare_at_price && now.compare_at_price <= price ? { compare_at_price: null } : {}),
    ...(show && { is_active: show === "yes" }),
  };
  if (cost !== undefined) check((await admin.from("product_costs").upsert({ product_id: now.id, cost, updated_at: new Date().toISOString() })).error);
  if (Object.keys(row).length > 0) check((await admin.from("products").update(row).eq("id", now.id)).error);
  return { line: priceLine((await read(admin, now.id))!) };
}

interface Variant { size: string | null; color: string | null; stock: number }

/** What there is of the product. The same size and colour on two lines is added up. */
function variants(body: Body): Variant[] {
  if (!body.lines) {
    const sizes = list(body.sizes, "Sizes"), colours = list(body.colours, "Colours"), stock = number(body.pieces, "Pieces", 9999) ?? 0;
    return (sizes.length ? sizes : [null]).flatMap((size) => (colours.length ? colours : [null]).map((color) => ({ size, color, stock })));
  }
  const all = new Map<string, Variant>();
  for (const line of body.lines) {
    const size = text(line.size) || null, color = text(line.colour) || null, stock = number(line.pieces, "Pieces", 9999);
    if (stock === undefined) throw new Wrong("Write how many pieces, on every line.");
    if (/[,;/]/.test(size ?? "")) throw new Wrong(`Put one size on each line, not "${size}".`);
    if ((size?.length ?? 0) > 40 || (color?.length ?? 0) > 40) throw new Wrong("The size or colour is too long.");
    const key = JSON.stringify([size, color]), old = all.get(key);
    all.set(key, { size, color, stock: (old?.stock ?? 0) + stock });
  }
  return [...all.values()];
}

/** A new product, hidden until somebody adds a photo and shows it. The id comes from the Sheet, so asking twice never makes two. */
async function create(admin: Admin, body: Body) {
  const id = body.id;
  if (!id) throw new Wrong("Choose Create again.");
  const name = text(body.name);
  if (!name || name.length > 120) throw new Wrong(name ? "The name is too long." : "Write a name.");
  const price = rupees(body.price, "Price");
  if (!price) throw new Wrong("Write a selling price.");
  const old = rupees(body.old_price, "Old price");
  if (old && old <= price) throw new Wrong("The old price must be higher than the price, or empty.");
  const cost = rupees(body.cost, "Cost");
  const wanted = variants(body);
  if (wanted.length > 60) throw new Wrong("That is more than 60 sizes and colours. Use Admin, Products.");

  const { data: categories, error } = await admin.from("categories").select("id, slug, name_en");
  check(error);
  const word = text(body.category).toLowerCase();
  const category = (categories ?? []).find((c) => [c.slug, c.name_en.toLowerCase()].includes(word));
  if (word && !category) throw new Wrong(`Choose a category or leave it empty: ${(categories ?? []).map((c) => c.name_en).join(", ")}.`);

  const isNew = !(await read(admin, id));
  if (isNew) {
    if ((await named(admin, name)).length > 0) throw new Wrong("The website already has a product with this name. Choose Update to change its price and cost, or write another name.");
    const description = text(body.description) || null;
    check((await admin.from("products").insert({
      id, slug: `${slugify(name) || "product"}-${id.slice(0, 4)}`, name_en: name, name_ne: name, description_en: description, description_ne: description,
      price, compare_at_price: old || null, category_id: category?.id ?? null, is_active: false,
    })).error);
  }
  // Only sizes that are not there yet, also when the first try stopped halfway. Stock that is there has been sold from, so it stays.
  const { data: have, error: unread } = await admin.from("product_variants").select("size, color").eq("product_id", id);
  check(unread);
  const missing = wanted.filter((w) => !(have ?? []).some((h) => (h.size ?? "") === (w.size ?? "") && (h.color ?? "") === (w.color ?? "")));
  if (missing.length > 0) check((await admin.from("product_variants").insert(missing.map((v) => ({ product_id: id, ...v })))).error);
  if (cost !== undefined && (isNew || missing.length > 0)) check((await admin.from("product_costs").upsert({ product_id: id, cost, updated_at: new Date().toISOString() })).error);
  return {
    line: priceLine((await read(admin, id))!),
    link: absoluteUrl(`/admin/products/${id}`),
    message: isNew ? "Hidden for now. Add photos, then show it."
      : missing.length > 0 ? "New sizes were added. The price is not changed."
      : "It was already there. Choose Update for a new price or cost. Change stock in Admin.",
  };
}

/** Changes made in the Google Sheet (docs/google-bill-email.gs). Same secret as the emails. */
export async function POST(request: Request) {
  const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const secret = sharedSecret();
  if (!secret) return answer({ error: "off" }, 503);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return answer({ error: "invalid" }, 400);
  if (!sameSecret(parsed.data.secret, secret)) return answer({ error: "wrong_secret" }, 401);
  try {
    const admin = createAdminClient();
    const result = await (parsed.data.action === "create" ? create(admin, parsed.data) : update(admin, parsed.data));
    revalidateTag(SHOP_TAG);
    return answer({ ok: true, ...result });
  } catch (error) {
    if (error instanceof Wrong) return answer({ ok: false, message: error.message });
    console.error("Sheet change failed:", (error as Error)?.message);
    return answer({ error: "failed" }, 500);
  }
}
