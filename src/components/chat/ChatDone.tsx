"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** For a last "thank you": takes the chat off the waiting list without an answer. */
export default function ChatDone({ customer }: { customer: string }) {
  const router = useRouter();
  const [state, setState] = useState<"" | "busy" | "failed">("");
  async function done() {
    setState("busy");
    const { error } = await createClient().rpc("chat_done", { p_customer: customer });
    setState(error ? "failed" : "");
    router.refresh();
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" disabled={state === "busy"} onClick={() => void done()} className="min-h-[44px] text-sm font-medium underline underline-offset-4">No answer needed</button>
      {state === "failed" && <span role="alert" className="text-sm text-brand-dark">Not saved. Try again.</span>}
    </span>
  );
}
