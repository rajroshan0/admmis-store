"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

interface Shown {
  /** A new object each time a colour is tapped, so tapping the same one again brings its photo back. */
  asked: { color: string | null };
  show: (color: string | null) => void;
}
const Context = createContext<Shown>({ asked: { color: null }, show: () => {} });

/** Lets the colour buttons tell the photos which colour to show. */
export function ProductColor({ start, children }: { start: string | null; children: ReactNode }) {
  const [asked, setAsked] = useState({ color: start });
  const value = useMemo(() => ({ asked, show: (color: string | null) => setAsked({ color }) }), [asked]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useProductColor = () => useContext(Context);
