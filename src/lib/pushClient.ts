/** Notifications on this device. Browser only. */

export type PushState = "loading" | "unsupported" | "ios" | "blocked" | "off" | "on";

const API = "/api/push";
/** Kept while this device has notifications on: who it was saved for, and when. */
const SAVED = "admmis-push";
const read = () => { try { return localStorage.getItem(SAVED); } catch { return null; } };
const write = (value: string | null) => { try { if (value === null) localStorage.removeItem(SAVED); else localStorage.setItem(SAVED, value); } catch { /* private window */ } };

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

export function pushState(): PushState {
  // The service worker, which shows them, is only for the live site (see ServiceWorkerRegister).
  if (process.env.NODE_ENV !== "production") return "unsupported";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return isApple() ? "ios" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && read() !== null ? "on" : "off";
}

const toBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sameBytes = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

/** Saves this device at the shop. Gives whether it gets offers, or null when it did not work. */
async function enrol(who: string, offers?: boolean): Promise<boolean | null> {
  const answer = await fetch(API);
  if (!answer.ok) return null;
  const key = toBytes(((await answer.json()) as { key: string }).key);
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const { pushManager } = await navigator.serviceWorker.ready;
  let device = await pushManager.getSubscription();
  // Made for other keys than the shop uses now.
  if (device && !sameBytes(device.options.applicationServerKey, key)) {
    await device.unsubscribe();
    device = null;
  }
  device ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = device.toJSON();
  const saved = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint, keys, offers }) });
  if (!saved.ok) return null;
  write(`${who}|${Date.now()}`);
  return ((await saved.json()) as { offers: boolean }).offers;
}

/** Asks the browser first: it allows the question only straight after a tap. */
export async function turnOn(who: string, offers?: boolean): Promise<{ state: PushState; offers: boolean }> {
  const allowed = await Notification.requestPermission();
  if (allowed !== "granted") return { state: pushState(), offers: false };
  const result = await enrol(who, offers);
  if (result === null) throw new Error("not saved");
  return { state: "on", offers: result };
}

export async function turnOff() {
  const device = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
  write(null);
  if (!device) return;
  await fetch(API, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: device.endpoint }) }).catch(() => undefined);
  await device.unsubscribe();
}

const WEEK = 7 * 86_400_000;

/**
 * Keeps the saved device right: somebody logged in or out, changed the language, or a week has passed.
 * So after logging out, this phone no longer gets news about that person's orders.
 */
export async function keepFresh(who: string): Promise<void> {
  if (pushState() !== "on") return;
  const [before, at] = (read() ?? "").split("|");
  if (before === who && Date.now() - Number(at) < WEEK) return;
  await enrol(who).catch(() => null);
}

/** Whether this device gets offers. Null when the shop can't say. */
export const currentChoice = (who: string) => enrol(who).catch(() => null);
