//! Calls to the ShopX server: licence checks (device id, licence data and app
//! version only), catalog downloads, and finished sales from the outbox.
//! Every call after activation is signed with the device key.

use crate::error::{CoreError, Result};
use crate::identity::DeviceIdentity;
use crate::pos::{CatalogPage, SaleResult};
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivationStarted {
    pub request_id: String,
    pub code: String,
    pub expires_at: String,
}

#[derive(Debug, Deserialize)]
pub struct ActivationPoll {
    pub status: String,
    pub pass: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct Renewed {
    pub pass: String,
    pub server_time: chrono::DateTime<chrono::Utc>,
}

#[derive(Deserialize)]
struct ApiError {
    message: String,
}

pub struct LicenceServer {
    base_url: String,
    http: reqwest::Client,
}

impl LicenceServer {
    pub fn new(base_url: &str) -> Result<Self> {
        let base_url = base_url.trim_end_matches('/').to_string();
        if !(base_url.starts_with("https://")
            || base_url.starts_with("http://localhost")
            || base_url.starts_with("http://127.0.0.1"))
        {
            return Err(CoreError::Server(
                "the server address must use https".into(),
            ));
        }
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .user_agent(concat!("shopx-till/", env!("CARGO_PKG_VERSION")))
            .build()?;
        Ok(Self { base_url, http })
    }

    async fn read<T: for<'de> Deserialize<'de>>(res: reqwest::Response) -> Result<T> {
        if res.status().is_success() {
            return Ok(res.json().await?);
        }
        let status = res.status();
        let msg = res
            .json::<ApiError>()
            .await
            .map(|e| e.message)
            .unwrap_or_else(|_| status.to_string());
        Err(CoreError::Server(msg))
    }

    pub async fn start_activation(
        &self,
        identity: &DeviceIdentity,
        info: serde_json::Value,
    ) -> Result<ActivationStarted> {
        let res = self
            .http
            .post(format!("{}/api/till/activations", self.base_url))
            .header("Accept", "application/json")
            .json(&serde_json::json!({ "public_key": identity.public_key_b64(), "kind": "till", "device_info": info }))
            .send()
            .await?;
        Self::read(res).await
    }

    pub async fn poll_activation(&self, request_id: &str) -> Result<ActivationPoll> {
        let res = self
            .http
            .get(format!(
                "{}/api/till/activations/{}",
                self.base_url, request_id
            ))
            .header("Accept", "application/json")
            .send()
            .await?;
        Self::read(res).await
    }

    /// A request signed with the device key (see VerifyDeviceSignature.php).
    async fn signed_post<T: for<'de> Deserialize<'de>>(
        &self,
        identity: &DeviceIdentity,
        device_id: &str,
        path: &str,
        body: &serde_json::Value,
    ) -> Result<T> {
        let body = serde_json::to_vec(body)?;
        let ts = chrono::Utc::now().timestamp();
        let nonce = uuid::Uuid::new_v4().simple().to_string();
        let sig = identity.sign_request("POST", path, ts, &nonce, &body);
        let res = self
            .http
            .post(format!("{}{}", self.base_url, path))
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .header("X-Device-Id", device_id)
            .header("X-Device-Timestamp", ts.to_string())
            .header("X-Device-Nonce", nonce)
            .header("X-Device-Signature", sig)
            .body(body)
            .send()
            .await?;
        Self::read(res).await
    }

    pub async fn renew(&self, identity: &DeviceIdentity, device_id: &str) -> Result<Renewed> {
        self.signed_post(
            identity,
            device_id,
            "/api/till/pass/renew",
            &serde_json::json!({ "app_version": env!("CARGO_PKG_VERSION") }),
        )
        .await
    }

    /// Catalog changes after `since`. Sales never travel this way.
    pub async fn pull_catalog(
        &self,
        identity: &DeviceIdentity,
        device_id: &str,
        since: i64,
        limit: i64,
    ) -> Result<CatalogPage> {
        self.signed_post(
            identity,
            device_id,
            "/api/till/catalog",
            &serde_json::json!({ "since": since, "limit": limit }),
        )
        .await
    }

    /// Finished sales from the outbox; one result per sale.
    pub async fn push_sales(
        &self,
        identity: &DeviceIdentity,
        device_id: &str,
        sales: &[serde_json::Value],
    ) -> Result<Vec<SaleResult>> {
        #[derive(Deserialize)]
        struct Results {
            results: Vec<SaleResult>,
        }
        let r: Results = self
            .signed_post(
                identity,
                device_id,
                "/api/till/sales",
                &serde_json::json!({ "sales": sales }),
            )
            .await?;
        Ok(r.results)
    }
}
