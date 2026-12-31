"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshShop } from "@/lib/refreshShop";
import { createClient } from "@/lib/supabase/client";
import type { SellCopy } from "@/lib/sellCopy";

export default function CancelSale({ id, words }: { id: string; words: SellCopy }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function cancel() {
    if (!window.confirm(words.sale.cancelAsk)) return;
    setBusy(true);
    const { error } = await createClient().rpc("shop_cancel_sale", { p_id: id });
    void refreshShop();
    setBusy(false);
    // Already cancelled, for example after a lost answer: the page shows it.
    setFailed(Boolean(error) && !error!.message.includes("cannot_cancel"));
    router.refresh();
  }

  return (
    <div>
      <button type="button" disabled={busy} onClick={() => void cancel()} className="btn-danger">{words.sale.cancel}</button>
      {failed && <p role="alert" className="mt-2 text-sm font-medium text-brand-dark">{words.failed}</p>}
    </div>
  );
}
