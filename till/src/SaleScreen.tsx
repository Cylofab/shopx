import { useCallback, useEffect, useRef, useState } from "react";
import { formatMoney } from "@shopx/shared";
import {
  pos,
  type CartLine,
  type Payment,
  type PaymentMethod,
  type Quote,
  type Receipt,
  type Sellable,
  type ShopInfo,
} from "./tauri";
import { ReceiptView } from "./Receipt";

/** Quantities are thousandths: "2.5" -> 2500. No rounding: more than 3 decimals is refused. */
export function parseQty(text: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(text.trim());
  if (!m) return null;
  const milli = Number(m[1]) * 1000 + Number((m[2] ?? "0").padEnd(3, "0"));
  return milli > 0 ? milli : null;
}

export function formatQty(milli: number): string {
  const frac = String(milli % 1000).padStart(3, "0").replace(/0+$/, "");
  return `${Math.trunc(milli / 1000)}${frac ? `.${frac}` : ""}`;
}

type Item = Sellable & { qty_milli: number };

const sameLine = (a: Sellable, b: Sellable) =>
  a.variant_id === b.variant_id && a.product_unit_id === b.product_unit_id;

export function SaleScreen({
  shop,
  canSell,
  onSold,
}: {
  shop: ShopInfo;
  canSell: boolean;
  onSold: () => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [code, setCode] = useState("");
  const [results, setResults] = useState<Sellable[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const money = (m: number) => formatMoney(m, shop.currency);

  const focusScan = () => setTimeout(() => scanRef.current?.focus(), 0);

  // The core prices the bill every time it changes; the screen never does sums.
  useEffect(() => {
    if (items.length === 0) {
      setQuote(null);
      return;
    }
    const lines: CartLine[] = items.map((i) => ({
      variant_id: i.variant_id,
      product_unit_id: i.product_unit_id,
      qty_milli: i.qty_milli,
    }));
    pos.quote(lines).then(
      (q) => {
        setQuote(q);
        setError(null);
      },
      (e) => setError(String(e)),
    );
  }, [items]);

  const add = useCallback((s: Sellable, qty = 1000) => {
    setItems((prev) => {
      const at = prev.findIndex((p) => sameLine(p, s));
      if (at === -1) return [...prev, { ...s, qty_milli: qty }];
      const next = [...prev];
      next[at] = { ...next[at], qty_milli: next[at].qty_milli + qty };
      return next;
    });
    setResults([]);
    setCode("");
    focusScan();
  }, []);

  const submitCode = async () => {
    const text = code.trim();
    if (!text) return;
    setError(null);
    try {
      const hit = await pos.lookup(text);
      if (hit) {
        add(hit);
        return;
      }
      const found = await pos.search(text);
      if (found.length === 1) add(found[0]);
      else if (found.length === 0) setError(`Nothing found for "${text}".`);
      else setResults(found);
    } catch (e) {
      setError(String(e));
    }
  };

  const setQty = (index: number, text: string) => {
    const milli = parseQty(text);
    if (milli === null) return;
    setItems((prev) => prev.map((p, i) => (i === index ? { ...p, qty_milli: milli } : p)));
  };

  const finish = async (payments: Payment[]) => {
    setError(null);
    try {
      const r = await pos.completeSale(
        items.map((i) => ({ variant_id: i.variant_id, product_unit_id: i.product_unit_id, qty_milli: i.qty_milli })),
        payments,
      );
      setReceipt(r);
      setItems([]);
      setPaying(false);
      onSold();
    } catch (e) {
      setError(String(e));
    }
  };

  if (receipt) {
    return (
      <div className="sale-done">
        <ReceiptView receipt={receipt} />
        <div className="sale-done-actions">
          <div className="change">
            {receipt.change_minor > 0 ? <>Change: <b>{money(receipt.change_minor)}</b></> : "No change"}
          </div>
          <button onClick={() => window.print()}>Print receipt</button>
          <button
            className="secondary"
            autoFocus
            onClick={() => {
              setReceipt(null);
              focusScan();
            }}
          >
            New sale
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sale">
      <section className="sale-left">
        <form
          className="scan"
          onSubmit={(e) => {
            e.preventDefault();
            void submitCode();
          }}
        >
          <input
            ref={scanRef}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Scan a barcode, or type a name or code"
            aria-label="Scan or search"
            disabled={!canSell}
          />
          <button type="submit" disabled={!canSell}>
            Add
          </button>
        </form>
        {results.length > 0 && (
          <ul className="results" aria-label="Search results">
            {results.map((r) => (
              <li key={r.variant_id + (r.product_unit_id ?? "")}>
                <button className="result" onClick={() => add(r)}>
                  <span>{r.name}</span>
                  <span className="muted">{r.sku}</span>
                  <span className="num">{money(r.unit_price_minor)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="error">{error}</p>}

        <table className="cart">
          <thead>
            <tr>
              <th>Item</th>
              <th className="num">Qty</th>
              <th className="num">Price</th>
              <th className="num">Amount</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="muted empty">
                  {canSell ? "Scan the first item." : "Selling is paused. See the licence message above."}
                </td>
              </tr>
            )}
            {items.map((item, i) => {
              const line = quote?.lines[i];
              return (
                <tr key={item.variant_id + (item.product_unit_id ?? "")}>
                  <td>
                    {item.name}
                    {item.product_unit_id && <span className="muted"> ({item.unit_symbol})</span>}
                  </td>
                  <td className="num">
                    <input
                      className="qty"
                      aria-label={`Quantity of ${item.name}`}
                      defaultValue={formatQty(item.qty_milli)}
                      key={item.qty_milli}
                      inputMode="decimal"
                      onBlur={(e) => setQty(i, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          setQty(i, e.currentTarget.value);
                          focusScan();
                        }
                      }}
                    />{" "}
                    <span className="muted">{item.unit_symbol}</span>
                  </td>
                  <td className="num">{money(line?.unit_price_minor ?? item.unit_price_minor)}</td>
                  <td className="num">{line ? money(line.amount_minor) : "…"}</td>
                  <td>
                    <button
                      className="link"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <aside className="sale-right">
        <div className="total-box">
          <div className="muted">Total</div>
          <div className="total">{money(quote?.total_minor ?? 0)}</div>
          <div className="muted">Tax included {money(quote?.tax_minor ?? 0)}</div>
        </div>
        {paying && quote ? (
          <PayPanel total={quote.total_minor} currency={shop.currency} onPay={finish} onCancel={() => setPaying(false)} />
        ) : (
          <>
            <button className="big" disabled={!canSell || !quote || items.length === 0} onClick={() => setPaying(true)}>
              Pay
            </button>
            <button
              className="secondary"
              disabled={items.length === 0}
              onClick={() => {
                if (confirm("Clear this bill?")) setItems([]);
                focusScan();
              }}
            >
              Clear bill
            </button>
          </>
        )}
      </aside>
    </div>
  );
}

function PayPanel({
  total,
  currency,
  onPay,
  onCancel,
}: {
  total: number;
  currency: string;
  onPay: (p: Payment[]) => void;
  onCancel: () => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [tendered, setTendered] = useState("");
  const money = (m: number) => formatMoney(m, currency);
  const tenderedMinor = (() => {
    const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(tendered.trim());
    return m ? Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0")) : null;
  })();
  // Quick amounts: exact, then the next round notes above the total.
  const quick = [...new Set([total, ...[10000, 50000, 100000, 500000].map((n) => Math.ceil(total / n) * n)])]
    .filter((a) => a >= total)
    .slice(0, 4);

  const pay = (amount: number) => onPay([{ method, amount_minor: amount }]);

  return (
    <div className="pay">
      <div className="methods" role="radiogroup" aria-label="Payment method">
        {(["cash", "card", "qr"] as PaymentMethod[]).map((m) => (
          <button key={m} role="radio" aria-checked={method === m} className={method === m ? "on" : "secondary"} onClick={() => setMethod(m)}>
            {m === "qr" ? "QR" : m[0].toUpperCase() + m.slice(1)}
          </button>
        ))}
      </div>
      {method === "cash" ? (
        <>
          <div className="quick">
            {quick.map((a) => (
              <button key={a} className="secondary" onClick={() => pay(a)}>
                {money(a)}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (tenderedMinor !== null) pay(tenderedMinor);
            }}
          >
            <label>
              Cash received
              <input autoFocus inputMode="decimal" value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder={money(total)} />
            </label>
            {tenderedMinor !== null && tenderedMinor >= total && <p>Change: {money(tenderedMinor - total)}</p>}
            <button type="submit" className="big" disabled={tenderedMinor === null || tenderedMinor < total}>
              Finish sale
            </button>
          </form>
        </>
      ) : (
        <button className="big" onClick={() => pay(total)}>
          {method === "card" ? "Card paid" : "QR paid"}: {money(total)}
        </button>
      )}
      <button className="link" onClick={onCancel}>
        Back to the bill
      </button>
    </div>
  );
}
