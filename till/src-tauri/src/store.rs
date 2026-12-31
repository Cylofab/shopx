//! Encrypted local database (SQLCipher). Every sale is written here first,
//! then sent to the cloud from the outbox. The database key lives in
//! protected storage, not on disk next to the file.

use crate::error::{CoreError, Result};
use crate::secrets::SecretStore;
use rand_core::{OsRng, RngCore};
use rusqlite::{Connection, OptionalExtension, params};
use std::path::Path;
use zeroize::Zeroize;

const DB_KEY_NAME: &str = "db-key";

pub struct LocalStore {
    conn: Connection,
}

impl LocalStore {
    pub fn open(path: &Path, secrets: &dyn SecretStore) -> Result<Self> {
        let mut key = match secrets.get(DB_KEY_NAME)? {
            Some(k) if k.len() == 32 => k,
            Some(_) => {
                return Err(CoreError::Secrets(
                    "stored database key has the wrong length".into(),
                ));
            }
            None => {
                let mut k = vec![0u8; 32];
                OsRng.fill_bytes(&mut k);
                secrets.set(DB_KEY_NAME, &k)?;
                k
            }
        };
        let mut hex_key = hex::encode(&key);
        key.zeroize();
        let store = Self::open_with_hex_key(path, &hex_key);
        hex_key.zeroize();
        store
    }

    fn open_with_hex_key(path: &Path, hex_key: &str) -> Result<Self> {
        let conn = Connection::open(path)?;
        conn.execute_batch(&format!("PRAGMA key = \"x'{hex_key}'\";"))?;
        // Fails here, not later, when the key is wrong.
        conn.query_row("SELECT count(*) FROM sqlite_master", [], |r| {
            r.get::<_, i64>(0)
        })?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;
             PRAGMA foreign_keys = ON;",
        )?;
        let store = Self { conn };
        store.migrate()?;
        Ok(store)
    }

    fn migrate(&self) -> Result<()> {
        self.conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS kv (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
             );
             -- Phase 2: finished sales, returns and payments waiting to be sent.
             -- id is the unique number that makes a resend harmless (rule 6).
             CREATE TABLE IF NOT EXISTS outbox (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                payload TEXT NOT NULL,
                created_at TEXT NOT NULL,
                sent_at TEXT,
                attempts INTEGER NOT NULL DEFAULT 0,
                last_error TEXT
             );
             CREATE INDEX IF NOT EXISTS outbox_unsent ON outbox(sent_at) WHERE sent_at IS NULL;",
        )?;
        self.conn.execute_batch(crate::pos::SCHEMA)?;
        Ok(())
    }

    pub(crate) fn conn(&self) -> &Connection {
        &self.conn
    }

    pub fn get(&self, key: &str) -> Result<Option<String>> {
        Ok(self
            .conn
            .query_row("SELECT value FROM kv WHERE key = ?1", params![key], |r| {
                r.get(0)
            })
            .optional()?)
    }

    pub fn set(&self, key: &str, value: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO kv(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn delete(&self, key: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM kv WHERE key = ?1", params![key])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::secrets::MemoryStore;

    #[test]
    fn data_is_encrypted_and_needs_the_key() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("till.db");
        let secrets = MemoryStore::default();
        {
            let s = LocalStore::open(&path, &secrets).unwrap();
            s.set("pass", "very-recognisable-plaintext").unwrap();
        }
        // Same key reopens.
        assert_eq!(
            LocalStore::open(&path, &secrets)
                .unwrap()
                .get("pass")
                .unwrap()
                .as_deref(),
            Some("very-recognisable-plaintext")
        );
        // The file on disk does not contain the plaintext.
        let raw = std::fs::read(&path).unwrap();
        assert!(!raw.windows(10).any(|w| w == b"recognisab"));
        // A copy opened with other secrets (another PC) fails.
        assert!(LocalStore::open(&path, &MemoryStore::default()).is_err());
    }
}
