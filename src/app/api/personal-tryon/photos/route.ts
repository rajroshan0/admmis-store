import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  MAX_IMAGE_BYTES,
  PRIVATE_TRYON_BUCKET,
  getUserForRequest,
  imageExtension,
  isPersonalTryOnEnabled,
  validateImage,
} from "@/lib/personalTryonServer";
import { PHOTO_SLOTS, type PhotoSlot } from "@/lib/tryon";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function photoSlot(value: unknown): PhotoSlot | null {
  return PHOTO_SLOTS.find((slot) => slot === value) ?? null;
}

export async function POST(request: Request) {
  if (!isPersonalTryOnEnabled()) return NextResponse.json({ error: "feature_not_enabled" }, { status: 503 });
  const user = await getUserForRequest();
  if (!user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "invalid_image" }, { status: 400 }); }
  const slot = photoSlot(form.get("slot"));
  const file = form.get("photo");
  if (!slot) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: "invalid_image" }, { status: 400 });
  if (file.size < 100 || file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "image_size_invalid" }, { status: 413 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = validateImage(bytes, file.type);
  if (!mimeType) return NextResponse.json({ error: "image_type_invalid" }, { status: 415 });

  const admin = createAdminClient();
  const { data: current, error: currentError } = await admin.from("personal_tryon_photos")
    .select("photo_path").eq("user_id", user.id).eq("slot", slot).maybeSingle();
  if (currentError) return NextResponse.json({ error: "profile_unavailable" }, { status: 503 });
  const path = `${user.id}/photos/${crypto.randomUUID()}.${imageExtension(mimeType)}`;
  const { error: uploadError } = await admin.storage.from(PRIVATE_TRYON_BUCKET)
    .upload(path, bytes, { contentType: mimeType, cacheControl: "0", upsert: false });
  if (uploadError) return NextResponse.json({ error: "photo_save_failed" }, { status: 503 });
  const { error: saveError } = await admin.from("personal_tryon_photos").upsert({
    user_id: user.id, slot, photo_path: path, updated_at: new Date().toISOString(),
  });
  if (saveError) {
    await admin.storage.from(PRIVATE_TRYON_BUCKET).remove([path]);
    return NextResponse.json({ error: "photo_save_failed" }, { status: 503 });
  }
  if (current?.photo_path && current.photo_path !== path) {
    await admin.storage.from(PRIVATE_TRYON_BUCKET).remove([current.photo_path]);
  }
  const { data: signed } = await admin.storage.from(PRIVATE_TRYON_BUCKET).createSignedUrl(path, 600);
  return NextResponse.json({ imageUrl: signed?.signedUrl ?? null });
}

export async function DELETE(request: Request) {
  if (!isPersonalTryOnEnabled()) return NextResponse.json({ error: "feature_not_enabled" }, { status: 503 });
  const user = await getUserForRequest();
  if (!user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  const slot = photoSlot(new URL(request.url).searchParams.get("slot"));
  if (!slot) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const admin = createAdminClient();
  const { data: profile, error } = await admin.from("personal_tryon_photos")
    .select("photo_path").eq("user_id", user.id).eq("slot", slot).maybeSingle();
  if (error) return NextResponse.json({ error: "profile_unavailable" }, { status: 503 });
  if (profile?.photo_path) {
    const { error: removeError } = await admin.storage.from(PRIVATE_TRYON_BUCKET).remove([profile.photo_path]);
    if (removeError) return NextResponse.json({ error: "photo_delete_incomplete" }, { status: 503 });
  }
  const { error: deleteRowError } = await admin.from("personal_tryon_photos").delete().eq("user_id", user.id).eq("slot", slot);
  if (deleteRowError) return NextResponse.json({ error: "photo_delete_failed" }, { status: 503 });
  return NextResponse.json({ deleted: true });
}
