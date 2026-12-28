import Link from "next/link";

/** What a task or an approval is about. */
export interface Linked {
  order?: { id: string; order_number: number } | null;
  product?: { id: string; name_en: string } | null;
}

export default function LinkedTo({ order, product }: Linked) {
  if (!order && !product) return null;
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 text-sm">
      {order && <Link className="font-medium text-brand-dark underline" href={`/admin/orders/${order.id}`}>Order #{order.order_number}</Link>}
      {product && <Link className="font-medium text-brand-dark underline" href={`/admin/products/${product.id}`}>{product.name_en}</Link>}
    </p>
  );
}
