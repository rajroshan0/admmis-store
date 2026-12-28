"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { ReviewComment } from "@/lib/reviews";
import type { ReviewsCopy } from "@/lib/reviewsCopy";
import { createClient } from "@/lib/supabase/client";
import { site } from "@/lib/site";

const COLUMNS = "id, user_id, author_name, from_shop, body, created_at";

export default function Comments({ reviewId, userId, loginHref, labels, onCount }: {
  reviewId: string;
  userId: string | null;
  loginHref: string;
  labels: ReviewsCopy;
  onCount: (n: number) => void;
}) {
  const [list, setList] = useState<ReviewComment[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    let live = true;
    void createClient().from("review_comments").select(COLUMNS).eq("review_id", reviewId).eq("hidden", false).order("created_at").limit(200)
      .then(({ data, error }) => {
        if (!live) return;
        setList((data ?? []) as ReviewComment[]);
        if (error) setNote(labels.error);
      });
    return () => { live = false; };
  }, [reviewId, labels.error]);

  function show(next: ReviewComment[]) {
    setList(next);
    onCount(next.length);
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setNote("");
    const { data, error } = await createClient().from("review_comments").insert({ review_id: reviewId, body: text.trim() }).select(COLUMNS).single();
    setBusy(false);
    if (error) return setNote(error.message.includes("TOO_MANY") ? labels.tooMany : labels.error);
    setText("");
    show([...(list ?? []), data as ReviewComment]);
  }

  async function remove(id: string) {
    const { error } = await createClient().from("review_comments").delete().eq("id", id);
    if (error) return setNote(labels.error);
    show((list ?? []).filter((c) => c.id !== id));
  }

  async function report(id: string) {
    const { error } = await createClient().from("review_reports").insert({ review_id: reviewId, comment_id: id });
    setNote(error && error.code !== "23505" ? labels.error : labels.reported);
  }

  return (
    <div className="text-sm text-ink">
      <ul className="space-y-3">
        {list?.length === 0 && <li className="text-ink-soft">{labels.noComments}</li>}
        {list?.map((c) => (
          <li key={c.id}>
            <p className="break-words"><b>{c.from_shop ? site.name : c.author_name}</b> <span className="whitespace-pre-line">{c.body}</span></p>
            {userId && (
              <button type="button" className="min-h-[36px] text-xs font-medium text-ink-soft underline underline-offset-4" onClick={() => (c.user_id === userId ? remove(c.id) : report(c.id))}>
                {c.user_id === userId ? labels.remove : labels.report}
              </button>
            )}
          </li>
        ))}
      </ul>
      {userId ? (
        <form onSubmit={send} className="mt-3 flex gap-2">
          <input className="input min-w-0 flex-1 rounded-full" maxLength={500} placeholder={labels.writeComment} aria-label={labels.writeComment} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary !px-5" disabled={busy || !text.trim()}>{labels.post}</button>
        </form>
      ) : (
        <a href={loginHref} className="studio-link !text-sm">{labels.logInComment}</a>
      )}
      <p role="status" className="mt-1 text-ink-soft">{note}</p>
    </div>
  );
}
