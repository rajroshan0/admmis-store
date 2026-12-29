import { after, NextResponse } from "next/server";
import { z } from "zod";
import { aiFashionLimits, isAiFashionEnabled } from "@/lib/aiFashionServer";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CONSENT_VERSION,
  PRIVATE_TRYON_BUCKET,
  getProviderImageResponse,
  getPeopleImages,
  getTryOnProduct,
  getUserForRequest,
  imageExtension,
  isPersonalTryOnEnabled,
  quotaDayInKathmandu,
  signedPrivateImage,
  tryOnLimits,
  type TryOnProduct,
} from "@/lib/personalTryonServer";
import type { TryOnItem } from "@/lib/tryon";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

const requestSchema = z.object({
  subject: z.enum(["woman", "man", "couple"]),
  ownPhoto: z.boolean(),
  items: z.array(z.object({ productId: z.string().uuid(), color: z.string().trim().min(1).max(80) })).min(1).max(2),
  consent: z.boolean(),
  idempotencyKey: z.string().uuid(),
  /** The page that asks. AI Fashion has its own daily limit, and one person can wear two pieces there. */
  source: z.enum(["studio", "ai_fashion"]).default("studio"),
})
  .refine((value) => !value.ownPhoto || value.consent, { path: ["consent"] })
  .refine((value) => value.subject === "couple" || value.source === "ai_fashion" || value.items.length === 1, { path: ["items"] });

function safeFailureCode(error: unknown) {
  const value = error instanceof Error ? error.message : "generation_failed";
  return /^[a-z0-9_]{3,48}$/.test(value) ? value : "generation_failed";
}

async function processTryOn(jobId: string, userId: string, quotaDay: string) {
  const admin = createAdminClient();
  const { data: job, error: jobError } = await admin.from("personal_tryon_jobs")
    .select("id,items,status,subject,own_photo").eq("id", jobId).eq("user_id", userId).maybeSingle();
  if (jobError || !job || job.status !== "reserved") return;

  try {
    const people = await getPeopleImages(job.subject, job.own_photo, userId);
    const garments = await Promise.all((job.items as TryOnItem[]).map((item) => getTryOnProduct(item.productId, item.color)));

    const { globalLimit } = tryOnLimits();
    const { data: dispatch, error: dispatchError } = await admin.rpc("dispatch_personal_tryon", {
      p_job_id: jobId,
      p_user_id: userId,
      p_quota_day: quotaDay,
      p_global_limit: globalLimit,
    });
    if (dispatchError || dispatch !== "dispatched") {
      if (dispatch === "global_limit") throw new Error("global_daily_limit");
      return;
    }

    const output = await getProviderImageResponse(job.subject, people, garments);
    const outputPath = `${userId}/looks/${jobId}.${imageExtension(output.mimeType)}`;
    const { error: uploadError } = await admin.storage.from(PRIVATE_TRYON_BUCKET)
      .upload(outputPath, output.data, { contentType: output.mimeType, cacheControl: "0", upsert: false });
    if (uploadError) throw new Error("result_save_failed");

    const { error: updateError } = await admin.from("personal_tryon_jobs").update({
      status: "succeeded", result_path: outputPath, failure_code: null, completed_at: new Date().toISOString(),
    }).eq("id", jobId).eq("user_id", userId);
    if (updateError) {
      await admin.storage.from(PRIVATE_TRYON_BUCKET).remove([outputPath]);
      throw new Error("result_save_failed");
    }
  } catch (error) {
    const failureCode = safeFailureCode(error);
    await admin.from("personal_tryon_jobs").update({
      status: "failed", failure_code: failureCode, completed_at: new Date().toISOString(),
    }).eq("id", jobId).eq("user_id", userId).in("status", ["reserved", "dispatching"]);
    // Error identifiers only: never log user images, prompts, access URLs or provider bodies.
    console.error("Personal try-on job failed", { jobId, reason: failureCode });
  }
}

