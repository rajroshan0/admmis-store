import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const hash = (text: string) => createHash("sha256").update(text).digest();

/** The secret the website shares with the Google script. Null when it is not set, so everything that needs it stays off. */
export const sharedSecret = () => process.env.BILL_EMAIL_SECRET?.trim() || null;
export const sameSecret = (given: string, secret: string) => timingSafeEqual(hash(given), hash(secret));
/** Telegram sends this along with every message, so nobody else can speak to the bot's address. The Google script makes the same one. */
export const telegramSecret = (secret: string) => createHash("sha256").update(`telegram:${secret}`).digest("hex");
