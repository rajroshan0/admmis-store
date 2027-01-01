"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLang } from "@/components/LangProvider";
import { keepFresh, pushState, turnOff, turnOn, type PushState } from "@/lib/pushClient";

interface Push {
  state: PushState;
  /** The person and language this device is saved for. */
  who: string;
  busy: boolean;
  failed: boolean;
  /** Gives whether the device gets offers now, or null when it stayed off. */
  on: (offers?: boolean) => Promise<boolean | null>;
  off: () => Promise<void>;
}
const Context = createContext<Push | null>(null);

/** One place that knows whether notifications are on, so every button on the page agrees. */
export function PushProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const { lang } = useLang();
  const who = `${userId ?? "visitor"}:${lang}`;
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setState(pushState());
    void keepFresh(who);
  }, [who]);

  const on = useCallback(async (offers?: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      const now = await turnOn(who, offers);
      setState(now.state);
      return now.state === "on" ? now.offers : null;
    } catch {
      setFailed(true);
      return null;
    } finally {
      setBusy(false);
    }
  }, [who]);
  const off = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    await turnOff().catch(() => undefined);
    setState(pushState());
    setBusy(false);
  }, []);

  const value = useMemo(() => ({ state, who, busy, failed, on, off }), [state, who, busy, failed, on, off]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePush(): Push {
  const push = useContext(Context);
  if (!push) throw new Error("usePush must be used inside <PushProvider>");
  return push;
}
