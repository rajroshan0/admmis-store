import "server-only";

/** Needed only when the website itself writes first or fetches a photo. Plain answers in the bot work without it. */
const token = () => process.env.TELEGRAM_TOKEN?.trim() || null;
export const telegramReady = () => token() !== null;

const API = "https://api.telegram.org";

/** Plain settings, or a form when a file goes with them. */
export async function telegram<T>(method: string, body: object | FormData): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}/bot${token()}/${method}`, {
      method: "POST", ...(body instanceof FormData ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    // The address holds the token, so the original message must not reach the log.
    throw new Error(`Telegram did not answer ${method}: ${(error as Error)?.name}`);
  }
  const answer = (await response.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!answer?.ok) throw new Error(`Telegram refused ${method}: ${String(answer?.description ?? response.status).slice(0, 120)}`);
  return answer.result as T;
}

const MAX_BYTES = 5 * 1024 * 1024;

/** A photo somebody sent to the bot. */
export async function telegramPhoto(fileId: string): Promise<Buffer> {
  const { file_path: path } = await telegram<{ file_path?: string }>("getFile", { file_id: fileId });
  if (!path || !/^[\w./-]{1,200}$/.test(path) || path.includes("..")) throw new Error("Telegram gave no photo address");
  const response = await fetch(`${API}/file/bot${token()}/${path}`, { cache: "no-store", signal: AbortSignal.timeout(20_000) }).catch((error) => {
    throw new Error(`Telegram photo not loaded: ${(error as Error)?.name}`);
  });
  if (!response.ok || Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error(`Telegram photo not loaded: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}
