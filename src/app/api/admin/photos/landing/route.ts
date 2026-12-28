import { NextResponse } from "next/server";
import { adminSession, prepareLandingPhoto } from "@/lib/aiPhotosServer";
import { MAX_IMAGE_BYTES, validateImage } from "@/lib/personalTryonServer";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

const REASONS: Record<string, string> = {
  backdrop: "The background couldn't be removed. Use a picture with a see-through background, or one plain colour behind it.",
  not_full_body: "The model must be visible from head to shoes in this picture.",
};

/** Takes the team's own picture for the landing page and cuts it out. Admins only; uses no AI balance. */
export async function POST(request: Request) {
  const session = await adminSession();
  if ("refused" in session) return refuse(session.refused!, session.status!);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES + 100_000) return refuse("This picture is too big.", 413);

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = form?.get("kind");
  const wearer = form?.get("wearer");
  if (!(file instanceof File) || (kind !== "worn" && kind !== "rail") || (kind === "worn" && wearer !== "woman" && wearer !== "man")) {
    return refuse("Something in the request was not valid.", 400);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!validateImage(bytes, file.type)) return refuse("Use a JPG, PNG or WebP picture under 10 MB.", 400);

  let picture: Buffer;
  try {
    picture = await prepareLandingPhoto(kind, wearer === "man" ? "man" : "woman", bytes);
  } catch (reason) {
    return refuse(REASONS[reason instanceof Error ? reason.message : ""] ?? "This picture could not be read.", 422);
  }
  const path = `${kind}/${crypto.randomUUID()}.webp`;
  const bucket = session.supabase.storage.from("product-images");
  const { error } = await bucket.upload(path, picture, { contentType: "image/webp", cacheControl: "31536000" });
  if (error) return refuse("The picture could not be saved. Please try again.", 503);
  return NextResponse.json({ url: bucket.getPublicUrl(path).data.publicUrl });
}
