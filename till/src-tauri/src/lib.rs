//! ShopX till. Licence checks, the device key and local storage live in
//! this compiled core; the React screens only call the commands below.

mod api;
mod core;
mod error;
mod identity;
mod licence;
mod money;
mod pos;
mod secrets;
mod store;

use crate::api::{ActivationStarted, LicenceServer};
use crate::core::{LicenceStatus, TillCore};
use crate::error::{CoreError, Result};
use crate::pos::{CartLine, Payment, Quote, Receipt, Sellable, ShopInfo, SyncStatus};
use crate::secrets::OsKeyring;
use serde::Serialize;
use tauri::{Manager, State};

/// Vendor public key compiled in at build time; the till can verify licences but never create them.
const VENDOR_PUBLIC_KEY: Option<&str> = option_env!("SHOPX_VENDOR_PUBLIC_KEY");

#[derive(Serialize)]
struct DeviceInfo {
    fingerprint: String,
    public_key: String,
    app_version: &'static str,
    server_url: Option<String>,
}

fn device_info_json() -> serde_json::Value {
    serde_json::json!({
        "os": std::env::consts::OS,
        "app_version": env!("CARGO_PKG_VERSION"),
    })
}

#[tauri::command]
fn device_info(core: State<'_, TillCore>) -> Result<DeviceInfo> {
    Ok(DeviceInfo {
        fingerprint: core.identity().fingerprint(),
        public_key: core.identity().public_key_b64(),
        app_version: env!("CARGO_PKG_VERSION"),
        server_url: core.server_url()?,
    })
}

#[tauri::command]
fn licence_status(core: State<'_, TillCore>) -> Result<LicenceStatus> {
    core.status(chrono::Utc::now())
}

#[tauri::command]
async fn start_activation(
    core: State<'_, TillCore>,
    server_url: String,
) -> Result<ActivationStarted> {
    let server = LicenceServer::new(&server_url)?;
    let started = server
        .start_activation(core.identity(), device_info_json())
        .await?;
    core.remember_activation(&server_url, &started.request_id)?;
    Ok(started)
}

/// Returns the new status once the owner has approved; Unactivated while pending.
#[tauri::command]
async fn poll_activation(core: State<'_, TillCore>) -> Result<LicenceStatus> {
    let url = core.server_url()?.ok_or(CoreError::NotActivated)?;
    let request_id = core.activation_request()?.ok_or(CoreError::NotActivated)?;
    let poll = LicenceServer::new(&url)?
        .poll_activation(&request_id)
        .await?;
    match (poll.status.as_str(), poll.pass) {
        ("approved", Some(pass)) => {
            core.accept_pass(&pass, None)?;
        }
        ("expired", _) | ("rejected", _) => {
            return Err(CoreError::Server(format!(
                "activation {}: start again",
                poll.status
            )));
        }
        _ => {}
    }
    core.status(chrono::Utc::now())
}

#[tauri::command]
fn offline_request_code(core: State<'_, TillCore>) -> Result<String> {
    core.identity()
        .offline_request_code("till", device_info_json())
}

#[tauri::command]
fn enter_response_code(core: State<'_, TillCore>, code: String) -> Result<LicenceStatus> {
    core.accept_pass(&code, None)?;
    core.status(chrono::Utc::now())
}

/// Quiet daily renewal while online.
#[tauri::command]
async fn renew_pass(core: State<'_, TillCore>) -> Result<LicenceStatus> {
    let url = core.server_url()?.ok_or(CoreError::NotActivated)?;
    let device_id = core.device_id()?.ok_or(CoreError::NotActivated)?;
    let renewed = LicenceServer::new(&url)?
        .renew(core.identity(), &device_id)
        .await?;
    core.accept_pass(&renewed.pass, Some(renewed.server_time))?;
    core.status(chrono::Utc::now())
}

#[tauri::command]
fn shop_info(core: State<'_, TillCore>) -> Result<Option<ShopInfo>> {
    core.pos(pos::shop)
}

/// A scanned barcode or typed product code.
#[tauri::command]
fn catalog_lookup(core: State<'_, TillCore>, code: String) -> Result<Option<Sellable>> {
    core.pos(|c| pos::lookup(c, &code))
}

#[tauri::command]
fn catalog_search(core: State<'_, TillCore>, text: String) -> Result<Vec<Sellable>> {
    core.pos(|c| pos::search(c, &text, 30))
}

/// Prices and totals for the bill on screen, worked out by the core.
#[tauri::command]
fn quote_cart(core: State<'_, TillCore>, lines: Vec<CartLine>) -> Result<Quote> {
    core.pos(|c| pos::quote(c, &lines, chrono::Utc::now()))
}

#[tauri::command]
fn complete_sale(
    core: State<'_, TillCore>,
    lines: Vec<CartLine>,
    payments: Vec<Payment>,
) -> Result<Receipt> {
    core.complete_sale(&lines, &payments, chrono::Utc::now())
}

