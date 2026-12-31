/** Lets customers see a change at once. When it does not get through, they see it about a minute later. */
export const refreshShop = () => fetch("/api/shop/refresh", { method: "POST", keepalive: true }).then(() => undefined, () => undefined);
