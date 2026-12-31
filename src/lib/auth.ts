import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Asked once per page, however many parts of it need the answer. */
export const getSessionUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export async function requireUser(next: string) {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

/** Use at the top of every admin page and admin Server Action. */
export async function requireAdmin() {
  const supabase = await createClient();
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/admin");
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "admin") notFound();
  return { supabase, user };
}

/** Admins and shop staff. Staff can reach the Sell page only. */
export async function requireStaff() {
  const user = await requireUser("/sell");
  const supabase = await createClient();
  const [{ data: profile }, { data: staff }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase.from("shop_staff").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  const isAdmin = profile?.role === "admin";
  if (!isAdmin && !staff) notFound();
  return { supabase, user, isAdmin };
}

/** Only allow same-site relative redirects after login. Browsers read "/\site.com" and "/<tab>/site.com" as another site. */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !/^\/(?!\/)[^\\\t\r\n]*$/.test(next)) return fallback;
  return next;
}
