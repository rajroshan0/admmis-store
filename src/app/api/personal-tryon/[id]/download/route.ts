import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserForRequest, PRIVATE_TRYON_BUCKET, isPersonalTryOnEnabled } from "@/lib/personalTryonServer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  if (!isPersonalTryOnEnabled()) return NextResponse.json({ error: "feature_not_enabled" }, { status: 503 });
  const user = await getUserForRequest();
  if (!user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  const { id } = await params;
  const admin = createAdminClient();
  const { data: job, error } = await admin.from("personal_tryon_jobs")
    .select("result_path,deleted_at").eq("id", id).eq("user_id", user.id)
    .eq("status", "succeeded").is("deleted_at", null).maybeSingle();
  if (error) return NextResponse.json({ error: "tryon_unavailable" }, { status: 503 });
  if (!job?.result_path) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { data: image, error: storageError } = await admin.storage.from(PRIVATE_TRYON_BUCKET).download(job.result_path);
  if (storageError || !image) return NextResponse.json({ error: "image_unavailable" }, { status: 503 });
  const extension = job.result_path.split(".").pop()?.replace(/[^a-z0-9]/gi, "") || "webp";
  return new Response(image.stream(), {
    headers: {
      "Content-Type": image.type || "image/webp",
      "Content-Disposition": `attachment; filename="admmis-ai-look-${id}.${extension}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
