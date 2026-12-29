import type { FormEvent, ReactNode } from "react";
import type { useSave } from "@/components/account/useSave";

/** One part of the profile, with its own Save button and message. */
export default function FormCard({ title, help, save, saveLabel, onSave, children }: {
  title: string;
  help: string;
  save: ReturnType<typeof useSave>;
  saveLabel: string;
  onSave: () => void;
  children: ReactNode;
}) {
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    onSave();
  }
  return (
    <form onSubmit={onSubmit} onChange={() => save.setMsg(null)} noValidate className="card space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-ink-soft">{help}</p>
      </div>
      {children}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button className="btn-primary" disabled={save.busy} type="submit">{saveLabel}</button>
        <p role="status" className={`text-sm font-medium ${save.msg?.ok ? "text-ok" : "text-brand-dark"}`}>{save.msg?.text}</p>
      </div>
    </form>
  );
}
