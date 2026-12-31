"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ReturnsCopy } from "@/lib/returnsCopy";
import { refreshShop } from "@/lib/refreshShop";
import { createClient } from "@/lib/supabase/client";

export default function UndoReturn({ id, words }: { id: string; words: ReturnsCopy }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function undo() {
    if (!window.confirm(words.undoAsk)) return;
    setBusy(true);
    const { error } = await createClient().rpc("undo_return", { p_id: id });
    void refreshShop();
    setBusy(false);
    // Already undone, for example after a lost answer: the page shows it.
    if (error && !error.message.includes("cannot_undo")) window.alert(error.message.includes("already_sold") ? words.sold : words.failed);
    router.refresh();
  }

  return <button type="button" disabled={busy} onClick={() => void undo()} className="min-h-[44px] px-2 font-medium underline underline-offset-4">{words.undo}</button>;
}
