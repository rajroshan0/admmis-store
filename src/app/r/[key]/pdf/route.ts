import { billFileName, billPdf, saleByKey } from "@/lib/bill";

/** The bill as a PDF. Like the page, it opens only with the long secret link. */
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const sale = await saleByKey((await params).key);
  if (!sale) return new Response("Not found", { status: 404 });
  const save = new URL(request.url).searchParams.has("save");
  return new Response(Buffer.from(await billPdf(sale)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${save ? "attachment" : "inline"}; filename="${billFileName(sale)}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
