import type { Metadata } from "next";
import { after } from "next/server";
import CheckoutForm from "@/components/CheckoutForm";
import { getAccount } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { getT } from "@/lib/lang";
import { releaseUnpaidOrders } from "@/lib/payments";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  after(releaseUnpaidOrders);
  const user = await requireUser("/checkout");
  const { t } = await getT();
  const [settings, { name, phone, address, city, district }] = await Promise.all([
    getSettings(),
    getAccount(user.id),
  ]);

  return (
    <div className="container-page py-8 sm:py-12">
      <h1 className="mb-6 text-3xl font-semibold sm:text-4xl">{t("checkout.title")}</h1>
      <CheckoutForm
        settings={settings}
        defaults={{ name, phone, address, city, district }}
      />
    </div>
  );
}
