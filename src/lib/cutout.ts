import "server-only";
import sharp from "sharp";
import type { Backdrop } from "@/lib/photoPrompts";

/** Turns the plain backdrop transparent, keeping soft edges such as hair. Throws "backdrop" if it isn't plain. */
export async function removeBackdrop(input: Uint8Array, backdrop: Backdrop): Promise<Buffer> {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  // How much of the backdrop's colour a pixel holds: 0 for skin, white, grey and black.
  const tint = (i: number) =>
    backdrop === "green" ? data[i + 1] - Math.max(data[i], data[i + 2]) : Math.min(data[i], data[i + 2]) - data[i + 1];

  // The top edge and the upper half of both sides never touch the person or the garment.
  const edge: number[] = [];
  for (let x = 0; x < width; x += 4) edge.push(tint(x * 4));
  for (let y = 0; y < height / 2; y += 4) edge.push(tint(y * width * 4), tint((y * width + width - 1) * 4));
  edge.sort((a, b) => a - b);
  const full = edge[Math.floor(edge.length / 2)];
  if (full < 90 || edge[Math.floor(edge.length * 0.1)] < full * 0.6) throw new Error("backdrop");

  let solid = 0;
  for (let i = 0; i < data.length; i += 4) {
    const t = tint(i);
    const alpha = 1 - Math.min(1, Math.max(0, (t / full - 0.12) / 0.6));
    if (alpha > 0.5) solid++;
    if (alpha < 1 && t > 0) {
      // Takes the backdrop's glow off half-transparent edges.
      if (backdrop === "green") data[i + 1] -= t;
      else {
        data[i] -= t;
        data[i + 2] -= t;
      }
    }
    data[i + 3] = Math.round(alpha * 255);
  }
  const share = solid / (width * height);
  if (share < 0.04 || share > 0.8) throw new Error("backdrop");
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

/** Removes any other plain backdrop, such as white, working inwards from the edges so that white clothes stay. */
async function removePlain(input: Uint8Array): Promise<Buffer> {
  const { data, info } = await sharp(input).removeAlpha().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const edge: number[] = [];
  for (let x = 0; x < width; x += 4) edge.push(x);
  for (let y = 0; y < height / 2; y += 4) edge.push(y * width, y * width + width - 1);
  const middle = (c: number) => edge.map((p) => data[p * 4 + c]).sort((a, b) => a - b)[Math.floor(edge.length / 2)];
  const plain = [middle(0), middle(1), middle(2)];
  const distance = (p: number) => Math.max(...plain.map((v, c) => Math.abs(data[p * 4 + c] - v)));
  // As strict as the picture allows, so that white shoes on an almost white backdrop survive.
  const noise = edge.map(distance).sort((a, b) => a - b)[Math.floor(edge.length * 0.92)];
  if (noise >= 20) throw new Error("backdrop");
  const limit = noise + 4;

  const outside = new Uint8Array(width * height);
  const queue: number[] = [];
  const visit = (p: number) => {
    if (outside[p] || distance(p) >= limit) return;
    outside[p] = 1;
    queue.push(p);
  };
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (queue.length > 0) {
    const p = queue.pop()!;
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < width * (height - 1)) visit(p + width);
  }

  let solid = 0;
  for (let p = 0; p < outside.length; p++) {
    if (outside[p]) { data[p * 4 + 3] = 0; continue; }
    solid++;
    const x = p % width;
    const onEdge = (x > 0 && outside[p - 1]) || (x < width - 1 && outside[p + 1]) || outside[p - width] || outside[p + width];
    if (!onEdge) continue;
    // The outline is a mix of subject and backdrop: makes it half see-through and takes the backdrop's colour out.
    const alpha = Math.min(1, Math.max(0.35, distance(p) / 110));
    plain.forEach((v, c) => { data[p * 4 + c] = Math.min(255, Math.max(0, (data[p * 4 + c] - v * (1 - alpha)) / alpha)); });
    data[p * 4 + 3] = Math.round(alpha * 255);
  }
  const share = solid / outside.length;
  if (share < 0.04 || share > 0.85) throw new Error("backdrop");
  return sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

/** Cuts out a picture made anywhere: already see-through, on green or magenta, or on any plain colour. */
export async function cutOut(input: Uint8Array): Promise<Buffer> {
  const image = await sharp(input).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).ensureAlpha().png().toBuffer();
  const { data, info } = await sharp(image).extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  const top = data.subarray(0, info.width);
  if (top.filter((a) => a < 20).length > info.width * 0.6) return image;
  for (const backdrop of ["green", "magenta"] as const) {
    try {
      return await removeBackdrop(image, backdrop);
    } catch {
      // Not on this colour.
    }
  }
  return removePlain(image);
}

async function subjectBox(image: Uint8Array) {
  const { data, info } = await sharp(image).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  let [left, top, right, bottom] = [info.width, info.height, -1, -1];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[y * info.width + x] < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right < 0) throw new Error("backdrop");
  return { left, top, width: right - left + 1, height: bottom - top + 1, canvas: { width: info.width, height: info.height } };
}

/** Places the person exactly where the shop's model stands, so changing outfits on the landing page doesn't jump. */
export async function standLike(person: Uint8Array, model: Uint8Array): Promise<Buffer> {
  const [from, to] = await Promise.all([subjectBox(person), subjectBox(model)]);
  if (from.height < from.width * 1.7) throw new Error("not_full_body");
  const { width: W, height: H } = to.canvas;
  const cut = await sharp(person)
    .extract({ left: from.left, top: from.top, width: from.width, height: from.height })
    .resize({ width: W, height: to.height, fit: "inside", withoutEnlargement: false })
    .toBuffer({ resolveWithObject: true });
  const left = Math.round(to.left + to.width / 2 - cut.info.width / 2);
  return sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: cut.data, left: Math.min(W - cut.info.width, Math.max(0, left)), top: to.top + to.height - cut.info.height }])
    .webp({ quality: 80, alphaQuality: 90, effort: 5 })
    .toBuffer();
}

/** The garment alone, trimmed so that it hangs straight from the rail. */
export async function trimGarment(garment: Uint8Array): Promise<Buffer> {
  const { left, top, width, height } = await subjectBox(garment);
  return sharp(garment)
    .extract({ left, top, width, height })
    .resize({ width: 380, height: 500, fit: "inside" })
    .webp({ quality: 80, alphaQuality: 90, effort: 5 })
    .toBuffer();
}
