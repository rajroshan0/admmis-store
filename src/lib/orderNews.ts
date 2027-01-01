/** Tells the customer about a saved change. True when it reached at least one of their devices. Never fails the save. */
export async function tellOrderNews(orderId: string, about: "status" | "courier"): Promise<boolean> {
  try {
    const res = await fetch("/api/admin/order-news", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, about }) });
    return res.ok && ((await res.json()) as { told: number }).told > 0;
  } catch {
    return false;
  }
}
