"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import LinkedTo, { type Linked } from "@/components/admin/LinkedTo";
import { nameOf, saveError, showDate, type TeamMember } from "@/lib/adminShared";
import { createClient } from "@/lib/supabase/client";

type Status = "todo" | "doing" | "done";
export interface Task extends Linked {
  id: string;
  title: string;
  details: string | null;
  status: Status;
  urgent: boolean;
  due_date: string | null;
  assignee: string | null;
}

const COLUMNS: { status: Status; title: string; empty: string }[] = [
  { status: "todo", title: "To do", empty: "Nothing to do." },
  { status: "doing", title: "Doing", empty: "Nobody has started a task." },
  { status: "done", title: "Done", empty: "Finished tasks appear here." },
];
const EMPTY = { title: "", details: "", due_date: "", assignee: "", urgent: false };

export default function TaskBoard({ tasks, team, me, linked, today }: { tasks: Task[]; team: TeamMember[]; me: string; linked: Linked; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(linked.order || linked.product));
  const [editing, setEditing] = useState<Task | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function show(task: Task | null) {
    setEditing(task);
    setForm(task ? { title: task.title, details: task.details ?? "", due_date: task.due_date ?? "", assignee: task.assignee ?? "", urgent: task.urgent } : EMPTY);
    setError("");
    setOpen(true);
    if (task) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function run(work: PromiseLike<{ error: { code?: string; message?: string } | null }>) {
    setBusy(true);
    const { error: failed } = await work;
    setBusy(false);
    setError(failed ? saveError(failed) : "");
    if (!failed) router.refresh();
    return !failed;
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return setError("Write what needs to be done.");
    const row = { title: form.title.trim(), details: form.details.trim() || null, due_date: form.due_date || null, assignee: form.assignee || null, urgent: form.urgent };
    const table = createClient().from("tasks");
    const saved = await run(editing ? table.update(row).eq("id", editing.id) : table.insert({ ...row, order_id: linked.order?.id ?? null, product_id: linked.product?.id ?? null }));
    if (!saved) return;
    setForm(EMPTY);
    setEditing(null);
    setOpen(false);
    if (linked.order || linked.product) router.replace("/admin/tasks");
  }

  const move = (task: Task, status: Status) =>
    run(createClient().from("tasks").update({ status, done_at: status === "done" ? new Date().toISOString() : null }).eq("id", task.id));

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {!open && <button type="button" className="btn-primary" onClick={() => show(null)}>Add task</button>}
        <button type="button" aria-pressed={mine} onClick={() => setMine(!mine)} className={`chip min-h-[44px] ${mine ? "chip-active" : ""}`}>Only mine</button>
      </div>

      {open && (
        <form onSubmit={save} className="card mb-6 max-w-3xl p-5">
          <h2 className="mb-3 text-lg font-semibold">{editing ? "Change task" : "New task"}</h2>
          <LinkedTo {...(editing ?? linked)} />
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="task-title">What needs to be done?</label>
              <input id="task-title" className="input" maxLength={200} autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="task-who">Who</label>
              <select id="task-who" className="input" value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })}>
                <option value="">Anyone</option>
                {team.map((m) => <option key={m.id} value={m.id}>{m.id === me ? `${m.name} (me)` : m.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="task-due">Finish by</label>
              <input id="task-due" type="date" className="input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="task-details">Details</label>
              <textarea id="task-details" className="input min-h-[80px]" maxLength={4000} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
            </div>
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[#d42a5b]" checked={form.urgent} onChange={(e) => setForm({ ...form, urgent: e.target.checked })} /> Urgent
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : editing ? "Save" : "Add task"}</button>
            <button type="button" className="btn-ghost" onClick={() => { setOpen(false); setEditing(null); setError(""); }}>Cancel</button>
            {editing && (
              <button type="button" disabled={busy} className="btn-danger ml-auto" onClick={async () => {
                if (window.confirm("Delete this task?") && (await run(createClient().from("tasks").delete().eq("id", editing.id)))) { setOpen(false); setEditing(null); }
              }}>Delete</button>
            )}
          </div>
        </form>
      )}
      {error && <p role="alert" className="mb-4 rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-dark">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = tasks.filter((t) => t.status === col.status && (!mine || t.assignee === me));
          return (
            <section key={col.status} aria-label={col.title}>
              <h2 className="mb-2 text-lg font-semibold">{col.title} <span className="font-sans text-sm font-normal text-ink-soft">{list.length}</span></h2>
              {list.length === 0 && <p className="rounded-2xl bg-sand/60 px-4 py-5 text-sm text-ink-soft">{col.empty}</p>}
              <ul className="space-y-2">
                {list.map((t) => {
                  const late = t.status !== "done" && t.due_date !== null && t.due_date < today;
                  return (
                    <li key={t.id} className="card p-3 text-sm">
                      <button type="button" onClick={() => show(t)} className={`block w-full break-words text-left text-base font-medium leading-snug hover:underline ${t.status === "done" ? "text-ink-soft line-through" : ""}`}>{t.title}</button>
                      {t.details && <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-ink-soft">{t.details}</p>}
                      <LinkedTo order={t.order} product={t.product} />
                      <p className="mt-1 text-ink-soft">
                        {t.urgent && t.status !== "done" && <b className="text-brand-dark">Urgent. </b>}
                        {t.assignee ? nameOf(team, t.assignee) : "Anyone"}
                        {t.due_date && <span className={late ? "font-semibold text-brand-dark" : ""}>, {late ? "late: " : "by "}{t.due_date === today ? "today" : showDate(t.due_date)}</span>}
                      </p>
                      <p className="flex flex-wrap gap-x-4">
                        {t.status === "todo" && <button type="button" disabled={busy} className="studio-link" onClick={() => move(t, "doing")}>Start</button>}
                        {t.status !== "done" && <button type="button" disabled={busy} className="studio-link" onClick={() => move(t, "done")}>Done</button>}
                        {t.status !== "todo" && <button type="button" disabled={busy} className="studio-link" onClick={() => move(t, "todo")}>Put back</button>}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
