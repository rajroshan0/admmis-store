/** The parts of web-push 4 this shop uses. */
declare module "web-push" {
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export function sendNotification(
    device: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: {
      vapidDetails: { subject: string; publicKey: string; privateKey: string };
      TTL: number;
      urgency?: "very-low" | "low" | "normal" | "high";
      timeout?: number;
    },
  ): Promise<{ statusCode: number }>;
  export class WebPushError extends Error {
    statusCode: number;
  }
}
