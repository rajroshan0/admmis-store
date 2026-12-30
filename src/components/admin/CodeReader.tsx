"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import QrCamera from "@/components/QrCamera";
import { readCode } from "@/lib/itemCode";
import { sellCopy } from "@/lib/sellCopy";

/** Types or scans an item code, then shows that item. */
export default function CodeReader({ code }: { code: string }) {
  const router = useRouter();
  const words = sellCopy("en");
  const [text, setText] = useState(code);
  const [scanning, setScanning] = useState(false);
  const [problem, setProblem] = useState("");

  function open(value: string) {
    setProblem("");
    setScanning(false);
    router.push(`/admin/scan?code=${encodeURIComponent(value)}`);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (text.trim()) open(readCode(text) ?? text.trim().slice(0, 40));
  }

  function read(seen: string) {
    const found = readCode(seen);
    if (!found) return setProblem(words.notCode);
    navigator.vibrate?.(80);
    open(found);
  }

  return (
    <div className="card p-5">
      {scanning && <QrCamera onRead={read} onProblem={(p) => { setScanning(false); setProblem(words.camera[p]); }} />}
      <button type="button" className={`${scanning ? "btn-ghost" : "btn-brand"} w-full sm:w-auto`} onClick={() => { setProblem(""); setScanning(!scanning); }}>
        {scanning ? words.close : words.scan}
      </button>
      <form onSubmit={submit} className="mt-4 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="item-code">{words.type}</label>
          <input id="item-code" className="input uppercase placeholder:normal-case" value={text} onChange={(e) => setText(e.target.value)} placeholder="A1042" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={300} />
        </div>
        <button type="submit" className="btn-primary">Find</button>
      </form>
      <p role="status" className="text-sm font-medium text-brand-dark [&:not(:empty)]:mt-3">{problem}</p>
    </div>
  );
}
