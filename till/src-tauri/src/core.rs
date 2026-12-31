//! The till's protected core: identity, local store and licence state,
//! behind one type the Tauri commands share.

use crate::api::LicenceServer;
use crate::error::{CoreError, Result};
use crate::identity::DeviceIdentity;
use crate::licence::{self, PassPayload, State};
use crate::pos::{self, CartLine, Payment, Receipt, SyncStatus};
use crate::secrets::SecretStore;
use crate::store::LocalStore;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use chrono::{DateTime, Utc};
use rusqlite::Connection;
use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;

mod keys {
    pub const PASS: &str = "licence.pass";
    pub const DEVICE_ID: &str = "licence.device_id";
    pub const SERVER_URL: &str = "licence.server_url";
    pub const ACTIVATION_REQUEST: &str = "licence.activation_request_id";
    pub const LAST_TRUSTED_TIME: &str = "clock.last_trusted";
    pub const APPLIED_STATE: &str = "licence.applied_state";
    /// Set by register open/close (phase 3).
    pub const REGISTER_OPEN_SINCE: &str = "register.open_since";
}

#[derive(Debug, Clone, Serialize)]
pub struct LicenceStatus {
    pub state: State,
    pub pending_state: Option<State>,
    pub can_sell: bool,
    pub pass: Option<PassPayload>,
    pub device_fingerprint: String,
    pub message: String,
}

pub struct TillCore {
    identity: DeviceIdentity,
    store: Mutex<LocalStore>,
    vendor_key: Option<[u8; 32]>,
}

impl TillCore {
    pub fn open(
        db_path: &Path,
        secrets: &dyn SecretStore,
        vendor_key_b64: Option<&str>,
    ) -> Result<Self> {
        let vendor_key = match vendor_key_b64.filter(|k| !k.is_empty()) {
            Some(k) => Some(
                STANDARD
                    .decode(k)
                    .ok()
                    .and_then(|b| <[u8; 32]>::try_from(b).ok())
                    .ok_or_else(|| {
                        CoreError::Other("vendor public key in this build is malformed".into())
                    })?,
            ),
            None => None,
        };
        Ok(Self {
            identity: DeviceIdentity::load_or_create(secrets)?,
            store: Mutex::new(LocalStore::open(db_path, secrets)?),
            vendor_key,
        })
    }

    pub fn identity(&self) -> &DeviceIdentity {
        &self.identity
    }

    fn with_store<T>(&self, f: impl FnOnce(&LocalStore) -> Result<T>) -> Result<T> {
        let guard = self
            .store
            .lock()
            .map_err(|_| CoreError::Other("local store lock poisoned".into()))?;
        f(&guard)
    }

    pub fn kv_get(&self, key: &str) -> Result<Option<String>> {
        self.with_store(|s| s.get(key))
    }

    pub fn server_url(&self) -> Result<Option<String>> {
        self.kv_get(keys::SERVER_URL)
    }

    pub fn device_id(&self) -> Result<Option<String>> {
        self.kv_get(keys::DEVICE_ID)
    }

    pub fn activation_request(&self) -> Result<Option<String>> {
        self.kv_get(keys::ACTIVATION_REQUEST)
    }

    pub fn remember_activation(&self, server_url: &str, request_id: &str) -> Result<()> {
        self.with_store(|s| {
            s.set(keys::SERVER_URL, server_url)?;
            s.set(keys::ACTIVATION_REQUEST, request_id)
        })
    }

    /// Verify and keep a pass (from activation, renewal or a response code).
    pub fn accept_pass(
        &self,
        token: &str,
        server_time: Option<DateTime<Utc>>,
    ) -> Result<PassPayload> {
        let vendor = self.vendor_key.ok_or(CoreError::NoVendorKey)?;
        let pass = licence::verify_pass(token, &vendor, &self.identity.fingerprint())?;
        self.with_store(|s| {
            s.set(keys::PASS, token.trim())?;
            s.set(keys::DEVICE_ID, &pass.device_id)?;
            s.delete(keys::ACTIVATION_REQUEST)?;
            // The server's time (or the signed issue time) moves the trusted clock forward.
            let trusted = server_time.unwrap_or(pass.issued_at);
            let last = s
                .get(keys::LAST_TRUSTED_TIME)?
                .and_then(|t| t.parse::<DateTime<Utc>>().ok());
            if last.is_none_or(|l| trusted > l) {
                s.set(keys::LAST_TRUSTED_TIME, &trusted.to_rfc3339())?;
            }
            Ok(())
        })?;
        Ok(pass)
    }

