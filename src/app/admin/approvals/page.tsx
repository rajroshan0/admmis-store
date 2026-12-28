import Approvals, { type Approval } from "@/components/admin/Approvals";
import PageTitle from "@/components/admin/PageTitle";
import { getTeam } from "@/lib/admin";
import { linkedFrom } from "@/lib/adminLinks";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Approvals" };

const COLUMNS = "id, kind, title, details, amount, status, answer, asked_by, decided_by, created_at, decided_at, order:orders(id, order_number), product:products(id, name_en)";

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ order?: string; product?: string }> }) {
  const { supabase, user } = await requireAdmin();
  const [waiting, decided, team, linked] = await Promise.all([
    supabase.from("approvals").select(COLUMNS).eq("status", "waiting").order("created_at").limit(200),
    supabase.from("approvals").select(COLUMNS).neq("status", "waiting").order("decided_at", { ascending: false }).limit(50),
    getTeam(supabase),
    linkedFrom(supabase, await searchParams),
  ]);
  return (
    <div>
      <PageTitle title="Approvals" sub="Ask before a refund, a big discount or a purchase. This keeps a record of who said yes; it does not change the order or price by itself." />
      <Approvals
        key={linked.order?.id ?? linked.product?.id ?? "all"}
        waiting={(waiting.data ?? []) as unknown as Approval[]} decided={(decided.data ?? []) as unknown as Approval[]}
        team={team} me={user.id} linked={linked}
      />
    </div>
  );
}
