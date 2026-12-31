//! Exact money in integer minor units (cents). Third twin of
//! `web/app/Support/Money.php` and `packages/shared/src/money.ts`; all three
//! are checked against `packages/shared/fixtures/money-vectors.json`.
//! Every rounding goes through `div_round`, half away from zero (rule 4).
//! `percent` joins when percentage discounts arrive with approvals (phase 3).

/// Integer division rounded half away from zero. i128 inside, so price times
/// quantity cannot overflow.
pub fn div_round(numerator: i128, denominator: i128) -> i64 {
    assert!(denominator != 0, "division by zero");
    let (n, d) = if denominator < 0 {
        (-numerator, -denominator)
    } else {
        (numerator, denominator)
    };
    let abs = n.abs();
    let mut q = abs / d;
    if (abs % d) * 2 >= d {
        q += 1;
    }
    let q = if n < 0 { -q } else { q };
    i64::try_from(q).expect("amount out of range")
}

/// Unit price times quantity in thousandths.
pub fn times_qty(price_minor: i64, qty_milli: i64) -> i64 {
    div_round(i128::from(price_minor) * i128::from(qty_milli), 1000)
}

/// Tax contained in a tax-inclusive amount: amount * rate / (1 + rate).
pub fn inclusive_tax(amount_minor: i64, rate_bp: i64) -> i64 {
    div_round(
        i128::from(amount_minor) * i128::from(rate_bp),
        10_000 + i128::from(rate_bp),
    )
}

/// "1,234.50" for receipts and screens. Display only.
pub fn format(minor: i64) -> String {
    let sign = if minor < 0 { "-" } else { "" };
    let abs = minor.unsigned_abs();
    let whole = (abs / 100).to_string();
    let mut grouped = String::new();
    for (i, c) in whole.chars().enumerate() {
        if i > 0 && (whole.len() - i) % 3 == 0 {
            grouped.push(',');
        }
        grouped.push(c);
    }
    format!("{sign}{grouped}.{:02}", abs % 100)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    const VECTORS: &str = include_str!("../../../packages/shared/fixtures/money-vectors.json");

    fn rows(v: &Value, key: &str) -> Vec<Vec<i64>> {
        v[key]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| {
                r.as_array()
                    .unwrap()
                    .iter()
                    .map(|n| n.as_i64().unwrap())
                    .collect()
            })
            .collect()
    }

    #[test]
    fn matches_the_shared_fixture_used_by_php_and_typescript() {
        let v: Value = serde_json::from_str(VECTORS).unwrap();
        for r in rows(&v, "divRound") {
            assert_eq!(div_round(r[0].into(), r[1].into()), r[2], "divRound {r:?}");
        }
        for r in rows(&v, "timesQty") {
            assert_eq!(times_qty(r[0], r[1]), r[2], "timesQty {r:?}");
        }
        for r in rows(&v, "inclusiveTax") {
            assert_eq!(inclusive_tax(r[0], r[1]), r[2], "inclusiveTax {r:?}");
        }
    }

    #[test]
    fn formats_for_receipts() {
        assert_eq!(format(123_456_789), "1,234,567.89");
        assert_eq!(format(5), "0.05");
        assert_eq!(format(-100_000), "-1,000.00");
    }
}
