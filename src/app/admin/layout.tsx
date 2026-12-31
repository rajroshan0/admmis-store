import type { Metadata } from "next";
import AdminNav from "@/components/AdminNav";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase } = await requireAdmin(); // non-admins get a 404, logged-out visitors go to /login
  const count = { count: "exact" as const, head: true };
  const [orders, tasks, approvals, reviews, reports, chats] = await Promise.all([
    supabase.from("orders").select("id", count).eq("status", "pending"),
    supabase.from("tasks").select("id", count).neq("status", "done"),
    supabase.from("approvals").select("id", count).eq("status", "waiting"),
    supabase.from("reviews").select("id", count).eq("status", "waiting"),
    supabase.from("review_reports").select("id", count),
    supabase.from("shop_chats").select("user_id", count).eq("last_from_shop", false),
  ]);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:grid lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:gap-10 lg:py-8">
      <AdminNav counts={{ orders: orders.count ?? 0, reviews: (reviews.count ?? 0) + (reports.count ?? 0), tasks: tasks.count ?? 0, approvals: approvals.count ?? 0, chats: chats.count ?? 0 }} />
      <div className="min-w-0 pt-5 lg:pt-0">
        {/* A missing table gives no error for a count, only no number. */}
        {tasks.count === null && (
          <p className="mb-6 rounded-xl bg-marigold-light px-4 py-3 text-sm">
            <b>One step left:</b> run <code>supabase/migrations/006_admin_area.sql</code> in Supabase → SQL Editor. Until then,
            tasks, approvals, notes, delivery tracking, cost prices and AI photos can’t be saved.
          </p>
        )}
        {reviews.count === null && (
          <p className="mb-6 rounded-xl bg-marigold-light px-4 py-3 text-sm">
            <b>One step left:</b> run <code>supabase/migrations/007_favourites_reviews.sql</code> in Supabase → SQL Editor. Until then,
            hearts and reviews can’t be saved.
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
