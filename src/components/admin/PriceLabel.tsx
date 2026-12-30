import QrCode from "@/components/QrCode";
import { labelLink } from "@/lib/itemCode";
import { site } from "@/lib/site";
import { discountPercent, formatNPR } from "@/shared/format";

export interface LabelSize {
  width: number;
  height: number;
}

/**
 * One label at its real size, in millimetres. Black on white only: label printers have no other colours.
 * A product with an old price gets the sale design by itself.
 */
export default function PriceLabel({ name, size, color, price, oldPrice, code, paper, siteUrl }: {
  name: string; size: string | null; color: string | null; price: number; oldPrice: number | null; code: string; paper: LabelSize; siteUrl: string;
}) {
  // Everything grows with the label. 1 unit is 1 mm on a label 30 mm high.
  const unit = paper.height / 30;
  const mm = (n: number) => `${(n * unit).toFixed(2)}mm`;
  const off = discountPercent(price, oldPrice);
  const pad = 1.6 * unit;
  const strip = 5 * unit;
  const qr = Math.min(paper.height - strip - 6 * unit, paper.width * 0.42);
  const room = paper.width - qr - 2 * pad - unit;
  /** The biggest letters that still fit beside the QR code on one line. */
  const fit = (text: string, most: number) => `${Math.min(most * unit, room / (text.length * 0.56)).toFixed(2)}mm`;
  /** "One size fits all" needs a line of its own. "XXL" does not. */
  const wordy = (size?.length ?? 0) > 5;
  const now = formatNPR(price), before = off > 0 ? formatNPR(oldPrice!) : "";
  // The old price and "20% off" share a line. The box around the second takes the space of about three letters.
  const saleSize = fit(`${before}${off}% off---`, 2.8);

  return (
    <div className="price-label" style={{ width: `${paper.width}mm`, height: `${paper.height}mm` }}>
      <div className="font-display" style={{ height: `${strip}mm`, padding: `0 ${pad}mm`, display: "flex", alignItems: "center", gap: mm(1.2), background: "#000", color: "#fff", fontSize: mm(2.9), fontWeight: 700, whiteSpace: "nowrap" }}>
        <span style={{ border: `${mm(0.25)} solid #fff`, padding: `0 ${mm(0.6)}`, fontSize: mm(2.5), fontWeight: 800 }}>AF</span>
        {site.name}
        {/* A narrow label has no room for it. The crossed-out price below says the same. */}
        {off > 0 && paper.width > 45 * unit && <span style={{ marginLeft: "auto", background: "#fff", color: "#000", padding: `0 ${mm(1.2)}`, borderRadius: mm(0.5), fontWeight: 800 }}>SALE</span>}
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", justifyContent: "space-between", padding: `${mm(1.2)} ${pad}mm ${mm(1)}` }}>
        <div style={{ width: `${room}mm`, display: "flex", flexDirection: "column" }}>
          <span style={{ flexShrink: 0, fontSize: mm(2.7), fontWeight: 700, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" }}>{name}</span>
          <span style={{ marginTop: mm(1), display: "flex", flexDirection: wordy ? "column" : "row", alignItems: wordy ? "flex-start" : "center", gap: mm(wordy ? 0.5 : 1.2), minWidth: 0 }}>
            {size && <b style={{ flexShrink: 0, maxWidth: "100%", background: "#000", color: "#fff", padding: `${mm(0.3)} ${mm(1.4)}`, borderRadius: mm(0.6), fontSize: wordy ? fit(`${size}---`, 2.4) : mm(3.6), whiteSpace: "nowrap", overflow: "hidden" }}>{size}</b>}
            {color && <span style={{ minWidth: 0, fontSize: mm(2.5), fontWeight: 500, display: "-webkit-box", WebkitLineClamp: off > 0 || wordy ? 1 : 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" }}>{color}</span>}
          </span>
          {off > 0 && (
            <span style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: mm(1), fontSize: saleSize, fontWeight: 600, whiteSpace: "nowrap" }}>
              <s style={{ textDecorationThickness: mm(0.2) }}>{before}</s>
              <b style={{ border: `${mm(0.3)} solid #000`, borderRadius: mm(0.6), padding: `0 ${mm(0.6)}` }}>{off}% off</b>
            </span>
          )}
          <b style={{ marginTop: off > 0 ? 0 : "auto", fontSize: fit(now, 5.6), lineHeight: 1.1, whiteSpace: "nowrap" }}>{now}</b>
        </div>
        <div style={{ width: `${qr}mm`, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between" }}>
          <QrCode text={labelLink(siteUrl, code)} size={`${qr}mm`} />
          <b style={{ fontSize: mm(2.8), lineHeight: 1, letterSpacing: "0.04em" }}>{code}</b>
        </div>
      </div>
    </div>
  );
}
