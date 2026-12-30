import "server-only";
// The font reader needs this for Nepali letters, but does not bring it along.
import "regenerator-runtime/runtime";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, PDFName, PDFString, rgb, type PDFFont } from "pdf-lib";
import qrcode from "qrcode-generator";
import { showDate, variantName } from "@/lib/adminShared";
import { returnsOf, type GoodsReturn } from "@/lib/returns";
import type { ShopSale } from "@/lib/sell";
import { fill, sellCopy } from "@/lib/sellCopy";
import { shop, social } from "@/lib/shop";
import { site } from "@/lib/site";
import { SOCIAL_PATHS } from "@/lib/socialIcons";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatNPR } from "@/shared/format";

/** The sale behind a customer's secret link, without the seller. Null when there is none. */
export async function saleByKey(key: string): Promise<(ShopSale & { returns: GoodsReturn[] }) | null> {
  if (!/^[0-9a-f]{32}$/.test(key)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.from("shop_sales")
    .select("id, sale_number, payment_method, subtotal, discount, total, cancelled_at, created_at, shop_sale_items(id, code, name, size, color, unit_price, quantity)")
    .eq("receipt_key", key).maybeSingle();
  if (error && error.code !== "PGRST205") throw new Error(error.message);
  if (!data) return null;
  const { list } = await returnsOf(admin, { sale_id: data.id });
  return { ...(data as unknown as ShopSale), returns: list };
}

const hex = (c: string) => rgb(...([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number]));
const C = { night: hex("#120f30"), ink: hex("#1a1740"), soft: hex("#4d4a74"), brand: hex("#d42a5b"), pink: hex("#ff8fb0"), marigold: hex("#ffb224"), sand: hex("#ece8f6"), line: hex("#ddd7ec"), ok: hex("#2f6f4e"), white: rgb(1, 1, 1) };

const FACES = ["sans", "bold", "display"] as const;
type Face = (typeof FACES)[number];
/** The parts of the font reader used to draw Nepali letters. */
interface ShapeFont {
  unitsPerEm: number;
  layout(text: string): {
    glyphs: { path: { commands: { command: "moveTo" | "lineTo" | "quadraticCurveTo" | "bezierCurveTo" | "closePath"; args: number[] }[] } }[];
    positions: { xAdvance: number; xOffset: number; yOffset: number }[];
  };
}
const files = new Map<string, Promise<Buffer>>();
const fontFile = (name: string) => {
  if (!files.has(name)) files.set(name, readFile(path.join(process.cwd(), "src/assets/bill", `${name}.ttf`)));
  return files.get(name)!;
};

const NEPALI = /[\u0900-\u097f\u200c\u200d]/;
/** Cuts text where the script changes, because one font can't hold both. */
const runs = (text: string) => text.match(/[\u0900-\u097f\u200c\u200d]+|[^\u0900-\u097f\u200c\u200d]+/g) ?? [];

export const billFileName = (sale: Pick<ShopSale, "sale_number">) => `${site.name.replace(/[^\w-]+/g, "-")}-bill-${sale.sale_number}.pdf`;

/** The customer's bill: A5, and longer when many different things were bought. */
export async function billPdf(sale: ShopSale & { returns?: GoodsReturn[] }): Promise<Uint8Array> {
  const words = sellCopy("en");
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const title = fill(words.receipt.title, { n: sale.sale_number });
  doc.setTitle(`${site.name} ${title}`, { showInWindowTitleBar: true });
  doc.setAuthor(site.name);
  doc.setLanguage("en");

  const needsNepali = sale.shop_sale_items.some((i) => NEPALI.test(`${i.name}${i.color}${i.size}`));
  const font = {} as Record<Face, PDFFont>;
  // Joined letters such as "fi" would leave a gap after them.
  for (const face of FACES) font[face] = await doc.embedFont(await fontFile(face === "bold" ? "sans-bold" : face), { features: { liga: false } });
  const nepali = needsNepali ? { sans: fontkit.create(await fontFile("nepali")) as unknown as ShapeFont, bold: fontkit.create(await fontFile("nepali-bold")) as unknown as ShapeFont } : null;
  /** Nepali letters join and stack, which PDF text can't place. They are drawn as shapes instead. */
  const shape = (run: string, size: number, face: Face) => {
    const from = nepali![face === "sans" ? "sans" : "bold"], scale = size / from.unitsPerEm;
    const { glyphs, positions } = from.layout(run);
    let pen = 0, d = "";
    glyphs.forEach((g, i) => {
      const p = positions[i];
      for (const { command, args } of g.path.commands) {
        d += { moveTo: "M", lineTo: "L", quadraticCurveTo: "Q", bezierCurveTo: "C", closePath: "Z" }[command];
        d += args.map((v, n) => (n % 2 ? -(v + p.yOffset) : v + p.xOffset + pen) * scale).map((v) => v.toFixed(3)).join(" ");
      }
      pen += p.xAdvance;
    });
    return { d, width: pen * scale };
  };
  const runWidth = (run: string, size: number, face: Face) => (NEPALI.test(run) ? shape(run, size, face).width : font[face].widthOfTextAtSize(run, size));
  const width = (text: string, size: number, face: Face = "sans") => runs(text).reduce((w, r) => w + runWidth(r, size, face), 0);
  const wrap = (text: string, size: number, max: number, face: Face) => {
    const lines: string[] = [""];
    for (const word of text.split(/\s+/)) {
      const longer = `${lines[lines.length - 1]} ${word}`.trim();
      if (width(longer, size, face) <= max) lines[lines.length - 1] = longer;
      else {
        if (lines[lines.length - 1]) lines.push("");
        // A single word wider than the column is cut into pieces.
        for (const letter of word.match(/.\p{M}*/gu) ?? []) {
          if (width(lines[lines.length - 1] + letter, size, face) > max) lines.push("");
          lines[lines.length - 1] += letter;
        }
      }
    }
    return lines;
  };

  const W = 420, M = 30, right = W - M;
  const COL = { qty: 240, price: 314 };
  const rows = sale.shop_sale_items.map((i) => ({ ...i, lines: wrap(i.name, 10, 178, "bold") }));
  const rowsHeight = rows.reduce((h, r) => h + r.lines.length * 13 + 24, 0);
  const returns = sale.returns ?? [];
  const H = Math.max(595, 118 + 74 + 24 + rowsHeight + 104 + returns.length * 15 + 196);
  const page = doc.addPage([W, H]);

  // Measured from the top of the page, like on a website.
  const text = (s: string, x: number, y: number, size: number, face: Face = "sans", color = C.ink, align: "left" | "right" | "center" = "left") => {
    let at = align === "left" ? x : x - width(s, size, face) / (align === "right" ? 1 : 2);
    for (const r of runs(s)) {
      if (NEPALI.test(r)) page.drawSvgPath(shape(r, size, face).d, { x: at, y: H - y, color });
      else page.drawText(r, { x: at, y: H - y, size, font: font[face], color });
      at += runWidth(r, size, face);
    }
  };
  const box = (x: number, y: number, w: number, h: number, color = C.sand) => page.drawRectangle({ x, y: H - y - h, width: w, height: h, color });
  const link = (x: number, y: number, w: number, h: number, url: string) =>
    page.node.addAnnot(doc.context.register(doc.context.obj({
      Type: "Annot", Subtype: "Link", Rect: [x, H - y - h, x + w, H - y], Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
    })));

  // Brand
  box(0, 0, W, 114, C.night);
  box(0, 114, W, 4, C.brand);
  const mark = [["A", C.marigold], ["F", C.white]] as const;
  page.drawRectangle({ x: M, y: H - 82, width: 50, height: 50, borderColor: C.marigold, borderWidth: 1.5 });
  let at = M + 25 - width("AF", 25, "display") / 2;
  for (const [letter, color] of mark) {
    text(letter, at, 66, 25, "display", color);
    at += width(letter, 25, "display");
  }
  const dot = site.name.includes(".") ? site.name.indexOf(".") : site.name.length;
  const main = site.name.slice(0, dot);
  text(main, 94, 51, 24, "display", C.white);
  text(site.name.slice(dot), 94 + width(main, 24, "display"), 51, 24, "display", C.pink);
  text(shop.en.address, 94, 68, 9, "sans", C.white);
  text(`${shop.phoneShown}  ·  ${site.supportEmail}`, 94, 81, 9, "sans", C.white);
  text(`PAN ${shop.pan}`, 94, 94, 9, "sans", C.white);

  // Which bill
  let y = 118;
  text(title, M, y + 36, 19, "display");
  text(showDate(sale.created_at, true), M, y + 53, 9.5, "sans", C.soft);
  const state = sale.cancelled_at ? "CANCELLED" : "PAID";
  const stateWidth = width(state, 10, "bold") + 22;
  box(right - stateWidth, y + 20, stateWidth, 21, sale.cancelled_at ? C.brand : C.ok);
  text(state, right - stateWidth / 2, y + 34, 10, "bold", C.white, "center");
  text(`Paid with ${words.payments[sale.payment_method]}`, right, y + 53, 9.5, "sans", C.soft, "right");
  y += 74;

  // What was bought
  box(M, y, W - 2 * M, 22);
  text("Item", M + 8, y + 14.5, 9, "bold", C.soft);
  text("Qty", COL.qty, y + 14.5, 9, "bold", C.soft, "right");
  text("Price", COL.price, y + 14.5, 9, "bold", C.soft, "right");
  text("Amount", right - 8, y + 14.5, 9, "bold", C.soft, "right");
  y += 24;
  for (const r of rows) {
    r.lines.forEach((l, n) => text(l, M + 8, y + 15 + n * 13, 10, "bold"));
    text(String(r.quantity), COL.qty, y + 15, 10, "sans", C.ink, "right");
    text(formatNPR(r.unit_price), COL.price, y + 15, 10, "sans", C.ink, "right");
    text(formatNPR(r.unit_price * r.quantity), right - 8, y + 15, 10, "bold", C.ink, "right");
    y += r.lines.length * 13 + 24;
    text(`${variantName(r)}  ·  ${r.code}`, M + 8, y - 9.5, 8.5, "sans", C.soft);
    box(M, y - 1, W - 2 * M, 0.7, C.line);
  }

  // What was paid
  y += 8;
  if (sale.discount > 0) {
    text("Subtotal", 236, y + 12, 10, "sans", C.soft);
    text(formatNPR(sale.subtotal), right - 8, y + 12, 10, "sans", C.ink, "right");
    text("Discount", 236, y + 28, 10, "sans", C.soft);
    text(`−${formatNPR(sale.discount)}`, right - 8, y + 28, 10, "sans", C.brand, "right");
    y += 36;
  }
  box(226, y, right - 226, 32, C.night);
  text("Total", 236, y + 20.5, 11, "bold", C.white);
  text(formatNPR(sale.total), right - 8, y + 21.5, 15, "display", C.white, "right");

  // What came back later
  returns.forEach((r, n) => {
    const swap = r.goods_return_items.some((i) => i.direction === "out");
    const money = r.money === 0 ? "" : r.money > 0 ? `, ${formatNPR(r.money)} given back` : `, ${formatNPR(-r.money)} paid extra`;
    text(`${swap ? "Exchange" : "Return"} on ${showDate(r.created_at)}${money}`, right - 8, y + 48 + n * 15, 9.5, "sans", C.soft, "right");
  });

  // Where to find us
  y = H - 188;
  box(0, y, W, 188);
  text(sale.cancelled_at ? "This bill is no longer valid." : "Thank you for shopping with us!", M, y + 32, 14, "display");
  const host = site.url.replace(/^https?:\/\//, "");
  text("Shop online", M, y + 52, 9, "sans", C.soft);
  text(host, M, y + 66, 11, "bold", C.brand);
  link(M, y + 54, width(host, 11, "bold"), 17, site.url);

  const pages = (["facebook", "instagram", "tiktok", "youtube"] as const).filter((k) => social[k]);
  pages.forEach((k, n) => {
    const x = M, top = y + 80 + n * 22;
    page.drawCircle({ x: x + 8, y: H - top - 8, size: 8, color: C.ink });
    const icon = { x: x + 2, y: H - top - 2, scale: 0.5 };
    if (k === "instagram") {
      page.drawSvgPath("M8.6 4h6.8A4.600 4.600 0 0 1 20 8.600v6.800A4.600 4.600 0 0 1 15.400 20H8.600A4.600 4.600 0 0 1 4 15.400V8.600A4.600 4.600 0 0 1 8.600 4Z", { ...icon, borderColor: C.white, borderWidth: 2 });
      page.drawCircle({ x: x + 8, y: H - top - 8, size: 1.85, borderColor: C.white, borderWidth: 1 });
      page.drawCircle({ x: x + 10.3, y: H - top - 5.7, size: 0.6, color: C.white });
    } else page.drawSvgPath(SOCIAL_PATHS[k], { ...icon, color: C.white });
    const handle = decodeURIComponent(new URL(social[k]).pathname).replace(/\/$/, "").split("/").pop()!.replace(/^@?/, "@");
    text(handle, x + 23, top + 11.5, 9.5);
    link(x, top - 2, 26 + width(handle, 9.5), 20, social[k]);
  });

  // QR to the shop
  const qr = qrcode(0, "M");
  qr.addData(site.url);
  qr.make();
  const count = qr.getModuleCount(), side = 106, left = right - side, top = y + 48, cell = (side - 14) / count;
  box(left, top, side, side, C.white);
  let dots = "";
  for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) dots += `M${c} ${r}h1v1h-1Z`;
  page.drawSvgPath(dots, { x: left + 7, y: H - top - 7, scale: cell, color: C.night });
  link(left, top, side, side, site.url);
  text("Scan to visit our shop", left + side / 2, top + side + 13, 8.5, "sans", C.soft, "center");

  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseNone"));
  return doc.save();
}
