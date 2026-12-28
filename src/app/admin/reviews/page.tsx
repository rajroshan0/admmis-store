import Link from "next/link";
import PageTitle from "@/components/admin/PageTitle";
import ReviewDesk, { type DeskReview, type Report } from "@/components/admin/ReviewDesk";
import { requireAdmin } from "@/lib/auth";
import { REVIEW_COLUMNS } from "@/lib/reviews";

export const metadata = { title: "Reviews" };

const TABS = [{ status: "waiting", label: "Waiting" }, { status: "shown", label: "Shown" }, { status: "hidden", label: "Hidden" }] as const;

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { supabase } = await requireAdmin();
  const asked = (await searchParams).status;
  const { status } = TABS.find((t) => t.status === asked) ?? TABS[0];
  const [{ data: reviews }, { data: reports }] = await Promise.all([
    supabase.from("reviews").select(`${REVIEW_COLUMNS}, products(name_en, slug)`).eq("status", status)
      .order("created_at", { ascending: status === "waiting" }).limit(100),
    supabase.from("review_reports").select("id, review_id, comment_id, created_at, reviews(author_name, body, products(name_en, slug)), review_comments(author_name, body)")
      .order("created_at", { ascending: false }).limit(100),
  ]);
  return (
    <div>
      <PageTitle title="Reviews" sub="A review is shown in the shop after one of you presses Show. Show honest bad reviews too; leave out only fake, rude or unsafe ones." />
      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => <Link key={t.status} href={`/admin/reviews?status=${t.status}`} aria-current={t.status === status ? "true" : undefined} className={`chip min-h-[44px] ${t.status === status ? "chip-active" : ""}`}>{t.label}</Link>)}
      </div>
      <ReviewDesk key={status} reviews={(reviews ?? []) as unknown as DeskReview[]} reports={(reports ?? []) as unknown as Report[]} />
    </div>
  );
}
