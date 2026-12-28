"use client";

import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

/** One list of favourites for all hearts on the page, read once. */
interface State {
  userId: string | null;
  ids: ReadonlySet<string>;
}

const EMPTY: State = { userId: null, ids: new Set() };
let state = EMPTY;
let started = false;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((tell) => tell());
};

async function load(userId: string | null) {
  if (userId === state.userId && userId !== null) return;
  set({ userId, ids: new Set() });
  if (!userId) return;
  const { data, error } = await createClient().from("favourites").select("product_id").limit(1000);
  if (state.userId !== userId) return;
  if (error) return;
  set({ ids: new Set([...state.ids, ...data.map((f) => f.product_id as string)]) });
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  if (!started) {
    started = true;
    // Supabase must not be called again inside this callback, so loading waits a moment.
    createClient().auth.onAuthStateChange((_event, session) => setTimeout(() => void load(session?.user.id ?? null), 0));
  }
  return () => listeners.delete(tell);
}

export const useFavourites = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);

/** Adds a favourite, and leaves it alone if it already is one. */
export const addFavourite = async (productId: string) => state.ids.has(productId) || toggleFavourite(productId);

/** Adds or removes a favourite. The heart changes at once and goes back if saving fails. */
export async function toggleFavourite(productId: string): Promise<boolean> {
  const on = !state.ids.has(productId);
  const change = (add: boolean) => {
    const ids = new Set(state.ids);
    if (add) ids.add(productId);
    else ids.delete(productId);
    set({ ids });
  };
  change(on);
  const table = createClient().from("favourites");
  const { error } = on ? await table.insert({ product_id: productId }) : await table.delete().eq("product_id", productId);
  // 23505: already a favourite, for example added in another window.
  if (!error || error.code === "23505") return true;
  change(!on);
  return false;
}
