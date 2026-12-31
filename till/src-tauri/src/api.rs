//! Calls to the licence server. Sends only device id, licence data and app
//! version, never sales or customer details.

use crate::error::{CoreError, Result};
use crate::identity::DeviceIdentity;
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

    pub async fn renew(&self, identity: &DeviceIdentity, device_id: &str) -> Result<Renewed> {
        let path = "/api/till/pass/renew";
        let body =
            serde_json::to_vec(&serde_json::json!({ "app_version": env!("CARGO_PKG_VERSION") }))?;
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
}
