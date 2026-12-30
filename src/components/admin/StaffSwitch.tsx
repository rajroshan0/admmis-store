"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Lets a person use the Sell page, or stops them. It never gives the admin area. */
export default function StaffSwitch({ userId, on }: { userId: string; on: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function change() {
    if (!on && !window.confirm("Let this person sell in the shop? They can make sales and see shop prices and stock. They can't see cost prices, customers, reports or other people's sales.")) return;
    setBusy(true);
    const staff = createClient().from("shop_staff");
    const { error } = on ? await staff.delete().eq("user_id", userId) : await staff.insert({ user_id: userId });
    setBusy(false);
    setFailed(Boolean(error) && error!.code !== "23505");
    router.refresh();
  }

  return (
    <section className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <p className="text-sm"><b className="block font-semibold">Shop staff</b>{on ? "This person can sell in the shop." : "This person can't sell in the shop."}</p>
      <button type="button" disabled={busy} onClick={() => void change()} className="btn-ghost">{on ? "Stop selling" : "Let this person sell"}</button>
      {failed && <p role="alert" className="w-full text-sm font-medium text-brand-dark">Could not save. Please try again.</p>}
    </section>
  );
}
