//! Licence checks in the compiled core, not in screen code.
//!
//! The pass is verified with the vendor public key compiled into this build.
//! The state rule mirrors web/app/Licensing/LicenceStateRule.php; both run
//! against packages/shared/fixtures/licence-state-vectors.json.

use crate::error::{CoreError, Result};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::{DateTime, Duration, Utc};
use ed25519_dalek::{Signature, VerifyingKey};
use serde::{Deserialize, Serialize};

pub const PASS_DOMAIN: &str = "shopx-pass:v1:";
pub const PASS_WARNING_DAYS: i64 = 7;
/// A shift may stay open this long after the licence turns Limited.
pub const MAX_SHIFT_HOURS: i64 = 24;
/// Clock may run this far behind the last trusted time before we call it turned back.
pub const CLOCK_TOLERANCE_MINUTES: i64 = 5;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Limits {
    pub branches: u32,
    pub tills: u32,
    pub phones: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PassPayload {
    pub v: u8,
    pub licence_id: String,
    pub licence_number: String,
    pub business_id: String,
    pub branch_id: String,
    pub device_id: String,
    pub key_fingerprint: String,
    pub plan: String,
    pub addons: Vec<String>,
    pub limits: Limits,
    pub is_trial: bool,
    pub licence_ends_at: DateTime<Utc>,
    pub updates_until: Option<DateTime<Utc>>,
    pub grace_days: i64,
    pub warning_days: i64,
    pub suspended: bool,
    pub issued_at: DateTime<Utc>,
    pub pass_expires_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum State {
    Active,
    Warning,
    Grace,
    Limited,
    ClockTampered,
    Unactivated,
}

impl State {
    /// Limited, turned-back clock and not-activated all stop new sales.
    pub fn blocks_new_sales(self) -> bool {
        matches!(
            self,
            State::Limited | State::ClockTampered | State::Unactivated
        )
    }
}

/// Verify signature, format and device binding of a pass token.
pub fn verify_pass(
    token: &str,
    vendor_public_key: &[u8; 32],
    expected_fingerprint: &str,
) -> Result<PassPayload> {
    let (body, sig) = token
        .trim()
        .split_once('.')
        .ok_or(CoreError::InvalidPass("format"))?;
    let sig = URL_SAFE_NO_PAD
        .decode(sig)
        .map_err(|_| CoreError::InvalidPass("signature encoding"))?;
    let sig =
        Signature::from_slice(&sig).map_err(|_| CoreError::InvalidPass("signature length"))?;
    let key = VerifyingKey::from_bytes(vendor_public_key)
        .map_err(|_| CoreError::InvalidPass("vendor key"))?;
    key.verify_strict(format!("{PASS_DOMAIN}{body}").as_bytes(), &sig)
        .map_err(|_| CoreError::InvalidPass("signature"))?;

    let json = URL_SAFE_NO_PAD
        .decode(body)
        .map_err(|_| CoreError::InvalidPass("payload encoding"))?;
    let payload: PassPayload =
        serde_json::from_slice(&json).map_err(|_| CoreError::InvalidPass("payload"))?;
    if payload.v != 1 {
        return Err(CoreError::InvalidPass("version"));
    }
    if payload.key_fingerprint != expected_fingerprint {
        return Err(CoreError::PassForOtherDevice);
    }
    Ok(payload)
}

#[allow(clippy::too_many_arguments)]
pub fn evaluate(
    now: DateTime<Utc>,
    licence_ends_at: DateTime<Utc>,
    pass_expires_at: Option<DateTime<Utc>>,
    is_trial: bool,
    suspended: bool,
    grace_days: i64,
    warning_days: i64,
    pass_warning_days: i64,
) -> State {
    if suspended {
        return State::Limited;
    }
    let end = pass_expires_at.map_or(licence_ends_at, |p| p.min(licence_ends_at));

    if now < end {
        let licence_soon = now >= licence_ends_at - Duration::days(warning_days);
        let pass_soon =
            pass_expires_at.is_some_and(|p| now >= p - Duration::days(pass_warning_days));
        return if licence_soon || pass_soon {
            State::Warning
        } else {
            State::Active
        };
    }
    // An unpaid trial goes straight to Limited when it ends.
    if is_trial && now >= licence_ends_at {
        return State::Limited;
    }
    if now < end + Duration::days(grace_days) {
        State::Grace
    } else {
        State::Limited
    }
}

pub fn evaluate_pass(pass: &PassPayload, now: DateTime<Utc>) -> State {
    evaluate(
        now,
        pass.licence_ends_at,
        Some(pass.pass_expires_at),
        pass.is_trial,
        pass.suspended,
        pass.grace_days,
        pass.warning_days,
        PASS_WARNING_DAYS,
    )
}

/// Compare the PC clock with the latest time we have reason to trust.
/// Returns the new trusted time, or None when the clock was turned back.
pub fn check_clock(
    now: DateTime<Utc>,
    last_trusted: Option<DateTime<Utc>>,
) -> Option<DateTime<Utc>> {
    match last_trusted {
        Some(t) if now < t - Duration::minutes(CLOCK_TOLERANCE_MINUTES) => None,
        Some(t) => Some(t.max(now)),
        None => Some(now),
    }
}

/// Rule 9: a licence problem never interrupts an open bill or shift.
/// A move to a sales-blocking state waits for the register to close, but
/// no longer than MAX_SHIFT_HOURS after the shift opened. Returns
/// (state to apply now, state pending at the next close).
pub fn apply_at_boundary(
    applied: State,
    computed: State,
    register_open_since: Option<DateTime<Utc>>,
    now: DateTime<Utc>,
) -> (State, Option<State>) {
    if !computed.blocks_new_sales() || applied.blocks_new_sales() {
        return (computed, None);
    }
    match register_open_since {
        Some(opened) if now - opened < Duration::hours(MAX_SHIFT_HOURS) => {
            (applied, Some(computed))
        }
        _ => (computed, None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::identity::DeviceIdentity;
    use serde_json::Value;

    const STATE_VECTORS: &str =
        include_str!("../../../packages/shared/fixtures/licence-state-vectors.json");
    const PASS_VECTOR: &str = include_str!("../../../packages/shared/fixtures/pass-vector.json");

    fn ts(v: &Value) -> Option<DateTime<Utc>> {
        v.as_str().map(|s| s.parse().unwrap())
    }

    #[test]
    fn state_rule_matches_shared_vectors() {
        let file: Value = serde_json::from_str(STATE_VECTORS).unwrap();
        let d = &file["defaults"];
        for c in file["cases"].as_array().unwrap() {
            let get = |k: &str| if c.get(k).is_some() { &c[k] } else { &d[k] };
            let got = evaluate(
                ts(&c["now"]).unwrap(),
                ts(&c["licence_ends_at"]).unwrap(),
                ts(&c["pass_expires_at"]),
                get("is_trial").as_bool().unwrap(),
                get("suspended").as_bool().unwrap(),
                get("grace_days").as_i64().unwrap(),
                get("warning_days").as_i64().unwrap(),
                get("pass_warning_days").as_i64().unwrap(),
            );
            let want: State = serde_json::from_value(c["want"].clone()).unwrap();
            assert_eq!(got, want, "{}", c["name"]);
        }
    }

    fn vector() -> (Value, [u8; 32], DeviceIdentity) {
        let v: Value = serde_json::from_str(PASS_VECTOR).unwrap();
        let pk: [u8; 32] = base64::engine::general_purpose::STANDARD
            .decode(v["vendor_public_key"].as_str().unwrap())
            .unwrap()
            .try_into()
            .unwrap();
        let seed: [u8; 32] = hex::decode(v["device_seed_hex"].as_str().unwrap())
            .unwrap()
            .try_into()
            .unwrap();
        (v, pk, DeviceIdentity::from_seed(seed))
    }

    #[test]
    fn verifies_a_pass_signed_by_the_php_server() {
        let (v, pk, device) = vector();
        assert_eq!(
            device.public_key_b64(),
            v["device_public_key"].as_str().unwrap()
        );

        let pass = verify_pass(v["pass"].as_str().unwrap(), &pk, &device.fingerprint()).unwrap();
        assert_eq!(pass.plan, "business");
        assert_eq!(pass.limits.tills, 5);
        assert_eq!(pass.addons, vec!["scales".to_string()]);
        assert_eq!(pass.pass_expires_at - pass.issued_at, Duration::days(30));
        assert_eq!(evaluate_pass(&pass, pass.issued_at), State::Active);
    }

    #[test]
    fn rejects_edited_or_foreign_passes() {
        let (v, pk, device) = vector();
        let token = v["pass"].as_str().unwrap();
        let (body, sig) = token.split_once('.').unwrap();

        let mut json: Value =
            serde_json::from_slice(&URL_SAFE_NO_PAD.decode(body).unwrap()).unwrap();
        json["limits"]["tills"] = 99.into();
        let edited = format!(
            "{}.{}",
            URL_SAFE_NO_PAD.encode(serde_json::to_vec(&json).unwrap()),
            sig
        );
        assert!(matches!(
            verify_pass(&edited, &pk, &device.fingerprint()),
            Err(CoreError::InvalidPass("signature"))
        ));

        let other = DeviceIdentity::from_seed([9; 32]);
        assert!(matches!(
            verify_pass(token, &pk, &other.fingerprint()),
            Err(CoreError::PassForOtherDevice)
        ));

        let mut wrong_vendor = pk;
        wrong_vendor[0] ^= 1;
        assert!(verify_pass(token, &wrong_vendor, &device.fingerprint()).is_err());
    }

    #[test]
    fn request_signature_matches_the_php_server() {
        let (v, _, device) = vector();
        let r = &v["request"];
        let sig = device.sign_request(
            r["method"].as_str().unwrap(),
            r["path"].as_str().unwrap(),
            r["timestamp"].as_i64().unwrap(),
            r["nonce"].as_str().unwrap(),
            r["body"].as_str().unwrap().as_bytes(),
        );
        assert_eq!(sig, r["signature"].as_str().unwrap());
    }

    #[test]
    fn clock_turned_back_is_caught() {
        let t: DateTime<Utc> = "2027-01-10T12:00:00Z".parse().unwrap();
        assert_eq!(check_clock(t, None), Some(t));
        assert_eq!(
            check_clock(t + Duration::hours(1), Some(t)),
            Some(t + Duration::hours(1))
        );
        assert_eq!(check_clock(t - Duration::minutes(2), Some(t)), Some(t));
        assert_eq!(check_clock(t - Duration::days(3), Some(t)), None);
    }

    #[test]
    fn limited_waits_for_register_close_up_to_24_hours() {
        let now: DateTime<Utc> = "2027-01-10T12:00:00Z".parse().unwrap();
        let opened = Some(now - Duration::hours(3));
        assert_eq!(
            apply_at_boundary(State::Grace, State::Limited, opened, now),
            (State::Grace, Some(State::Limited))
        );
        assert_eq!(
            apply_at_boundary(State::Grace, State::Limited, None, now),
            (State::Limited, None)
        );
        let stale = Some(now - Duration::hours(25));
        assert_eq!(
            apply_at_boundary(State::Grace, State::Limited, stale, now),
            (State::Limited, None)
        );
        // Moving to a better state applies at once.
        assert_eq!(
            apply_at_boundary(State::Limited, State::Active, opened, now),
            (State::Active, None)
        );
        assert_eq!(
            apply_at_boundary(State::Active, State::Grace, opened, now),
            (State::Grace, None)
        );
    }
}
