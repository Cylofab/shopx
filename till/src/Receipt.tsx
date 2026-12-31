import { formatMoney } from "@shopx/shared";
import type { Receipt } from "./tauri";
import { formatQty } from "./SaleScreen";

/**
 * 80 mm receipt. With a VAT number it is headed "Tax invoice" and shows the
 * VAT included. Confirm the exact layout with a tax adviser before the first
 * paid customer; the IRD has not published its e-invoice format yet.
 */
export function ReceiptView({ receipt }: { receipt: Receipt }) {
  const { shop } = receipt;
  const m = (minor: number) => formatMoney(minor, "").trim();
  const vatRates = [...new Set(receipt.lines.filter((l) => l.tax_rate_bp > 0).map((l) => l.tax_rate_bp))];

  return (
    <article className="receipt" aria-label={`Receipt ${receipt.number}`}>
      <header>
        <strong>{shop.business_name}</strong>
        <div>{shop.branch_name}</div>
        {shop.branch_address && <div>{shop.branch_address}</div>}
        {shop.vat_number && <div>VAT reg. no. {shop.vat_number}</div>}
        <div className="doc">{receipt.tax_invoice ? "TAX INVOICE" : "RECEIPT"}</div>
      </header>
      <div className="meta">
        <span>No. {receipt.number}</span>
        <span>{new Date(receipt.sold_at).toLocaleString()}</span>
        <span>Till: {shop.device_name}</span>
      </div>
      <table>
        <tbody>
          {receipt.lines.map((l) => (
            <tr key={l.line_no}>
              <td>
                {l.name}
                <div className="muted">
                  {formatQty(l.qty_milli)} {l.unit_symbol} x {m(l.unit_price_minor)}
                  {l.tax_rate_bp === 0 && " (no VAT)"}
                </div>
              </td>
              <td className="num">{m(l.amount_minor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl>
        <dt className="grand">Total {shop.currency}</dt>
        <dd className="grand">{m(receipt.total_minor)}</dd>
        {receipt.tax_invoice && (
          <>
            <dt>VAT included{vatRates.length === 1 ? ` (${vatRates[0] / 100}%)` : ""}</dt>
            <dd>{m(receipt.tax_minor)}</dd>
          </>
        )}
        {receipt.payments.map((p, i) => (
          <div key={i} className="contents">
            <dt>{p.method === "qr" ? "QR" : p.method[0].toUpperCase() + p.method.slice(1)}</dt>
            <dd>{m(p.amount_minor)}</dd>
          </div>
        ))}
        <dt>Change</dt>
        <dd>{m(receipt.change_minor)}</dd>
      </dl>
      <footer>Thank you. Please keep this receipt.</footer>
    </article>
  );
}
