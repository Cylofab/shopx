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

/** Mirrors pos::ShopInfo. */
export interface ShopInfo {
  business_name: string;
  vat_number: string | null;
  currency: string;
  branch_code: string;
  branch_name: string;
  branch_address: string | null;
  device_name: string;
  device_number: number;
}

/** Something that can go on a bill (pos::Sellable). */
export interface Sellable {
  variant_id: string;
  product_unit_id: string | null;
  name: string;
  sku: string;
  unit_symbol: string;
  allows_fraction: boolean;
  unit_price_minor: number;
}

export interface CartLine {
  variant_id: string;
  product_unit_id: string | null;
  qty_milli: number;
}

export type PaymentMethod = "cash" | "card" | "qr";

export interface Payment {
  method: PaymentMethod;
  amount_minor: number;
}

export interface QuoteLine {
  line_no: number;
  variant_id: string;
  product_unit_id: string | null;
  name: string;
  unit_symbol: string;
  qty_milli: number;
  unit_price_minor: number;
  amount_minor: number;
  tax_code: string | null;
  tax_rate_bp: number;
  tax_minor: number;
}

export interface Quote {
  lines: QuoteLine[];
  total_minor: number;
  tax_minor: number;
}

export interface Receipt extends Quote {
  id: string;
  number: string;
  sold_at: string;
  shop: ShopInfo;
  tax_invoice: boolean;
  payments: Payment[];
  paid_minor: number;
  change_minor: number;
}

export interface SyncStatus {
  unsent: number;
  failing: number;
  last_error: string | null;
  last_sync_at: string | null;
  catalog_version: number;
  catalog_items: number;
  today_count: number;
  today_total_minor: number;
}

export const pos = {
  shopInfo: () => invoke<ShopInfo | null>("shop_info"),
  lookup: (code: string) => invoke<Sellable | null>("catalog_lookup", { code }),
  search: (text: string) => invoke<Sellable[]>("catalog_search", { text }),
  quote: (lines: CartLine[]) => invoke<Quote>("quote_cart", { lines }),
  completeSale: (lines: CartLine[], payments: Payment[]) =>
    invoke<Receipt>("complete_sale", { lines, payments }),
  lastReceipt: () => invoke<Receipt | null>("last_receipt"),
  syncStatus: () => invoke<SyncStatus>("sync_status"),
  syncNow: () => invoke<SyncStatus>("sync_now"),
};
