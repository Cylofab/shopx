//! The till's own secret key. Generated on first start, kept in protected
//! storage, never sent anywhere. The server knows only the public half.

use crate::error::{CoreError, Result};
use crate::secrets::SecretStore;
use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use ed25519_dalek::{Signer, SigningKey};
use rand_core::OsRng;
use sha2::{Digest, Sha256};
use zeroize::Zeroize;

const KEY_NAME: &str = "device-key";
pub const OFFLINE_DOMAIN: &str = "shopx-offline-activation:v1:";

pub struct DeviceIdentity {
    key: SigningKey,
}

impl DeviceIdentity {
    pub fn load_or_create(store: &dyn SecretStore) -> Result<Self> {
        if let Some(mut bytes) = store.get(KEY_NAME)? {
            let seed: [u8; 32] = bytes
                .as_slice()
                .try_into()
                .map_err(|_| CoreError::Secrets("stored device key has the wrong length".into()))?;
            bytes.zeroize();
            return Ok(Self::from_seed(seed));
        }
        let key = SigningKey::generate(&mut OsRng);
        store.set(KEY_NAME, key.as_bytes())?;
        Ok(Self { key })
    }

    pub fn from_seed(seed: [u8; 32]) -> Self {
        Self {
            key: SigningKey::from_bytes(&seed),
        }
    }

    pub fn public_key_b64(&self) -> String {
        STANDARD.encode(self.key.verifying_key().as_bytes())
    }

    /// sha256 of the raw public key, hex. Matches the server's key_fingerprint.
    pub fn fingerprint(&self) -> String {
        hex::encode(Sha256::digest(self.key.verifying_key().as_bytes()))
    }

    /// Signature for a request to the licence server (see VerifyDeviceSignature.php).
    pub fn sign_request(
        &self,
        method: &str,
        path: &str,
        timestamp: i64,
        nonce: &str,
        body: &[u8],
    ) -> String {
        let message = format!(
            "shopx-device:v1\n{}\n{}\n{}\n{}\n{}",
            method,
            path,
            timestamp,
            nonce,
            hex::encode(Sha256::digest(body))
        );
        URL_SAFE_NO_PAD.encode(self.key.sign(message.as_bytes()).to_bytes())
    }

    /// Request code for activation without internet: the owner pastes it into the portal.
    pub fn offline_request_code(
        &self,
        kind: &str,
        device_info: serde_json::Value,
    ) -> Result<String> {
        let body = serde_json::json!({
            "public_key": self.public_key_b64(),
            "kind": kind,
            "device_info": device_info,
        });
        let body = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&body)?);
        let sig = self.key.sign(format!("{OFFLINE_DOMAIN}{body}").as_bytes());
        Ok(format!("{body}.{}", URL_SAFE_NO_PAD.encode(sig.to_bytes())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::secrets::MemoryStore;

    #[test]
    fn key_is_created_once_and_reloaded() {
        let store = MemoryStore::default();
        let a = DeviceIdentity::load_or_create(&store).unwrap();
        let b = DeviceIdentity::load_or_create(&store).unwrap();
        assert_eq!(a.fingerprint(), b.fingerprint());

        let other = DeviceIdentity::load_or_create(&MemoryStore::default()).unwrap();
        assert_ne!(a.fingerprint(), other.fingerprint());
    }
}
