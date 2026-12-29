"use client";

import { useState, type InputHTMLAttributes } from "react";
import FormCard from "@/components/account/FormCard";
import { saveDetails, saveProfile, useSave } from "@/components/account/useSave";
import { PinIcon } from "@/components/Icons";
import { useLang } from "@/components/LangProvider";
import { STYLES, type Style } from "@/lib/aiFashion";
import { MAX_ABOUT, SHOPPING_FOR, usernameAllowed, type ProfileDetails } from "@/lib/profile";
import type { ProfileCopy } from "@/lib/profileCopy";
import { isValidNepalMobile } from "@/shared/format";

function Field({ id, label, help, ...input }: { id: string; label: string; help?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <input id={id} className="input" aria-describedby={help && `${id}-help`} {...input} />
      {help && <p id={`${id}-help`} className="mt-1 text-xs text-ink-soft">{help}</p>}
    </div>
  );
}

/** Name, username, about me, phone and birthday. Without `details` only name and phone can be saved. */
export function AboutForm({ userId, email, name, phone, details, text }: {
  userId: string;
  email: string;
  name: string;
  phone: string;
  details: ProfileDetails | null;
  text: ProfileCopy;
}) {
  const { t } = useLang();
  const words = text.about;
  const save = useSave(text.saved, t("err.generic"));
  const [form, setForm] = useState({
    name, phone, username: details?.username ?? "", about: details?.about ?? "", birthDate: details?.birthDate ?? "",
  });
  const set = (values: Partial<typeof form>) => setForm({ ...form, ...values });
  const today = new Date().toISOString().slice(0, 10);

  const onSave = () => save.run(async () => {
    if (form.phone.trim() && !isValidNepalMobile(form.phone)) return t("err.invalid_phone");
    if (details) {
      if (form.username && !usernameAllowed(form.username)) return words.usernameBad;
      if (form.birthDate && (form.birthDate < "1900-01-01" || form.birthDate > today)) return words.birthdayBad;
      const error = await saveDetails(userId, {
        username: form.username || null, about: form.about.trim(), birth_date: form.birthDate || null,
      });
      if (error) return error.code === "23505" ? words.usernameTaken : t("err.generic");
    }
    return (await saveProfile(userId, { full_name: form.name.trim(), phone: form.phone.trim() })) ? t("err.generic") : null;
  });

  return (
    <FormCard title={words.title} help={words.help} save={save} saveLabel={text.save} onSave={onSave}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="a-name" label={t("auth.full_name")} autoComplete="name" maxLength={100} value={form.name} onChange={(e) => set({ name: e.target.value })} />
        {details && (
          <Field
            id="a-username" label={words.username} help={words.usernameHelp} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={20}
            value={form.username} onChange={(e) => set({ username: e.target.value.toLowerCase().replace(/^@|\s/g, "") })}
          />
        )}
      </div>
      {details && (
        <div>
          <label className="label" htmlFor="a-about">{words.text}</label>
          <textarea id="a-about" className="input" rows={3} maxLength={MAX_ABOUT} aria-describedby="a-about-left" value={form.about} onChange={(e) => set({ about: e.target.value })} />
          <p id="a-about-left" className="mt-1 text-xs text-ink-soft">{words.left.replace("{n}", String(MAX_ABOUT - form.about.length))}</p>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="a-phone" label={t("auth.phone")} type="tel" inputMode="tel" placeholder="98XXXXXXXX" autoComplete="tel" maxLength={20} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
        {details && (
          <Field
            id="a-birthday" label={words.birthday} help={words.birthdayHelp} type="date" min="1900-01-01" max={today} autoComplete="bday"
            value={form.birthDate} onChange={(e) => set({ birthDate: e.target.value })}
          />
        )}
      </div>
      <Field id="a-email" label={t("auth.email")} value={email} readOnly className="input bg-sand/60" />
    </FormCard>
  );
}

export function StyleForm({ userId, details, text }: { userId: string; details: ProfileDetails; text: ProfileCopy }) {
  const { t } = useLang();
  const words = text.style;
  const save = useSave(text.saved, t("err.generic"));
  const [styles, setStyles] = useState<Style[]>(details.styles);
  const [who, setWho] = useState(details.shoppingFor);

  const chip = (label: string, on: boolean, press: () => void) => (
    <button
      key={label} type="button" aria-pressed={on} className={`chip !min-h-[44px] ${on ? "chip-active" : ""}`}
      onClick={() => { press(); save.setMsg(null); }}
    >
      {label}
    </button>
  );

  return (
    <FormCard
      title={words.title} help={words.help} save={save} saveLabel={text.save}
      onSave={() => save.run(async () => ((await saveDetails(userId, { styles, shopping_for: who })) ? t("err.generic") : null))}
    >
      <div role="group" aria-label={words.title} className="flex flex-wrap gap-2">
        {STYLES.map((s) => chip(words.styles[s], styles.includes(s), () => setStyles((all) => (all.includes(s) ? all.filter((x) => x !== s) : [...all, s]))))}
      </div>
      <fieldset>
        <legend className="label">{words.who}</legend>
        <div className="flex flex-wrap gap-2">
          {SHOPPING_FOR.map((w) => chip(words.whos[w], who === w, () => setWho((now) => (now === w ? null : w))))}
        </div>
      </fieldset>
    </FormCard>
  );
}

interface Place {
  address: string;
  city: string;
  district: string;
}

/** The address to deliver to. The position is asked for once, only after a tap, and only fills in the boxes. */
export function AddressForm({ userId, place, text }: { userId: string; place: Place; text: ProfileCopy }) {
  const { t } = useLang();
  const words = text.place;
  const save = useSave(text.saved, t("err.generic"));
  const [form, setForm] = useState(place);
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState("");

  async function detect() {
    setFinding(true);
    setNote("");
    save.setMsg(null);
    try {
      if (!navigator.geolocation) throw new Error("other");
      const { coords } = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(
          resolve,
          (reason) => reject(new Error(reason.code === reason.PERMISSION_DENIED ? "denied" : "other")),
          { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
        ));
      const res = await fetch("/api/locate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat: coords.latitude, lng: coords.longitude }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error);
      setForm(body as Place);
      setNote(words.check);
    } catch (reason) {
      setNote(words.errors[reason instanceof Error ? reason.message : ""] ?? words.errors.other);
    } finally {
      setFinding(false);
    }
  }

  const field = (key: keyof Place, label: string, autoComplete: string, maxLength: number) => (
    <Field id={`a-${key}`} label={label} autoComplete={autoComplete} maxLength={maxLength} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
  );

  return (
    <FormCard
      title={words.title} help={words.help} save={save} saveLabel={text.save}
      onSave={() => save.run(async () => {
        const error = await saveProfile(userId, { address: form.address.trim(), city: form.city.trim(), district: form.district.trim() });
        if (!error) setNote("");
        return error ? t("err.generic") : null;
      })}
    >
      <div>
        <button type="button" className="btn-ghost" disabled={finding} onClick={() => void detect()}>
          <PinIcon width={19} height={19} /> {finding ? words.detecting : words.detect}
        </button>
        <p role="status" className="text-sm font-medium [&:not(:empty)]:mt-2">{note}</p>
      </div>
      {field("address", t("checkout.address"), "street-address", 300)}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("city", t("checkout.city"), "address-level2", 100)}
        {field("district", t("checkout.district"), "address-level1", 100)}
      </div>
    </FormCard>
  );
}
