/** Chat between a customer and the shop. Used in the browser and on the server. */
export const MAX_MESSAGE = 1000;

export interface ChatMessage {
  id: string;
  from_shop: boolean;
  body: string;
  /** Address of the photo, for the people in this chat only. */
  photo: string | null;
  created_at: string;
  product: { name: string; slug: string } | null;
}

/** Adds new messages to the ones already shown. A message that is already there stays as it is. */
export function mergeMessages(shown: ChatMessage[], more: ChatMessage[]): ChatMessage[] {
  const fresh = more.filter((m) => !shown.some((s) => s.id === m.id));
  return fresh.length === 0 ? shown : [...shown, ...fresh].sort((a, b) => a.created_at.localeCompare(b.created_at));
}