#[tauri::command]
fn last_receipt(core: State<'_, TillCore>) -> Result<Option<Receipt>> {
    core.pos(pos::last_receipt)
}

#[tauri::command]
fn sync_status(core: State<'_, TillCore>) -> Result<SyncStatus> {
    core.pos(|c| pos::sync_status(c, chrono::Utc::now()))
}

#[tauri::command]
async fn sync_now(core: State<'_, TillCore>) -> Result<SyncStatus> {
    let url = core.server_url()?.ok_or(CoreError::NotActivated)?;
    let device_id = core.device_id()?.ok_or(CoreError::NotActivated)?;
    let server = LicenceServer::new(&url)?;
    core.sync(&server, &device_id).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let secrets = OsKeyring::new(app.config().identifier.clone());
            let core = TillCore::open(&dir.join("till.db"), &secrets, VENDOR_PUBLIC_KEY)
                .map_err(|e| Box::<dyn std::error::Error>::from(e.to_string()))?;
            app.manage(core);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            device_info,
            licence_status,
            start_activation,
            poll_activation,
            offline_request_code,
            enter_response_code,
            renew_pass,
            shop_info,
            catalog_lookup,
            catalog_search,
            quote_cart,
            complete_sale,
            last_receipt,
            sync_status,
            sync_now,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod live_tests {
    //! Against a running web app:
    //!   SHOPX_E2E_URL=http://127.0.0.1:8000 SHOPX_E2E_VENDOR_KEY=<public key> \
    //!   SHOPX_E2E_CODE_FILE=/tmp/code cargo test live_ -- --ignored --nocapture
    //! then approve the code written to SHOPX_E2E_CODE_FILE (web UI or `php artisan licence:approve`).
    use super::*;
    use crate::licence::State as L;
    use crate::secrets::MemoryStore;

    #[test]
    #[ignore]
    fn live_activation_and_renewal() {
        let url = std::env::var("SHOPX_E2E_URL").expect("SHOPX_E2E_URL");
        let key = std::env::var("SHOPX_E2E_VENDOR_KEY").expect("SHOPX_E2E_VENDOR_KEY");
        let code_file = std::env::var("SHOPX_E2E_CODE_FILE").expect("SHOPX_E2E_CODE_FILE");
        let dir = tempfile::tempdir().unwrap();
        let core = TillCore::open(
            &dir.path().join("t.db"),
            &MemoryStore::default(),
            Some(&key),
        )
        .unwrap();
        let server = LicenceServer::new(&url).unwrap();

        tauri::async_runtime::block_on(async {
            let started = server
                .start_activation(core.identity(), device_info_json())
                .await
                .unwrap();
            core.remember_activation(&url, &started.request_id).unwrap();
            std::fs::write(&code_file, &started.code).unwrap();
            println!("activation code {}", started.code);

            let mut activated = false;
            for _ in 0..60 {
                let poll = server.poll_activation(&started.request_id).await.unwrap();
                if let (true, Some(pass)) = (poll.status == "approved", poll.pass) {
                    core.accept_pass(&pass, None).unwrap();
                    activated = true;
                    break;
                }
                std::thread::sleep(std::time::Duration::from_secs(1));
            }
            assert!(activated, "not approved within 60s");
            assert_eq!(core.status(chrono::Utc::now()).unwrap().state, L::Active);

            let device_id = core.device_id().unwrap().unwrap();
            for _ in 0..2 {
                let renewed = server.renew(core.identity(), &device_id).await.unwrap();
                core.accept_pass(&renewed.pass, Some(renewed.server_time))
                    .unwrap();
            }
            let s = core.status(chrono::Utc::now()).unwrap();
            assert_eq!(s.state, L::Active);
            let p = s.pass.expect("pass");
            println!(
                "live OK: {} {} pass until {}",
                p.licence_number, p.plan, p.pass_expires_at
            );
        });
    }

    /// Offline activation: writes the request code to SHOPX_E2E_CODE_FILE and
    /// waits for the portal's response code in SHOPX_E2E_RESPONSE_FILE.
    #[test]
    #[ignore]
    fn live_offline_activation() {
        let key = std::env::var("SHOPX_E2E_VENDOR_KEY").expect("SHOPX_E2E_VENDOR_KEY");
        let code_file = std::env::var("SHOPX_E2E_CODE_FILE").expect("SHOPX_E2E_CODE_FILE");
        let response_file =
            std::env::var("SHOPX_E2E_RESPONSE_FILE").expect("SHOPX_E2E_RESPONSE_FILE");
        let dir = tempfile::tempdir().unwrap();
        let core = TillCore::open(
            &dir.path().join("t.db"),
            &MemoryStore::default(),
            Some(&key),
        )
        .unwrap();

        std::fs::write(
            &code_file,
            core.identity()
                .offline_request_code("till", device_info_json())
                .unwrap(),
        )
        .unwrap();
        let mut response = String::new();
        for _ in 0..150 {
            if let Ok(r) = std::fs::read_to_string(&response_file)
                && !r.trim().is_empty()
            {
                response = r;
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
        assert!(!response.is_empty(), "no response code within 150s");
        let pass = core.accept_pass(&response, None).unwrap();
        let s = core.status(chrono::Utc::now()).unwrap();
        assert_eq!(s.state, L::Active);
        assert!(s.can_sell);
        println!(
            "offline OK: {} device {}",
            pass.licence_number, pass.device_id
        );
    }

    /// Phase 2 exit test: "a till sells 500 bills with internet off, then
    /// syncs with no loss or duplicate". The first batch is delivered but its
    /// reply is thrown away, as if the network dropped, so the server sees
    /// 100 of the sales twice. Check the server afterwards: exactly 500 sales
    /// for this till, stock and journals balanced.
    #[test]
    #[ignore]
    fn live_500_offline_sales() {
        use crate::pos::{CartLine, Payment};
        let url = std::env::var("SHOPX_E2E_URL").expect("SHOPX_E2E_URL");
        let key = std::env::var("SHOPX_E2E_VENDOR_KEY").expect("SHOPX_E2E_VENDOR_KEY");
        let code_file = std::env::var("SHOPX_E2E_CODE_FILE").expect("SHOPX_E2E_CODE_FILE");
        let dir = tempfile::tempdir().unwrap();
        let core = TillCore::open(
            &dir.path().join("t.db"),
            &MemoryStore::default(),
            Some(&key),
        )
        .unwrap();
        let server = LicenceServer::new(&url).unwrap();

        tauri::async_runtime::block_on(async {
            let started = server
                .start_activation(core.identity(), device_info_json())
                .await
                .unwrap();
            core.remember_activation(&url, &started.request_id).unwrap();
            std::fs::write(&code_file, &started.code).unwrap();
            println!("activation code {}", started.code);
            let mut activated = false;
            for _ in 0..180 {
                let poll = server.poll_activation(&started.request_id).await.unwrap();
                if let (true, Some(pass)) = (poll.status == "approved", poll.pass) {
                    core.accept_pass(&pass, None).unwrap();
                    activated = true;
                    break;
                }
                std::thread::sleep(std::time::Duration::from_secs(1));
            }
            assert!(activated, "not approved within 3 minutes");
            let device_id = core.device_id().unwrap().unwrap();

            // Online once: download the catalog.
            let st = core.sync(&server, &device_id).await.unwrap();
            assert!(st.catalog_items > 0, "the business has no products to sell");
            let items: Vec<(String, bool)> = core
                .pos(|c| {
                    let mut stmt = c.prepare("SELECT variant_id, allows_fraction FROM catalog_items WHERE is_active = 1 ORDER BY name")?;
                    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
                    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
                })
                .unwrap();

            // Offline: 500 bills, no network calls at all.
            let started_at = std::time::Instant::now();
            let mut expected_total = 0i64;
            for i in 0..500usize {
                let (a, a_frac) = &items[i % items.len()];
                let (b, _) = &items[(i + 1) % items.len()];
                let mut lines = vec![CartLine {
                    variant_id: a.clone(),
                    product_unit_id: None,
                    qty_milli: if *a_frac {
                        1250
                    } else {
                        1000 * (1 + (i as i64 % 3))
                    },
                }];
                if b != a {
                    lines.push(CartLine {
                        variant_id: b.clone(),
                        product_unit_id: None,
                        qty_milli: 1000,
                    });
                }
                let quote = core
                    .pos(|c| crate::pos::quote(c, &lines, chrono::Utc::now()))
                    .unwrap();
                let pay = if i % 4 == 0 {
                    vec![Payment {
                        method: "card".into(),
                        amount_minor: quote.total_minor,
                    }]
                } else {
                    vec![Payment {
                        method: "cash".into(),
                        amount_minor: quote.total_minor.div_euclid(10_000) * 10_000 + 10_000,
                    }]
                };
                let r = core
                    .complete_sale(&lines, &pay, chrono::Utc::now())
                    .unwrap();
                expected_total += r.total_minor;
            }
            println!(
                "500 offline sales in {:?}, total {}",
                started_at.elapsed(),
                crate::money::format(expected_total)
            );
            assert_eq!(
                core.pos(|c| crate::pos::sync_status(c, chrono::Utc::now()))
                    .unwrap()
                    .unsent,
                500
            );

            // Back online. The first batch arrives but the reply is lost.
            let first: Vec<serde_json::Value> = core
                .pos(|c| crate::pos::outbox_batch(c, "", 100))
                .unwrap()
                .into_iter()
                .map(|(_, p)| p)
                .collect();
            let lost = server
                .push_sales(core.identity(), &device_id, &first)
                .await
                .unwrap();
            assert!(lost.iter().all(|r| r.status == "accepted"), "{lost:?}");

            // A normal sync sends everything again, those 100 included.
            let st = core.sync(&server, &device_id).await.unwrap();
            assert_eq!(st.unsent, 0, "{:?}", st.last_error);
            println!("live 500 OK: device {device_id} expected_total_minor={expected_total}");
        });
    }
}