    /// Run something against the local database.
    pub fn pos<T>(&self, f: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
        self.with_store(|s| f(s.conn()))
    }

    /// Finish a sale, if the licence allows selling. Works with no network.
    pub fn complete_sale(
        &self,
        lines: &[CartLine],
        payments: &[Payment],
        now: DateTime<Utc>,
    ) -> Result<Receipt> {
        let status = self.status(now)?;
        if !status.can_sell {
            return Err(CoreError::CannotSell(status.message));
        }
        self.pos(|c| pos::complete_sale(c, lines, payments, now))
    }

    /// Send every unsent sale, then fetch catalog changes. Sales go first, so
    /// a till that has just been blocked still delivers what it sold.
    pub async fn sync(&self, server: &LicenceServer, device_id: &str) -> Result<SyncStatus> {
        let result = self.sync_inner(server, device_id).await;
        let error = result.as_ref().err().map(|e| e.to_string());
        self.pos(|c| pos::record_sync(c, error.as_deref(), Utc::now()))?;
        result?;
        self.pos(|c| pos::sync_status(c, Utc::now()))
    }

    async fn sync_inner(&self, server: &LicenceServer, device_id: &str) -> Result<()> {
        let mut after = String::new();
        loop {
            let batch = self.pos(|c| pos::outbox_batch(c, &after, 100))?;
            let Some((last, _)) = batch.last() else {
                break;
            };
            after = last.clone();
            let payloads: Vec<serde_json::Value> = batch.into_iter().map(|(_, p)| p).collect();
            let results = server
                .push_sales(&self.identity, device_id, &payloads)
                .await?;
            self.pos(|c| pos::mark_results(c, &results, Utc::now()))?;
        }
        loop {
            let since = self.pos(pos::catalog_version)?;
            let page = server
                .pull_catalog(&self.identity, device_id, since, 1000)
                .await?;
            self.pos(|c| pos::apply_catalog_page(c, &page))?;
            if !page.has_more || page.version <= since {
                break;
            }
        }
        Ok(())
    }

