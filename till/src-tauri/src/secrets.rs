//! Secrets kept in the operating system's protected storage (Windows
//! Credential Manager / DPAPI, macOS Keychain, Secret Service on Linux).
//! Copying the disk to another PC does not carry them over.

use crate::error::{CoreError, Result};
use std::collections::HashMap;
use std::sync::Mutex;

pub trait SecretStore: Send + Sync {
    fn get(&self, name: &str) -> Result<Option<Vec<u8>>>;
    fn set(&self, name: &str, value: &[u8]) -> Result<()>;
}

pub struct OsKeyring {
    service: String,
}

impl OsKeyring {
    pub fn new(service: impl Into<String>) -> Self {
        Self {
            service: service.into(),
        }
    }
}

impl SecretStore for OsKeyring {
    fn get(&self, name: &str) -> Result<Option<Vec<u8>>> {
        let entry = keyring::Entry::new(&self.service, name)
            .map_err(|e| CoreError::Secrets(e.to_string()))?;
        match entry.get_secret() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(CoreError::Secrets(e.to_string())),
        }
    }

    fn set(&self, name: &str, value: &[u8]) -> Result<()> {
        keyring::Entry::new(&self.service, name)
            .and_then(|e| e.set_secret(value))
            .map_err(|e| CoreError::Secrets(e.to_string()))
    }
}

/// For tests and, later, training mode.
#[cfg_attr(not(test), allow(dead_code))]
#[derive(Default)]
pub struct MemoryStore(Mutex<HashMap<String, Vec<u8>>>);

impl SecretStore for MemoryStore {
    fn get(&self, name: &str) -> Result<Option<Vec<u8>>> {
        Ok(self.0.lock().unwrap().get(name).cloned())
    }

    fn set(&self, name: &str, value: &[u8]) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .insert(name.to_string(), value.to_vec());
        Ok(())
    }
}
