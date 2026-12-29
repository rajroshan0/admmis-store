"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Fault = { code?: string } | null;

/** Saves part of the signed-in customer's own profile. The database refuses anyone else's row. */
export const saveProfile = async (userId: string, values: object): Promise<Fault> =>
  (await createClient().from("profiles").update(values).eq("id", userId)).error;
export const saveDetails = async (userId: string, values: object): Promise<Fault> =>
  (await createClient().from("profile_details").upsert({ user_id: userId, ...values })).error;

/** Busy state and message of one form. `run` shows the text it is given back, or "saved". */
export function useSave(saved: string, failed: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(work: () => Promise<string | null>, done = saved) {
    setBusy(true);
    setMsg(null);
    const problem = await work().catch(() => failed);
    setBusy(false);
    setMsg({ ok: !problem, text: problem ?? done });
    if (!problem) router.refresh();
  }
  return { busy, msg, setMsg, run };
}