export async function GET(request: Request) {
  if (!isPersonalTryOnEnabled()) return NextResponse.json({ enabled: false });
  const user = await getUserForRequest();
  if (!user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  const admin = createAdminClient();
  const day = quotaDayInKathmandu();
  const source = new URL(request.url).searchParams.get("source") === "ai_fashion" ? "ai_fashion" : "studio";
  // Before 009_ai_fashion.sql has run there is one kind of picture and no hearts.
  const separate = isAiFashionEnabled();
  const userLimit = separate && source === "ai_fashion" ? aiFashionLimits().pictures : tryOnLimits().userLimit;
  const counted = admin.from("personal_tryon_jobs").select("id", { count: "exact", head: true }).eq("user_id", user.id)
    .eq("quota_day", day).in("status", ["reserved", "dispatching", "succeeded"]);
  const now = Date.now();
  await Promise.all([
    admin.from("personal_tryon_jobs").update({
      status: "failed", failure_code: "job_timeout", completed_at: new Date().toISOString(),
    }).eq("user_id", user.id).eq("quota_day", day).eq("status", "reserved")
      .lt("created_at", new Date(now - 10 * 60 * 1000).toISOString()),
    admin.from("personal_tryon_jobs").update({
      status: "failed", failure_code: "job_timeout", completed_at: new Date().toISOString(),
    }).eq("user_id", user.id).eq("quota_day", day).eq("status", "dispatching")
      .lt("dispatched_at", new Date(now - 8 * 60 * 1000).toISOString()),
  ]);
  const [{ data: photos, error: photosError }, { data: jobs, error: jobsError }, { count, error: countError }] = await Promise.all([
    admin.from("personal_tryon_photos").select("slot,photo_path").eq("user_id", user.id),
    admin.from("personal_tryon_jobs").select("*")
      .eq("user_id", user.id).is("deleted_at", null).order("created_at", { ascending: false }).limit(12),
    separate ? counted.eq("source", source) : counted,
  ]);
  if (photosError || jobsError || countError) return NextResponse.json({ error: "tryon_unavailable" }, { status: 503 });
  const photoUrls = Object.fromEntries(await Promise.all(
    (photos ?? []).map(async (photo) => [photo.slot, await signedPrivateImage(photo.photo_path)] as const),
  ));
  const looks = await Promise.all((jobs ?? []).map(async (job) => ({
    id: job.id,
    items: job.items,
    subject: job.subject,
    status: job.status,
    createdAt: job.created_at,
    liked: job.liked === true,
    imageUrl: job.status === "succeeded" ? await signedPrivateImage(job.result_path) : null,
  })));
  return NextResponse.json({
    enabled: isPersonalTryOnEnabled(),
    photos: photoUrls,
    looks,
    remaining: Math.max(0, userLimit - (count ?? 0)),
    limit: userLimit,
    resetTimezone: process.env.TRYON_TIMEZONE || "Asia/Kathmandu",
  });
}

export async function POST(request: Request) {
  if (!isPersonalTryOnEnabled()) return NextResponse.json({ error: "feature_not_enabled" }, { status: 503 });
  if (!process.env.ANYAIGC_API_KEY || process.env.ANYAIGC_API_KEY === "YOUR_EXISTING_API_KEY") {
    return NextResponse.json({ error: "provider_not_configured" }, { status: 503 });
  }
  const user = await getUserForRequest();
  if (!user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "invalid_request" }, { status: 400 }); }
  const parsed = requestSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { subject, ownPhoto, idempotencyKey, source } = parsed.data;
  if (source === "ai_fashion" && !isAiFashionEnabled()) return NextResponse.json({ error: "feature_not_enabled" }, { status: 503 });
  const admin = createAdminClient();
  if (ownPhoto) {
    const { data: photo, error: photoError } = await admin.from("personal_tryon_photos").select("slot")
      .eq("user_id", user.id).in("slot", subject === "couple" ? ["couple_1", "couple_2"] : ["me"]).limit(1);
    if (photoError) return NextResponse.json({ error: "tryon_unavailable" }, { status: 503 });
    if (photo.length === 0) return NextResponse.json({ error: "profile_photo_required" }, { status: 409 });
  }
  let products: TryOnProduct[];
  try { products = await Promise.all(parsed.data.items.map((item) => getTryOnProduct(item.productId, item.color))); }
  catch (error) {
    const reason = safeFailureCode(error);
    console.error("Personal try-on not started", { reason });
    return NextResponse.json({ error: reason }, { status: reason.includes("unavailable") ? 404 : 400 });
  }
  // A couple's two pieces are one for her and one for him. One person's two pieces are different ones.
  if (products.length === 2 && (subject === "couple"
    ? products[0].wearer === products[1].wearer
    : products[0].wearer !== products[1].wearer || products[0].productId === products[1].productId)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const items: TryOnItem[] = products.map((p) => ({
    productId: p.productId, slug: p.productSlug, name: p.productName, color: p.color, wearer: p.wearer,
  }));
  const day = quotaDayInKathmandu();
  const forAiFashion = source === "ai_fashion";
  const { data, error } = await admin.rpc(forAiFashion ? "reserve_tryon_picture" : "reserve_personal_tryon", {
    p_user_id: user.id,
    p_subject: subject,
    p_own_photo: ownPhoto,
    p_items: items,
    p_consent_version: ownPhoto ? CONSENT_VERSION : "none",
    p_idempotency_key: idempotencyKey,
    p_quota_day: day,
    p_user_limit: forAiFashion ? aiFashionLimits().pictures : tryOnLimits().userLimit,
    ...(forAiFashion && { p_source: source }),
  });
  if (error || !data?.job_id) {
    const code = error?.message.includes("personal_tryon_daily_limit") ? "daily_limit_reached"
      : error?.message.includes("personal_tryon_failure_throttle") ? "retry_limit_reached" : "tryon_unavailable";
    if (code === "tryon_unavailable") console.error("Personal try-on not started", { reason: error?.code ?? code });
    const status = code === "daily_limit_reached" || code === "retry_limit_reached" ? 429 : 503;
    return NextResponse.json({ error: code }, { status });
  }
  const jobId = data.job_id as string;
  const status = data.status as string;
  if (status === "reserved") after(() => processTryOn(jobId, user.id, day));
  return NextResponse.json({ jobId, status }, { status: status === "succeeded" ? 200 : 202 });
}
