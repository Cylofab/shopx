/**
 * Exact money in integer minor units (cents). Twin of web/app/Support/Money.php;
 * both are checked against fixtures/money-vectors.json. Every rounding goes
 * through divRound(), half away from zero. BigInt is used for intermediate
 * products so large amounts times quantities cannot lose precision.
 */

export type Minor = number;

export function divRound(numerator: number, denominator: number): number {
  return Number(divRoundBig(BigInt(numerator), BigInt(denominator)));
}

function divRoundBig(n: bigint, d: bigint): bigint {
  if (d === 0n) throw new RangeError("Division by zero");
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const abs = n < 0n ? -n : n;
  let q = abs / d;
  if ((abs % d) * 2n >= d) q += 1n;
  return n < 0n ? -q : q;
}

/** Unit price times quantity in thousandths. */
export function timesQty(priceMinor: Minor, qtyMilli: number): Minor {
  return Number(divRoundBig(BigInt(priceMinor) * BigInt(qtyMilli), 1000n));
}

/** Share in basis points (1250 = 12.5%). */
export function percent(amountMinor: Minor, basisPoints: number): Minor {
  return Number(divRoundBig(BigInt(amountMinor) * BigInt(basisPoints), 10000n));
}

/** Tax contained in a tax-inclusive amount. */
export function inclusiveTax(amountMinor: Minor, rateBp: number): Minor {
  return Number(divRoundBig(BigInt(amountMinor) * BigInt(rateBp), BigInt(10000 + rateBp)));
}

/** Split by weights; remainders go to the first parts so the sum is exact. */
export function allocate(amountMinor: Minor, weights: number[]): Minor[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) throw new RangeError("Weights must sum to a positive number");
  const parts = weights.map((w) => {
    const p = BigInt(amountMinor) * BigInt(w);
    // truncate toward zero, matching PHP intdiv
    return Number(p / BigInt(total));
  });
  let remainder = amountMinor - parts.reduce((a, b) => a + b, 0);
  const step = remainder >= 0 ? 1 : -1;
  for (let i = 0; remainder !== 0; i++, remainder -= step) {
    parts[i % parts.length] += step;
  }
  return parts;
}

export function parseMoney(decimal: string): Minor {
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(decimal.trim());
  if (!m) throw new RangeError(`Invalid money amount: ${decimal}`);
  const minor = Number(m[2]) * 100 + Number((m[3] ?? "0").padEnd(2, "0"));
  return m[1] === "-" ? -minor : minor;
}

export function formatMoney(minor: Minor, currency = "LKR"): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const whole = Math.trunc(abs / 100).toLocaleString("en-US");
  return `${sign}${currency} ${whole}.${String(abs % 100).padStart(2, "0")}`;
}
