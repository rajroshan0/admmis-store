import { NextResponse } from "next/server";
import { z } from "zod";
import { adminClient } from "@/lib/adminApi";
import { orderNote, pushCustomer } from "@/lib/pushServer";
import type { OrderStatus } from "@/shared/types";

/** Called after an admin saved a new status or the courier. Says how many of the customer's devices were told. */
export async function POST(request: Request) {
  const supabase = await adminClient();
  if (!supabase) return NextResponse.json({ error: "not_allowed" }, { status: 403 });
  const parsed = z.object({ orderId: z.string().uuid(), about: z.enum(["status", "courier"]) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const { orderId, about } = parsed.data;
  const [{ data: order }, { data: tracking }] = await Promise.all([
    supabase.from("orders").select("id, order_number, status, user_id").eq("id", orderId).maybeSingle(),
    supabase.from("order_tracking").select("courier, tracking_code").eq("order_id", orderId).maybeSingle(),
  ]);
  const courier = [tracking?.courier, tracking?.tracking_code].filter(Boolean).join(", ");
  // The courier alone is news only while the parcel is on the way.
  if (!order?.user_id || (about === "courier" && (order.status !== "shipped" || !courier))) return NextResponse.json({ told: 0 });
  return NextResponse.json({ told: await pushCustomer(order.user_id, orderNote(order as { id: string; order_number: number; status: OrderStatus }, courier)) });
}
