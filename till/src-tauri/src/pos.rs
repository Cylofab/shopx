//! Selling on the till: the local catalog, pricing, finished sales and the
//! outbox that carries them to the server.
//!
//! - Prices and totals are worked out here, from the local catalog, never by
//!   the screen. The server works them out again (rule 2).
//! - A finished sale is written to `sales` and `outbox` in one transaction,
//!   so it is either fully kept or not made at all (rules 5 and 6).
//! - Everything works with no network: the catalog is local, and sales wait
//!   in the outbox until a sync delivers them.

use crate::error::{CoreError, Result};
use crate::money;
use chrono::{DateTime, Local, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

pub const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS catalog_items (
    variant_id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    name TEXT NOT NULL,
    sku TEXT NOT NULL,
    price_minor INTEGER NOT NULL,
    tax_code TEXT,
    unit_symbol TEXT NOT NULL,
    allows_fraction INTEGER NOT NULL,
    is_active INTEGER NOT NULL,
    search TEXT NOT NULL,
    version INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS catalog_items_sku ON catalog_items(sku COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS catalog_barcodes (
    barcode TEXT PRIMARY KEY,
    variant_id TEXT NOT NULL,
    product_unit_id TEXT,
    factor_milli INTEGER NOT NULL,
    price_minor INTEGER,
    unit_symbol TEXT
);
CREATE INDEX IF NOT EXISTS catalog_barcodes_variant ON catalog_barcodes(variant_id);
CREATE TABLE IF NOT EXISTS tax_rates (
    code TEXT NOT NULL,
    rate_bp INTEGER NOT NULL,
    starts_on TEXT NOT NULL,
    ends_on TEXT
);
-- Finished sales kept on the till for reprints and the day's totals.
CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    sold_at TEXT NOT NULL,
    total_minor INTEGER NOT NULL,
    receipt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sales_sold_at ON sales(sold_at);
";

mod keys {
    pub const CATALOG_VERSION: &str = "catalog.version";
    pub const SHOP: &str = "shop.info";
    pub const RECEIPT_SEQ: &str = "receipt.seq";
    pub const LAST_SYNC: &str = "sync.last_at";
    pub const LAST_SYNC_ERROR: &str = "sync.last_error";
}

// ---- What the server sends ------------------------------------------------

#[derive(Debug, Clone, Deserialize)]
pub struct CatalogPage {
    pub business: PageBusiness,
    pub branch: PageBranch,
    pub device: PageDevice,
    pub version: i64,
    pub has_more: bool,
    pub variants: Vec<CatalogItem>,
    pub tax_rates: Vec<TaxRate>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PageBusiness {
    pub name: String,
    pub vat_number: Option<String>,
    pub currency: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PageBranch {
    pub code: String,
    pub name: String,
    pub address: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PageDevice {
    pub name: String,
    pub number: i64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct CatalogItem {
    pub id: String,
    pub product_id: String,
    pub name: String,
    pub sku: String,
    pub price_minor: i64,
    pub tax_code: Option<String>,
    pub unit_symbol: String,
    pub allows_fraction: bool,
    pub is_active: bool,
    pub version: i64,
    pub barcodes: Vec<CatalogBarcode>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct CatalogBarcode {
    pub barcode: String,
    pub product_unit_id: Option<String>,
    pub factor_milli: i64,
    pub price_minor: Option<i64>,
    pub unit_symbol: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TaxRate {
    pub code: String,
    pub rate_bp: i64,
    pub starts_on: String,
    pub ends_on: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaleResult {
    pub id: String,
    pub status: String,
    pub error: Option<String>,
}

// ---- What the screens get ------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ShopInfo {
    pub business_name: String,
    pub vat_number: Option<String>,
    pub currency: String,
    pub branch_code: String,
    pub branch_name: String,
    pub branch_address: Option<String>,
    pub device_name: String,
    pub device_number: i64,
}

/// Something the cashier can put on a bill: a product in its base unit, or a
/// pack of it when scanned by the pack's barcode.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Sellable {
    pub variant_id: String,
    pub product_unit_id: Option<String>,
    pub name: String,
    pub sku: String,
    pub unit_symbol: String,
    pub allows_fraction: bool,
    pub unit_price_minor: i64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct CartLine {
    pub variant_id: String,
    pub product_unit_id: Option<String>,
    pub qty_milli: i64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Payment {
    pub method: String,
    pub amount_minor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuoteLine {
    pub line_no: i64,
    pub variant_id: String,
    pub product_unit_id: Option<String>,
    pub name: String,
    pub unit_symbol: String,
    pub qty_milli: i64,
    pub unit_price_minor: i64,
    pub amount_minor: i64,
    pub tax_code: Option<String>,
    pub tax_rate_bp: i64,
    pub tax_minor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Quote {
    pub lines: Vec<QuoteLine>,
    pub total_minor: i64,
    pub tax_minor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Receipt {
    pub id: String,
    pub number: String,
    pub sold_at: DateTime<Utc>,
    pub shop: ShopInfo,
    pub tax_invoice: bool,
    pub lines: Vec<QuoteLine>,
    pub total_minor: i64,
    pub tax_minor: i64,
    pub payments: Vec<Payment>,
    pub paid_minor: i64,
    pub change_minor: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct SyncStatus {
    pub unsent: i64,
    pub failing: i64,
    pub last_error: Option<String>,
    pub last_sync_at: Option<String>,
    pub catalog_version: i64,
    pub catalog_items: i64,
    pub today_count: i64,
    pub today_total_minor: i64,
}

// ---- Catalog ----------------------------------------------------------------

fn kv_get(conn: &Connection, key: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row("SELECT value FROM kv WHERE key = ?1", params![key], |r| {
            r.get(0)
        })
        .optional()?)
}

fn kv_set(conn: &Connection, key: &str, value: &str) -> Result<()> {
    conn.execute(
        "INSERT INTO kv(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn catalog_version(conn: &Connection) -> Result<i64> {
    Ok(kv_get(conn, keys::CATALOG_VERSION)?
        .and_then(|v| v.parse().ok())
        .unwrap_or(0))
}

pub fn shop(conn: &Connection) -> Result<Option<ShopInfo>> {
    Ok(kv_get(conn, keys::SHOP)?.and_then(|v| serde_json::from_str(&v).ok()))
}

/// Apply one page from the server. Each variant arrives whole and replaces
/// what the till had, barcodes included. One transaction per page, so a page
/// is either fully applied (and the version moves) or not at all.
pub fn apply_catalog_page(conn: &Connection, page: &CatalogPage) -> Result<()> {
    let tx = conn.unchecked_transaction()?;
    {
        let mut upsert = tx.prepare_cached(
            "INSERT INTO catalog_items(variant_id, product_id, name, sku, price_minor, tax_code, unit_symbol, allows_fraction, is_active, search, version)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(variant_id) DO UPDATE SET product_id = excluded.product_id, name = excluded.name, sku = excluded.sku,
                price_minor = excluded.price_minor, tax_code = excluded.tax_code, unit_symbol = excluded.unit_symbol,
                allows_fraction = excluded.allows_fraction, is_active = excluded.is_active, search = excluded.search, version = excluded.version",
        )?;
        let mut drop_codes =
            tx.prepare_cached("DELETE FROM catalog_barcodes WHERE variant_id = ?1")?;
        // INSERT OR REPLACE: a barcode that moved to this product leaves the old one.
        let mut add_code = tx.prepare_cached(
            "INSERT OR REPLACE INTO catalog_barcodes(barcode, variant_id, product_unit_id, factor_milli, price_minor, unit_symbol) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )?;
        for v in &page.variants {
            let search = format!("{} {}", v.name.to_lowercase(), v.sku.to_lowercase());
            upsert.execute(params![
                v.id,
                v.product_id,
                v.name,
                v.sku,
                v.price_minor,
                v.tax_code,
                v.unit_symbol,
                v.allows_fraction,
                v.is_active,
                search,
                v.version
            ])?;
            drop_codes.execute(params![v.id])?;
            for b in &v.barcodes {
                add_code.execute(params![
                    b.barcode,
                    v.id,
                    b.product_unit_id,
                    b.factor_milli,
                    b.price_minor,
                    b.unit_symbol
                ])?;
            }
        }
        tx.execute("DELETE FROM tax_rates", [])?;
        let mut add_rate = tx.prepare_cached(
            "INSERT INTO tax_rates(code, rate_bp, starts_on, ends_on) VALUES (?1, ?2, ?3, ?4)",
        )?;
        for t in &page.tax_rates {
            add_rate.execute(params![t.code, t.rate_bp, t.starts_on, t.ends_on])?;
        }
    }
    let shop = ShopInfo {
        business_name: page.business.name.clone(),
        vat_number: page.business.vat_number.clone().filter(|v| !v.is_empty()),
        currency: page.business.currency.clone(),
        branch_code: page.branch.code.clone(),
        branch_name: page.branch.name.clone(),
        branch_address: page.branch.address.clone(),
        device_name: page.device.name.clone(),
        device_number: page.device.number,
    };
    kv_set(&tx, keys::SHOP, &serde_json::to_string(&shop)?)?;
    if page.version > catalog_version(&tx)? {
        kv_set(&tx, keys::CATALOG_VERSION, &page.version.to_string())?;
    }
    tx.commit()?;
    Ok(())
}

fn sellable_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Sellable> {
    let price: i64 = r.get("price_minor")?;
    let factor: Option<i64> = r.get("factor_milli")?;
    let pack_price: Option<i64> = r.get("pack_price")?;
    let pack_unit: Option<String> = r.get("pack_unit")?;
    let pack_id: Option<String> = r.get("product_unit_id")?;
    let unit_price = match (pack_id.as_ref(), pack_price, factor) {
        (Some(_), Some(p), _) => p,
        (Some(_), None, Some(f)) => money::times_qty(price, f),
        _ => price,
    };
    Ok(Sellable {
        variant_id: r.get("variant_id")?,
        product_unit_id: pack_id.clone(),
        name: r.get("name")?,
        sku: r.get("sku")?,
        unit_symbol: if pack_id.is_some() {
            pack_unit.unwrap_or_else(|| "pack".into())
        } else {
            r.get("unit_symbol")?
        },
        // A pack is counted in whole packs.
        allows_fraction: pack_id.is_none() && r.get::<_, bool>("allows_fraction")?,
        unit_price_minor: unit_price,
    })
}

/// A scanned or typed code: a barcode first, then a product code.
pub fn lookup(conn: &Connection, code: &str) -> Result<Option<Sellable>> {
    let code = code.trim();
    if code.is_empty() {
        return Ok(None);
    }
    let by_barcode = conn
        .prepare_cached(
            "SELECT i.variant_id, i.name, i.sku, i.price_minor, i.unit_symbol, i.allows_fraction,
                    b.product_unit_id, b.factor_milli, b.price_minor AS pack_price, b.unit_symbol AS pack_unit
             FROM catalog_barcodes b JOIN catalog_items i ON i.variant_id = b.variant_id
             WHERE b.barcode = ?1 AND i.is_active = 1",
        )?
        .query_row(params![code], sellable_from_row)
        .optional()?;
    if by_barcode.is_some() {
        return Ok(by_barcode);
    }
    Ok(conn
        .prepare_cached(
            "SELECT variant_id, name, sku, price_minor, unit_symbol, allows_fraction,
                    NULL AS product_unit_id, NULL AS factor_milli, NULL AS pack_price, NULL AS pack_unit
             FROM catalog_items WHERE sku = ?1 COLLATE NOCASE AND is_active = 1 LIMIT 1",
        )?
        .query_row(params![code], sellable_from_row)
        .optional()?)
}

/// Products whose name or code contains every word typed.
pub fn search(conn: &Connection, text: &str, limit: i64) -> Result<Vec<Sellable>> {
    let words: Vec<String> = text
        .split_whitespace()
        .take(5)
        .map(|w| {
            format!(
                "%{}%",
                w.to_lowercase()
                    .replace('\\', "\\\\")
                    .replace('%', "\\%")
                    .replace('_', "\\_")
            )
        })
        .collect();
    if words.is_empty() {
        return Ok(vec![]);
    }
    let mut sql = String::from(
        "SELECT variant_id, name, sku, price_minor, unit_symbol, allows_fraction,
                NULL AS product_unit_id, NULL AS factor_milli, NULL AS pack_price, NULL AS pack_unit
         FROM catalog_items WHERE is_active = 1",
    );
    for i in 0..words.len() {
        sql.push_str(&format!(" AND search LIKE ?{} ESCAPE '\\'", i + 1));
    }
    sql.push_str(&format!(" ORDER BY name LIMIT {}", limit.clamp(1, 100)));
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(rusqlite::params_from_iter(words.iter()), sellable_from_row)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

// ---- Pricing and finishing a sale -------------------------------------------

fn tax_rate(conn: &Connection, code: Option<&str>, date: &str) -> Result<i64> {
    let Some(code) = code.filter(|c| !c.is_empty()) else {
        return Ok(0);
    };
    Ok(conn
        .query_row(
            "SELECT rate_bp FROM tax_rates WHERE code = ?1 AND starts_on <= ?2 AND (ends_on IS NULL OR ends_on >= ?2)
             ORDER BY starts_on DESC LIMIT 1",
            params![code, date],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or(0))
}

/// Price every line from the local catalog. The same rules as the server's
/// SaleRecorder: line amount = price x quantity, tax is inside the price.
pub fn quote(conn: &Connection, lines: &[CartLine], now: DateTime<Utc>) -> Result<Quote> {
    let date = now.with_timezone(&Local).format("%Y-%m-%d").to_string();
    let mut out = Vec::with_capacity(lines.len());
    let (mut total, mut tax) = (0i64, 0i64);
    for (i, l) in lines.iter().enumerate() {
        if l.qty_milli <= 0 || l.qty_milli > 1_000_000_000 {
            return Err(CoreError::Sale(format!(
                "line {}: quantity must be more than zero",
                i + 1
            )));
        }
        let item: Option<(String, String, i64, Option<String>, String, bool)> = conn
            .query_row(
                "SELECT name, sku, price_minor, tax_code, unit_symbol, allows_fraction FROM catalog_items WHERE variant_id = ?1 AND is_active = 1",
                params![l.variant_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
            )
            .optional()?;
        let Some((name, _sku, base_price, tax_code, base_unit, allows_fraction)) = item else {
            return Err(CoreError::Sale(format!(
                "line {}: this product is no longer for sale",
                i + 1
            )));
        };
        let (unit_price, unit_symbol, fraction_ok) = match &l.product_unit_id {
            None => (base_price, base_unit, allows_fraction),
            Some(pack) => {
                let p: Option<(i64, Option<i64>, Option<String>)> = conn
                    .query_row(
                        "SELECT factor_milli, price_minor, unit_symbol FROM catalog_barcodes WHERE variant_id = ?1 AND product_unit_id = ?2 LIMIT 1",
                        params![l.variant_id, pack],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )
                    .optional()?;
                let (factor, price, unit) = p.ok_or_else(|| {
                    CoreError::Sale(format!("line {}: this pack is no longer sold", i + 1))
                })?;
                (
                    price.unwrap_or_else(|| money::times_qty(base_price, factor)),
                    unit.unwrap_or_else(|| "pack".into()),
                    false,
                )
            }
        };
        if !fraction_ok && l.qty_milli % 1000 != 0 {
            return Err(CoreError::Sale(format!(
                "line {}: {name} is sold in whole {unit_symbol}",
                i + 1
            )));
        }
        let amount = money::times_qty(unit_price, l.qty_milli);
        let rate = tax_rate(conn, tax_code.as_deref(), &date)?;
        let line_tax = money::inclusive_tax(amount, rate);
        total += amount;
        tax += line_tax;
        out.push(QuoteLine {
            line_no: i as i64 + 1,
            variant_id: l.variant_id.clone(),
            product_unit_id: l.product_unit_id.clone(),
            name,
            unit_symbol,
            qty_milli: l.qty_milli,
            unit_price_minor: unit_price,
            amount_minor: amount,
            tax_code,
            tax_rate_bp: rate,
            tax_minor: line_tax,
        });
    }
    Ok(Quote {
        lines: out,
        total_minor: total,
        tax_minor: tax,
    })
}

/// Finish a sale: price it, check the payment, and keep it with its outbox
/// entry in one transaction. Returns the receipt to print.
pub fn complete_sale(
    conn: &Connection,
    lines: &[CartLine],
    payments: &[Payment],
    now: DateTime<Utc>,
) -> Result<Receipt> {
    if lines.is_empty() {
        return Err(CoreError::Sale("the bill is empty".into()));
    }
    let shop = shop(conn)?.ok_or_else(|| {
        CoreError::Sale("this till has not downloaded the shop's products yet".into())
    })?;
    let q = quote(conn, lines, now)?;

    let mut tendered = 0i64;
    let mut cash = 0i64;
    for p in payments {
        if !matches!(p.method.as_str(), "cash" | "card" | "qr") {
            return Err(CoreError::Sale(format!(
                "unknown payment method {}",
                p.method
            )));
        }
        if p.amount_minor <= 0 {
            return Err(CoreError::Sale(
                "payment amounts must be more than zero".into(),
            ));
        }
        tendered += p.amount_minor;
        if p.method == "cash" {
            cash += p.amount_minor;
        }
    }
    if tendered < q.total_minor {
        return Err(CoreError::Sale(format!(
            "{} more is needed",
            money::format(q.total_minor - tendered)
        )));
    }
    let change = tendered - q.total_minor;
    if change > cash {
        return Err(CoreError::Sale(
            "card and QR payments cannot be more than the bill: change comes only from cash".into(),
        ));
    }

    let tx = conn.unchecked_transaction()?;
    let seq = kv_get(&tx, keys::RECEIPT_SEQ)?
        .and_then(|v| v.parse::<i64>().ok())
        .unwrap_or(0)
        + 1;
    kv_set(&tx, keys::RECEIPT_SEQ, &seq.to_string())?;
    let id = uuid::Uuid::now_v7().to_string();
    let number = format!("{}-{:02}-{:06}", shop.branch_code, shop.device_number, seq);
    let receipt = Receipt {
        id: id.clone(),
        number: number.clone(),
        sold_at: now,
        tax_invoice: shop.vat_number.is_some(),
        shop,
        lines: q.lines,
        total_minor: q.total_minor,
        tax_minor: q.tax_minor,
        payments: payments.to_vec(),
        paid_minor: tendered,
        change_minor: change,
    };
    let sold_at = now.to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    let payload = serde_json::json!({
        "id": id,
        "number": number,
        "sold_at": sold_at,
        "lines": receipt.lines.iter().map(|l| serde_json::json!({
            "line_no": l.line_no,
            "variant_id": l.variant_id,
            "product_unit_id": l.product_unit_id,
            "qty_milli": l.qty_milli,
            "unit_price_minor": l.unit_price_minor,
            "discount_minor": 0,
        })).collect::<Vec<_>>(),
        "payments": payments.iter().map(|p| serde_json::json!({"method": p.method, "amount_minor": p.amount_minor})).collect::<Vec<_>>(),
        "total_minor": receipt.total_minor,
    });
    tx.execute(
        "INSERT INTO sales(id, number, sold_at, total_minor, receipt) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            id,
            number,
            sold_at,
            receipt.total_minor,
            serde_json::to_string(&receipt)?
        ],
    )?;
    tx.execute(
        "INSERT INTO outbox(id, kind, payload, created_at) VALUES (?1, 'sale', ?2, ?3)",
        params![id, payload.to_string(), sold_at],
    )?;
    tx.commit()?;
    Ok(receipt)
}

pub fn receipt(conn: &Connection, sale_id: &str) -> Result<Option<Receipt>> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT receipt FROM sales WHERE id = ?1",
            params![sale_id],
            |r| r.get(0),
        )
        .optional()?;
    Ok(match raw {
        Some(r) => Some(serde_json::from_str(&r)?),
        None => None,
    })
}

pub fn last_receipt(conn: &Connection) -> Result<Option<Receipt>> {
    let id: Option<String> = conn
        .query_row(
            "SELECT id FROM sales ORDER BY sold_at DESC, id DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()?;
    match id {
        Some(id) => receipt(conn, &id),
        None => Ok(None),
    }
}

// ---- Outbox -------------------------------------------------------------------

/// Unsent sales after `after_id`, oldest first. Ids are UUIDv7, so id order is
/// time order and one sync pass can walk the whole outbox once.
pub fn outbox_batch(
    conn: &Connection,
    after_id: &str,
    limit: i64,
) -> Result<Vec<(String, serde_json::Value)>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, payload FROM outbox WHERE sent_at IS NULL AND kind = 'sale' AND id > ?1 ORDER BY id LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![after_id, limit], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
    })?;
    let mut out = vec![];
    for row in rows {
        let (id, payload) = row?;
        out.push((id, serde_json::from_str(&payload)?));
    }
    Ok(out)
}

/// "accepted" and "duplicate" both mean the server has the sale: done.
/// Anything else stays in the outbox with the reason, to retry or show.
pub fn mark_results(
    conn: &Connection,
    results: &[SaleResult],
    now: DateTime<Utc>,
) -> Result<usize> {
    let tx = conn.unchecked_transaction()?;
    let mut done = 0;
    for r in results {
        if r.status == "accepted" || r.status == "duplicate" {
            done += tx.execute(
                "UPDATE outbox SET sent_at = ?2, last_error = NULL, attempts = attempts + 1 WHERE id = ?1 AND sent_at IS NULL",
                params![r.id, now.to_rfc3339()],
            )?;
        } else {
            tx.execute(
                "UPDATE outbox SET attempts = attempts + 1, last_error = ?2 WHERE id = ?1",
                params![
                    r.id,
                    format!("{}: {}", r.status, r.error.clone().unwrap_or_default())
                ],
            )?;
        }
    }
    tx.commit()?;
    Ok(done)
}

pub fn record_sync(conn: &Connection, error: Option<&str>, now: DateTime<Utc>) -> Result<()> {
    match error {
        None => {
            kv_set(conn, keys::LAST_SYNC, &now.to_rfc3339())?;
            conn.execute(
                "DELETE FROM kv WHERE key = ?1",
                params![keys::LAST_SYNC_ERROR],
            )?;
        }
        Some(e) => kv_set(conn, keys::LAST_SYNC_ERROR, e)?,
    }
    Ok(())
}

pub fn sync_status(conn: &Connection, now: DateTime<Utc>) -> Result<SyncStatus> {
    let count = |sql: &str| -> Result<i64> { Ok(conn.query_row(sql, [], |r| r.get(0))?) };
    let midnight = now
        .with_timezone(&Local)
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .and_then(|t| t.and_local_timezone(Local).earliest())
        .map(|t| {
            t.with_timezone(&Utc)
                .to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
        })
        .unwrap_or_default();
    let (today_count, today_total): (i64, i64) = conn.query_row(
        "SELECT count(*), coalesce(sum(total_minor), 0) FROM sales WHERE sold_at >= ?1",
        params![midnight],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    Ok(SyncStatus {
        unsent: count("SELECT count(*) FROM outbox WHERE sent_at IS NULL")?,
        failing: count(
            "SELECT count(*) FROM outbox WHERE sent_at IS NULL AND last_error IS NOT NULL",
        )?,
        last_error: kv_get(conn, keys::LAST_SYNC_ERROR)?,
        last_sync_at: kv_get(conn, keys::LAST_SYNC)?,
        catalog_version: catalog_version(conn)?,
        catalog_items: count("SELECT count(*) FROM catalog_items WHERE is_active = 1")?,
        today_count,
        today_total_minor: today_total,
    })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::secrets::MemoryStore;
    use crate::store::LocalStore;

    pub fn page(items: Vec<CatalogItem>, version: i64) -> CatalogPage {
        CatalogPage {
            business: PageBusiness {
                name: "Demo Grocery".into(),
                vat_number: Some("123456789-7000".into()),
                currency: "LKR".into(),
            },
            branch: PageBranch {
                code: "MAIN".into(),
                name: "Main branch".into(),
                address: Some("12 Galle Road, Colombo".into()),
            },
            device: PageDevice {
                name: "Counter 1".into(),
                number: 1,
            },
            version,
            has_more: false,
            variants: items,
            tax_rates: vec![
                TaxRate {
                    code: "VAT".into(),
                    rate_bp: 1800,
                    starts_on: "2024-01-01".into(),
                    ends_on: None,
                },
                TaxRate {
                    code: "EXEMPT".into(),
                    rate_bp: 0,
                    starts_on: "2024-01-01".into(),
                    ends_on: None,
                },
            ],
        }
    }

    pub fn item(id: &str, name: &str, price: i64, barcodes: &[&str], version: i64) -> CatalogItem {
        CatalogItem {
            id: id.into(),
            product_id: format!("p-{id}"),
            name: name.into(),
            sku: format!("SKU-{id}"),
            price_minor: price,
            tax_code: Some("VAT".into()),
            unit_symbol: "pcs".into(),
            allows_fraction: false,
            is_active: true,
            version,
            barcodes: barcodes
                .iter()
                .map(|b| CatalogBarcode {
                    barcode: (*b).into(),
                    product_unit_id: None,
                    factor_milli: 1000,
                    price_minor: None,
                    unit_symbol: None,
                })
                .collect(),
        }
    }

    pub fn store() -> (tempfile::TempDir, LocalStore) {
        let dir = tempfile::tempdir().unwrap();
        let s = LocalStore::open(&dir.path().join("t.db"), &MemoryStore::default()).unwrap();
        (dir, s)
    }

    fn line(id: &str, qty: i64) -> CartLine {
        CartLine {
            variant_id: id.into(),
            product_unit_id: None,
            qty_milli: qty,
        }
    }

    fn cash(amount: i64) -> Vec<Payment> {
        vec![Payment {
            method: "cash".into(),
            amount_minor: amount,
        }]
    }

    #[test]
    fn catalog_pages_replace_items_and_move_barcodes() {
        let (_d, s) = store();
        let c = s.conn();
        apply_catalog_page(
            c,
            &page(
                vec![
                    item("a", "Ceylon Tea", 11800, &["111"], 1),
                    item("b", "Coffee", 50000, &["222"], 2),
                ],
                2,
            ),
        )
        .unwrap();
        assert_eq!(catalog_version(c).unwrap(), 2);
        assert_eq!(lookup(c, "111").unwrap().unwrap().name, "Ceylon Tea");
        assert_eq!(lookup(c, "sku-b").unwrap().unwrap().name, "Coffee");
        assert_eq!(search(c, "ceylon", 10).unwrap().len(), 1);

        // Barcode 111 moves to Coffee and Tea is taken off sale.
        let mut tea = item("a", "Ceylon Tea", 11800, &[], 3);
        tea.is_active = false;
        apply_catalog_page(
            c,
            &page(vec![tea, item("b", "Coffee", 52000, &["222", "111"], 4)], 4),
        )
        .unwrap();
        let coffee = lookup(c, "111").unwrap().unwrap();
        assert_eq!(
            (coffee.name.as_str(), coffee.unit_price_minor),
            ("Coffee", 52000)
        );
        assert!(search(c, "tea", 10).unwrap().is_empty());
        assert!(lookup(c, "SKU-a").unwrap().is_none());
    }

    #[test]
    fn totals_match_the_server_and_the_sale_waits_in_the_outbox() {
        let (_d, s) = store();
        let c = s.conn();
        apply_catalog_page(c, &page(vec![item("a", "Tea", 11800, &["111"], 1)], 1)).unwrap();

        // Same numbers as the server test: 2 x 118.00 = 236.00, of which 36.00 is VAT.
        let r = complete_sale(c, &[line("a", 2000)], &cash(30000), Utc::now()).unwrap();
        assert_eq!(
            (r.total_minor, r.tax_minor, r.change_minor),
            (23600, 3600, 6400)
        );
        assert_eq!(r.number, "MAIN-01-000001");
        assert!(r.tax_invoice);

        let batch = outbox_batch(c, "", 100).unwrap();
        assert_eq!(batch.len(), 1);
        assert_eq!(batch[0].1["total_minor"], 23600);
        assert_eq!(batch[0].1["lines"][0]["unit_price_minor"], 11800);
        assert_eq!(last_receipt(c).unwrap().unwrap().id, r.id);

        let second = complete_sale(c, &[line("a", 1000)], &cash(11800), Utc::now()).unwrap();
        assert_eq!(second.number, "MAIN-01-000002");
    }

    #[test]
    fn payments_must_cover_the_bill_and_change_comes_only_from_cash() {
        let (_d, s) = store();
        let c = s.conn();
        apply_catalog_page(c, &page(vec![item("a", "Tea", 10000, &[], 1)], 1)).unwrap();
        let lines = [line("a", 1000)];
        assert!(complete_sale(c, &lines, &cash(9999), Utc::now()).is_err());
        let card = |a| Payment {
            method: "card".into(),
            amount_minor: a,
        };
        assert!(complete_sale(c, &lines, &[card(12000)], Utc::now()).is_err());
        assert!(complete_sale(c, &[line("a", 1500)], &cash(20000), Utc::now()).is_err()); // pieces are whole
        assert!(complete_sale(c, &[], &cash(100), Utc::now()).is_err());
        // Nothing failed half-way: no sale, no outbox entry, no number used.
        assert!(outbox_batch(c, "", 10).unwrap().is_empty());
        let ok = complete_sale(
            c,
            &lines,
            &[
                card(4000),
                Payment {
                    method: "cash".into(),
                    amount_minor: 10000,
                },
            ],
            Utc::now(),
        )
        .unwrap();
        assert_eq!(
            (ok.change_minor, ok.number.as_str()),
            (4000, "MAIN-01-000001")
        );
    }

    #[test]
    fn a_pack_barcode_sells_the_pack_at_its_price() {
        let (_d, s) = store();
        let c = s.conn();
        let mut soap = item("s", "Soap", 10000, &["SOAP1"], 1);
        soap.barcodes.push(CatalogBarcode {
            barcode: "PACK6".into(),
            product_unit_id: Some("pu-6".into()),
            factor_milli: 6000,
            price_minor: Some(55000),
            unit_symbol: Some("pk6".into()),
        });
        apply_catalog_page(c, &page(vec![soap], 1)).unwrap();
        let pack = lookup(c, "PACK6").unwrap().unwrap();
        assert_eq!(
            (
                pack.unit_price_minor,
                pack.unit_symbol.as_str(),
                pack.allows_fraction
            ),
            (55000, "pk6", false)
        );
        let q = quote(
            c,
            &[CartLine {
                variant_id: "s".into(),
                product_unit_id: Some("pu-6".into()),
                qty_milli: 2000,
            }],
            Utc::now(),
        )
        .unwrap();
        assert_eq!(q.total_minor, 110000);
    }

    #[test]
    fn five_hundred_offline_sales_all_arrive_once_even_when_responses_are_lost() {
        let (_d, s) = store();
        let c = s.conn();
        apply_catalog_page(
            c,
            &page(
                vec![
                    item("a", "Tea", 11800, &[], 1),
                    item("b", "Rice", 25000, &[], 2),
                ],
                2,
            ),
        )
        .unwrap();
        for i in 0..500 {
            let lines = [line("a", 1000 * (1 + i % 3)), line("b", 1000)];
            complete_sale(c, &lines, &cash(200_000), Utc::now()).unwrap();
        }
        assert_eq!(sync_status(c, Utc::now()).unwrap().unsent, 500);

        // A pretend server that records each id once, like SaleRecorder.
        let mut server = std::collections::HashSet::new();
        let mut deliver = |batch: &[(String, serde_json::Value)]| -> Vec<SaleResult> {
            batch
                .iter()
                .map(|(id, _)| SaleResult {
                    id: id.clone(),
                    status: if server.insert(id.clone()) {
                        "accepted"
                    } else {
                        "duplicate"
                    }
                    .into(),
                    error: None,
                })
                .collect()
        };

        // First batch reaches the server but the reply is lost: nothing marked.
        let first = outbox_batch(c, "", 100).unwrap();
        let _lost = deliver(&first);
        // The next sync sends everything, the first 100 again among it.
        let mut after = String::new();
        loop {
            let batch = outbox_batch(c, &after, 100).unwrap();
            let Some((last, _)) = batch.last() else { break };
            after = last.clone();
            let results = deliver(&batch);
            mark_results(c, &results, Utc::now()).unwrap();
        }
        assert_eq!(server.len(), 500);
        let st = sync_status(c, Utc::now()).unwrap();
        assert_eq!((st.unsent, st.today_count), (0, 500));
    }

    #[test]
    fn fifty_thousand_products_scan_and_search_fast() {
        let (_d, s) = store();
        let c = s.conn();
        let items: Vec<CatalogItem> = (0..50_000)
            .map(|i| {
                item(
                    &format!("v{i:05}"),
                    &format!("Product {i} Grocery item"),
                    1000 + i,
                    &[&format!("479{i:010}")],
                    i,
                )
            })
            .collect();
        apply_catalog_page(c, &page(items, 50_000)).unwrap();

        let started = std::time::Instant::now();
        let hit = lookup(c, "4790000043210").unwrap().unwrap();
        let scan = started.elapsed();
        assert_eq!(hit.name, "Product 43210 Grocery item");

        let started = std::time::Instant::now();
        let found = search(c, "43210 grocery", 30).unwrap();
        let typed = started.elapsed();
        assert_eq!(found.len(), 1);
        // Plan target: a scanned item shows in under 0.2 s with 50,000 products.
        assert!(scan.as_millis() < 200, "scan took {scan:?}");
        assert!(typed.as_millis() < 200, "search took {typed:?}");
        println!("50,000 products: scan {scan:?}, search {typed:?}");
    }
}
