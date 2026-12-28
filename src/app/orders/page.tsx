import { redirect } from "next/navigation";

/** Orders are listed on the cart page. This keeps old links and bookmarks working. */
export default function OrdersPage() {
  redirect("/cart#orders");
}
