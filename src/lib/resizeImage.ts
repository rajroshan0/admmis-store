/**
 * Shrinks a photo in the browser before upload (phones take 3–8 MB pictures).
 * Returns a WebP/JPEG Blob no wider than `maxSide` pixels. `seeThrough` keeps a transparent background, as PNG.
 * `jpeg` gives a JPEG, which every other app can show.
 */
export async function resizeImage(file: File, maxSide = 1600, quality = 0.85, seeThrough = false, jpeg = false): Promise<{ blob: Blob; ext: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unsupported");
  if (jpeg) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  if (seeThrough) {
    const png = await toBlob("image/png");
    if (!png) throw new Error("could not encode image");
    return { blob: png, ext: "png" };
  }
  const webp = jpeg ? null : await toBlob("image/webp");
  if (webp && webp.type === "image/webp") return { blob: webp, ext: "webp" };
  const jpg = await toBlob("image/jpeg");
  if (!jpg) throw new Error("could not encode image");
  return { blob: jpg, ext: "jpg" };
}
