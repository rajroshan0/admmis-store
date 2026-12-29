import { NextResponse } from "next/server";
import { isAiFashionEnabled } from "@/lib/aiFashionServer";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserForRequest, signedPrivateImage, PRIVATE_TRYON_BUCKET, isPersonalTryOnEnabled } from "@/lib/personalTryonServer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  if (!isPersonalTryOnEnabled()) return NextResponse.json({ error: "feature_not_enabled" }, { status: 503 });
  const user = await getUserForRequest();
  if (!user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  const { id } = await params;
  const admin = createAdminClient();
  const { data: initial, error: initialError } = await admin.from("personal_tryon_jobs")
    .select("status,created_at,dispatched_at").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (initialError) return NextResponse.json({ error: "tryon_unavailable" }, { status: 503 });
  const now = Date.now();
  const createdAt = initial?.created_at ? new Date(initial.created_at).getTime() : now;
  const dispatchedAt = initial?.dispatched_at ? new Date(initial.dispatched_at).getTime() : now;
  const expired = initial?.status === "reserved" && now - createdAt > 10 * 60 * 1000 ||
    initial?.status === "dispatching" && now - dispatchedAt > 8 * 60 * 1000;
  if (expired) {
    await admin.from("personal_tryon_jobs").update({
      status: "failed", failure_code: "job_timeout", completed_at: new Date().toISOString(),
    }).eq("id", id).eq("user_id", user.id).in("status", ["reserved", "dispatching"]);
  }
  const { data: job, error } = await admin.from("personal_tryon_jobs")
    .select("id,items,status,result_path,failure_code,created_at,deleted_at")
    .eq("id", id).eq("user_id", user.id).is("deleted_at", null).maybeSingle();
  if (error) return NextResponse.json({ error: "tryon_unavailable" }, { status: 503 });
  if (!job) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({
    jobId: job.id,
    items: job.items,
    status: job.status,
    failureCode: job.failure_code,
    imageUrl: job.status === "succeeded" ? await signedPrivateImage(job.result_path) : null,
  });
}

/** The customer's heart on one of their own pictures. */
export async function PATCH(request: Request, { params }: Context) {
  if (!isAiFashionEnabled()) return NextResponse.json({ error: "feature_not_enabled" }, { status: 503 });
  const user = await getUserForRequest();
  if (!user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (typeof body?.liked !== "boolean") return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { data, error } = await createAdminClient().from("personal_tryon_jobs").update({ liked: body.liked })
    .eq("id", (await params).id).eq("user_id", user.id).eq("status", "succeeded").is("deleted_at", null).select("id");
  if (error) return NextResponse.json({ error: "tryon_unavailable" }, { status: 503 });
  return data.length > 0 ? NextResponse.json({ liked: body.liked }) : NextResponse.json({ error: "not_found" }, { status: 404 });
}

export async function DELETE(_request: Request, { params }: Context) {
  if (!isPersonalTryOnEnabled()) return NextResponse.json({ error: "feature_not_enabled" }, { status: 503 });
  const user = await getUserForRequest();
  if (!user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  const { id } = await params;
  const admin = createAdminClient();
  const { data: job, error } = await admin.from("personal_tryon_jobs")
    .select("id,status,result_path,deleted_at").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "tryon_unavailable" }, { status: 503 });
  if (!job || job.deleted_at) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (job.status === "reserved" || job.status === "dispatching") {
    return NextResponse.json({ error: "generation_in_progress" }, { status: 409 });
  }
  if (job.result_path) {
    const { error: storageError } = await admin.storage.from(PRIVATE_TRYON_BUCKET).remove([job.result_path]);
    if (storageError) return NextResponse.json({ error: "image_delete_failed" }, { status: 503 });
  }
  const { error: updateError } = await admin.from("personal_tryon_jobs").update({
    result_path: null,
    deleted_at: new Date().toISOString(),
  }).eq("id", id).eq("user_id", user.id);
  if (updateError) return NextResponse.json({ error: "image_delete_failed" }, { status: 503 });
  return NextResponse.json({ deleted: true });
}
