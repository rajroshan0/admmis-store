/** Shared by the AI Fashion page and its API. */
import type { Product } from "@/shared/types";
import type { TryOnSubject } from "@/lib/tryon";

export const AI_FASHION_API = "/api/ai-fashion";
export const MAX_QUESTION = 400;
export const STYLES = ["streetwear", "minimalist", "casual", "formal", "designer", "suit"] as const;
export type Style = (typeof STYLES)[number];

export interface LookRequest {
  who: TryOnSubject;
  styles: Style[];
  budget: number | null;
  text: string;
}

/** What the customer sees. Products are real rows from the shop, read when the answer is shown. */
export interface StylistAnswer {
  reply: string;
  items: { product: Product; color: string | null }[];
  total: number;
  tips: string[];
  colours: string[];
}
export interface StylistMessage {
  id: string;
  question: string;
  answer: StylistAnswer;
}
