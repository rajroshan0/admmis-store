import PageTitle from "@/components/admin/PageTitle";
import TaskBoard, { type Task } from "@/components/admin/TaskBoard";
import { getTeam } from "@/lib/admin";
import { linkedFrom } from "@/lib/adminLinks";
import { nepalDay } from "@/lib/adminShared";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Tasks" };

const COLUMNS = "id, title, details, status, urgent, due_date, assignee, order:orders(id, order_number), product:products(id, name_en)";

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ order?: string; product?: string }> }) {
  const { supabase, user } = await requireAdmin();
  const [open, done, team, linked] = await Promise.all([
    supabase.from("tasks").select(COLUMNS).neq("status", "done")
      .order("urgent", { ascending: false }).order("due_date", { ascending: true, nullsFirst: false }).order("created_at").limit(500),
    supabase.from("tasks").select(COLUMNS).eq("status", "done").order("done_at", { ascending: false }).limit(20),
    getTeam(supabase),
    linkedFrom(supabase, await searchParams),
  ]);
  return (
    <div>
      <PageTitle title="Tasks" sub="Share the work, and see who is doing what." />
      <TaskBoard
        key={linked.order?.id ?? linked.product?.id ?? "all"}
        tasks={[...(open.data ?? []), ...(done.data ?? [])] as unknown as Task[]}
        team={team} me={user.id} linked={linked} today={nepalDay()}
      />
    </div>
  );
}
