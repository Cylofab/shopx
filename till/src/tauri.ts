import { invoke } from "@tauri-apps/api/core";
import type { LicenceState, PassPayload } from "@shopx/shared";

/** Mirrors core::LicenceStatus in src-tauri/src/core.rs. */
export interface TillLicenceStatus {
  state: LicenceState;
  pending_state: LicenceState | null;
  can_sell: boolean;
  pass: PassPayload | null;
  device_fingerprint: string;
  message: string;
}

export interface DeviceInfo {
  fingerprint: string;
  public_key: string;
  app_version: string;
  server_url: string | null;
}

export interface ActivationStarted {
  request_id: string;
  code: string;
  expires_at: string;
}

export const core = {
  deviceInfo: () => invoke<DeviceInfo>("device_info"),
  licenceStatus: () => invoke<TillLicenceStatus>("licence_status"),
  startActivation: (serverUrl: string) => invoke<ActivationStarted>("start_activation", { serverUrl }),
  pollActivation: () => invoke<TillLicenceStatus>("poll_activation"),
  offlineRequestCode: () => invoke<string>("offline_request_code"),
  enterResponseCode: (code: string) => invoke<TillLicenceStatus>("enter_response_code", { code }),
  renewPass: () => invoke<TillLicenceStatus>("renew_pass"),
};
