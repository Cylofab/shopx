/**
 * Shape of the signed device pass (payload half). The till verifies the
 * signature in Rust (till/src-tauri/src/licence.rs); screens only read the
 * result the Rust core returns.
 */
export type Plan = "starter" | "business" | "enterprise";

export type LicenceState = "active" | "warning" | "grace" | "limited" | "clock_tampered" | "unactivated";

export interface PassPayload {
  v: 1;
  licence_id: string;
  licence_number: string;
  business_id: string;
  branch_id: string;
  device_id: string;
  key_fingerprint: string;
  plan: Plan;
  addons: string[];
  limits: { branches: number; tills: number; phones: number };
  is_trial: boolean;
  licence_ends_at: string;
  updates_until: string | null;
  grace_days: number;
  warning_days: number;
  suspended: boolean;
  issued_at: string;
  pass_expires_at: string;
}

export interface LicenceStatus {
  state: LicenceState;
  /** State the till must move to at the next register close (never mid-bill). */
  pending_state: LicenceState | null;
  pass: PassPayload | null;
  message: string;
}
