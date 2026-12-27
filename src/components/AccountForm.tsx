"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useLang } from "@/components/LangProvider";
import type { AccountCopy } from "@/lib/accountCopy";
import { createClient } from "@/lib/supabase/client";
import { isValidNepalMobile } from "@/shared/format";

interface Details {
  name: string;
  phone: string;
  address: string;
  city: string;
  district: string;
}

export default function AccountForm({ userId, email, details, withAddress, labels }: {
  userId: string;
  email: string;
  details: Details;
  withAddress: boolean;
  labels: AccountCopy;
}) {
  const { t } = useLang();
  const router = useRouter();
  const [form, setForm] = useState(details);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (form.phone && !isValidNepalMobile(form.phone)) return setMsg({ ok: false, text: t("err.invalid_phone") });
    setBusy(true);
    const { error } = await createClient()
      .from("profiles")
      .update({
        full_name: form.name.trim(),
        phone: form.phone.trim(),
        ...(withAddress && { address: form.address.trim(), city: form.city.trim(), district: form.district.trim() }),
      })
      .eq("id", userId);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: t("err.generic") });
    setMsg({ ok: true, text: t("account.saved") });
    router.refresh();
  }

  async function logout() {
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }

  const field = (key: keyof Details, label: string, autoComplete: string, maxLength: number) => (
    <div>
      <label className="label" htmlFor={`a-${key}`}>{label}</label>
      <input
        id={`a-${key}`}
        className="input"
        autoComplete={autoComplete}
        maxLength={maxLength}
        {...(key === "phone" && { type: "tel", inputMode: "tel", placeholder: "98XXXXXXXX" })}
        value={form[key]}
        onChange={(e) => {
          setForm({ ...form, [key]: e.target.value });
          setMsg(null);
        }}
      />
    </div>
  );

  return (
    <form onSubmit={save} className="space-y-4">
      <h2 className="text-xl font-semibold">{labels.details}</h2>
      {field("name", t("auth.full_name"), "name", 100)}
      {field("phone", t("auth.phone"), "tel", 20)}
      <div>
        <label className="label" htmlFor="a-email">{t("auth.email")}</label>
        <input id="a-email" className="input bg-sand/60" value={email} readOnly />
      </div>
      {withAddress && (
        <>
          <div className="pt-3">
            <h2 className="text-xl font-semibold">{labels.address}</h2>
            <p className="mt-1 text-sm text-ink-soft">{labels.addressHelp}</p>
          </div>
          {field("address", t("checkout.address"), "street-address", 300)}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("city", t("checkout.city"), "address-level2", 100)}
            {field("district", t("checkout.district"), "address-level1", 100)}
          </div>
        </>
      )}
      <p role="status" className={`min-h-[1.25rem] text-sm ${msg?.ok ? "text-ok" : "text-brand-dark"}`}>{msg?.text}</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" disabled={busy} type="submit">{busy ? labels.saving : t("account.save")}</button>
        <button className="btn-ghost" type="button" onClick={logout}>{t("nav.logout")}</button>
      </div>
    </form>
  );
}