    pub fn status(&self, now: DateTime<Utc>) -> Result<LicenceStatus> {
        let fp = self.identity.fingerprint();
        let unactivated = |message: &str| LicenceStatus {
            state: State::Unactivated,
            pending_state: None,
            can_sell: false,
            pass: None,
            device_fingerprint: fp.clone(),
            message: message.into(),
        };

        let Some(vendor) = self.vendor_key else {
            return Ok(unactivated(
                "This build has no vendor key. Rebuild with SHOPX_VENDOR_PUBLIC_KEY.",
            ));
        };
        let Some(token) = self.kv_get(keys::PASS)? else {
            return Ok(unactivated("This till is not activated yet."));
        };
        let pass = match licence::verify_pass(&token, &vendor, &fp) {
            Ok(p) => p,
            Err(e) => {
                return Ok(unactivated(&format!(
                    "The stored licence is not valid ({e}). Activate again."
                )));
            }
        };

        self.with_store(|s| {
            let last = s.get(keys::LAST_TRUSTED_TIME)?.and_then(|t| t.parse().ok());
            let computed = match licence::check_clock(now, last) {
                Some(trusted) => {
                    s.set(keys::LAST_TRUSTED_TIME, &trusted.to_rfc3339())?;
                    licence::evaluate_pass(&pass, now)
                }
                None => State::ClockTampered,
            };

            let applied: State = s
                .get(keys::APPLIED_STATE)?
                .and_then(|v| serde_json::from_str(&format!("\"{v}\"")).ok())
                .unwrap_or(computed);
            let open_since = s.get(keys::REGISTER_OPEN_SINCE)?.and_then(|t| t.parse().ok());
            let (state, pending) = licence::apply_at_boundary(applied, computed, open_since, now);
            s.set(keys::APPLIED_STATE, serde_json::to_value(state)?.as_str().unwrap_or("active"))?;

            let message = match (state, pending) {
                (_, Some(_)) => "Licence needs attention. Selling continues until this register is closed.".to_string(),
                (State::Active, _) => "Licence active.".to_string(),
                (State::Warning, _) => format!(
                    "Licence ends {} or this till must connect before {}.",
                    pass.licence_ends_at.format("%Y-%m-%d"),
                    pass.pass_expires_at.format("%Y-%m-%d")
                ),
                (State::Grace, _) => "Grace period: connect to the internet or renew to keep selling.".to_string(),
                (State::Limited, _) => "No new sales. Your data stays available. Renew the licence to sell again.".to_string(),
                (State::ClockTampered, _) => "The PC clock is behind the last trusted time. Fix the clock and connect to the internet.".to_string(),
                (State::Unactivated, _) => "This till is not activated yet.".to_string(),
            };

            Ok(LicenceStatus {
                state,
                pending_state: pending,
                can_sell: !state.blocks_new_sales(),
                pass: Some(pass.clone()),
                device_fingerprint: fp.clone(),
                message,
            })
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::secrets::MemoryStore;
    use serde_json::Value;

    const PASS_VECTOR: &str = include_str!("../../../packages/shared/fixtures/pass-vector.json");

    fn core_with_fixture_device(dir: &Path) -> (TillCore, Value) {
        let v: Value = serde_json::from_str(PASS_VECTOR).unwrap();
        let secrets = MemoryStore::default();
        // Put the fixture's device seed where load_or_create will find it.
        secrets
            .set(
                "device-key",
                &hex::decode(v["device_seed_hex"].as_str().unwrap()).unwrap(),
            )
            .unwrap();
        let core =
            TillCore::open(&dir.join("t.db"), &secrets, v["vendor_public_key"].as_str()).unwrap();
        (core, v)
    }

    #[test]
    fn unactivated_till_cannot_sell() {
        let dir = tempfile::tempdir().unwrap();
        let (core, _) = core_with_fixture_device(dir.path());
        let s = core.status(Utc::now()).unwrap();
        assert_eq!(s.state, State::Unactivated);
        assert!(!s.can_sell);
    }

    #[test]
    fn accepted_pass_drives_state_and_catches_clock_rollback() {
        let dir = tempfile::tempdir().unwrap();
        let (core, v) = core_with_fixture_device(dir.path());
        let pass = core.accept_pass(v["pass"].as_str().unwrap(), None).unwrap();

        let day1 = pass.issued_at + chrono::Duration::days(1);
        assert_eq!(core.status(day1).unwrap().state, State::Active);

        let late = pass.pass_expires_at + chrono::Duration::days(3);
        assert_eq!(core.status(late).unwrap().state, State::Grace);

        // Turning the clock back after that is caught, and with no open register applies at once.
        let s = core.status(day1).unwrap();
        assert_eq!(s.state, State::ClockTampered);
        assert!(!s.can_sell);
    }

    #[test]
    fn open_register_keeps_selling_until_close() {
        let dir = tempfile::tempdir().unwrap();
        let (core, v) = core_with_fixture_device(dir.path());
        let pass = core.accept_pass(v["pass"].as_str().unwrap(), None).unwrap();

        let in_grace = pass.pass_expires_at + chrono::Duration::days(13);
        assert_eq!(core.status(in_grace).unwrap().state, State::Grace);

        let after_grace =
            pass.pass_expires_at + chrono::Duration::days(14) + chrono::Duration::hours(1);
        core.with_store(|s| {
            s.set(
                keys::REGISTER_OPEN_SINCE,
                &(after_grace - chrono::Duration::hours(2)).to_rfc3339(),
            )
        })
        .unwrap();
        let s = core.status(after_grace).unwrap();
        assert_eq!(
            (s.state, s.pending_state),
            (State::Grace, Some(State::Limited))
        );
        assert!(s.can_sell);

        core.with_store(|s| s.delete(keys::REGISTER_OPEN_SINCE))
            .unwrap();
        assert_eq!(core.status(after_grace).unwrap().state, State::Limited);
    }

    #[test]
    fn pass_for_another_device_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let v: Value = serde_json::from_str(PASS_VECTOR).unwrap();
        let core = TillCore::open(
            &dir.path().join("t.db"),
            &MemoryStore::default(),
            v["vendor_public_key"].as_str(),
        )
        .unwrap();
        assert!(matches!(
            core.accept_pass(v["pass"].as_str().unwrap(), None),
            Err(CoreError::PassForOtherDevice)
        ));
    }
}
