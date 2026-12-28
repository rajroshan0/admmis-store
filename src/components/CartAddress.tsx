"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PinIcon } from "@/components/Icons";
import { useLang } from "@/components/LangProvider";
import { createClient } from "@/lib/supabase/client";
import { isValidNepalMobile } from "@/shared/format";

interface Details {
  name: string;
  phone: string;
  address: string;
  city: string;
  district: string;
}

/** Where the order will go, at the top of the cart. Saved in the customer's profile, so checkout starts with it. */
export default function CartAddress({ userId, details }: { userId: string; details: Details }) {
  const { t } = useLang();
  const router = useRouter();
  const [saved, setSaved] = useState(details);
  const [form, setForm] = useState(details);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const complete = Boolean(saved.name && saved.phone && saved.address && saved.city);

  async function save(e: FormEvent) {
    e.preventDefault();
    const next = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()])) as unknown as Details;
    if (!next.name || !next.address || !next.city) return setError(t("err.invalid_shipping"));
    if (!isValidNepalMobile(next.phone)) return setError(t("err.invalid_phone"));
    setBusy(true);
    const { name, ...rest } = next;
    const { error: failed } = await createClient().from("profiles").update({ full_name: name, ...rest }).eq("id", userId);
    setBusy(false);
    if (failed) return setError(t("err.generic"));
    setSaved(next);
    setError("");
    setEditing(false);
    router.refresh();
  }

  const field = (key: keyof Details, label: string, autoComplete: string, maxLength: number, wide = false) => (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label className="label" htmlFor={`d-${key}`}>{label}</label>
      <input
        id={`d-${key}`} className="input" autoComplete={autoComplete} maxLength={maxLength} value={form[key]}
        {...(key === "phone" && { type: "tel", inputMode: "tel", placeholder: "98XXXXXXXX" })}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <section className="card mb-6 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sand"><PinIcon /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-sans text-base font-semibold">{t("cart.deliver_to")}</h2>
          {!editing && (complete ? (
            <p className="break-words text-sm text-ink-soft">
              <span className="font-medium text-ink">{saved.name}, {saved.phone}</span><br />
              {[saved.address, saved.city, saved.district].filter(Boolean).join(", ")}
            </p>
          ) : (
            <p className="text-sm text-ink-soft">{t("cart.address_missing")}</p>
          ))}
        </div>
        {!editing && (
          <button type="button" className="studio-link shrink-0 !text-sm text-brand-dark" onClick={() => { setForm(saved); setEditing(true); }}>
            {complete ? t("cart.change") : t("cart.add_address")}
          </button>
        )}
      </div>
      {editing && (
        <form onSubmit={save} noValidate className="mt-4 grid gap-4 sm:grid-cols-2">
          {field("name", t("checkout.name"), "name", 100)}
          {field("phone", t("checkout.phone"), "tel", 20)}
          {field("address", t("checkout.address"), "street-address", 300, true)}
          {field("city", t("checkout.city"), "address-level2", 100)}
          {field("district", t("checkout.district"), "address-level1", 100)}
          {error && <p role="alert" className="text-sm text-brand-dark sm:col-span-2">{error}</p>}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button className="btn-primary" disabled={busy}>{busy ? t("common.loading") : t("cart.save_address")}</button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setEditing(false); setError(""); }}>{t("common.close")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
