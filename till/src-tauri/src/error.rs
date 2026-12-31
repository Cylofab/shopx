use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error("secure storage: {0}")]
    Secrets(String),
    #[error("local database: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("the pass is not valid: {0}")]
    InvalidPass(&'static str),
    #[error("this pass belongs to another device")]
    PassForOtherDevice,
    #[error("this build has no vendor public key (set SHOPX_VENDOR_PUBLIC_KEY when building)")]
    NoVendorKey,
    #[error("server: {0}")]
    Server(String),
    #[error("not activated yet")]
    NotActivated,
    #[error("{0}")]
    Sale(String),
    #[error("selling is paused: {0}")]
    CannotSell(String),
    #[error("{0}")]
    Other(String),
}

impl From<reqwest::Error> for CoreError {
    fn from(e: reqwest::Error) -> Self {
        CoreError::Server(e.to_string())
    }
}

impl From<serde_json::Error> for CoreError {
    fn from(e: serde_json::Error) -> Self {
        CoreError::Other(e.to_string())
    }
}

// Tauri commands return errors to the screens as plain messages.
impl Serialize for CoreError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, CoreError>;
