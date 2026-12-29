"use client";

import { useCallback, useEffect, useState } from "react";
import { AI_FASHION_API, type LookRequest, type StylistAnswer, type StylistMessage } from "@/lib/aiFashion";
import type { AiFashionCopy } from "@/lib/aiFashionCopy";

interface Allowance {
  left: number;
  limit: number;
}

async function call<T>(init?: RequestInit): Promise<T> {
  const res = await fetch(AI_FASHION_API, { cache: "no-store", ...init });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String(body.error ?? "other"));
  return body as T;
}

const post = (body: object) =>
  call<{ message: StylistMessage; left: number }>({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Today's chat and allowances. The limits themselves are kept on the server. */
export function useStylist(active: boolean, labels: AiFashionCopy) {
  const [messages, setMessages] = useState<StylistMessage[]>([]);
  const [chat, setChat] = useState<Allowance | null>(null);
  const [look, setLook] = useState<Allowance | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [chatError, setChatError] = useState("");
  const [lookError, setLookError] = useState("");

  const explain = useCallback((reason: unknown) => labels.errors[reason instanceof Error ? reason.message : ""] ?? labels.errors.other, [labels]);

  const load = useCallback(async () => {
    const now = await call<{ messages: StylistMessage[]; chat: Allowance; look: Allowance }>();
    setMessages(now.messages);
    setChat(now.chat);
    setLook(now.look);
  }, []);

  useEffect(() => {
    if (active) load().catch((reason) => setChatError(explain(reason)));
  }, [active, load, explain]);

  /** True when it was answered, so the box can be emptied. */
  async function ask(question: string) {
    setAsking(question);
    setChatError("");
    try {
      const { message, left } = await post({ kind: "chat", question });
      setMessages((all) => [...all, message]);
      setChat((c) => c && { ...c, left });
      return true;
    } catch (reason) {
      setChatError(explain(reason));
      load().catch(() => undefined);
      return false;
    } finally {
      setAsking(null);
    }
  }

  async function findLook(request: LookRequest): Promise<StylistAnswer | null> {
    setFinding(true);
    setLookError("");
    try {
      const { message, left } = await post({ kind: "look", ...request });
      setLook((c) => c && { ...c, left });
      return message.answer;
    } catch (reason) {
      setLookError(explain(reason));
      load().catch(() => undefined);
      return null;
    } finally {
      setFinding(false);
    }
  }

  async function clearChat() {
    try {
      await call({ method: "DELETE" });
      setMessages([]);
      setChatError("");
    } catch (reason) {
      setChatError(explain(reason));
    }
  }

  return { messages, chat, look, asking, finding, chatError, lookError, ask, findLook, clearChat };
}
