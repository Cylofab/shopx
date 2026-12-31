import { useCallback, useEffect, useState } from "react";
import type { LicenceState } from "@shopx/shared";
import { core, pos, type ActivationStarted, type DeviceInfo, type ShopInfo, type SyncStatus, type TillLicenceStatus } from "./tauri";
import { SaleScreen } from "./SaleScreen";
import "./app.css";

const DEFAULT_SERVER = import.meta.env.VITE_SHOPX_SERVER_URL ?? "http://localhost:8000";
const RENEW_EVERY_MS = 6 * 60 * 60 * 1000;
const SYNC_EVERY_MS = 30 * 1000;

const stateLabel: Record<LicenceState, string> = {
  active: "Active",
  warning: "Warning",
  grace: "Grace period",
  limited: "Limited",
  clock_tampered: "Check clock",
  unactivated: "Not activated",
};

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export default function App() {
  const online = useOnline();
  const [status, setStatus] = useState<TillLicenceStatus | null>(null);
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [shop, setShop] = useState<ShopInfo | null>(null);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [tab, setTab] = useState<"sell" | "licence">("sell");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await core.licenceStatus());
      setDevice(await core.deviceInfo());
      setShop(await pos.shopInfo());
      setSync(await pos.syncStatus());
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activated = status !== null && status.state !== "unactivated";

  // Quiet renewal while online; failures are fine, the pass keeps working offline.
  useEffect(() => {
    if (!online || !activated) return;
    const renew = () => core.renewPass().then(setStatus).catch(() => undefined);
    void renew();
    const t = setInterval(renew, RENEW_EVERY_MS);
    return () => clearInterval(t);
  }, [online, activated]);

  // Send finished sales and fetch product changes. Offline, sales simply wait.
  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      setSync(await pos.syncNow());
      setShop(await pos.shopInfo());
    } catch {
      setSync(await pos.syncStatus().catch(() => null));
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!online || !activated) return;
    void syncNow();
    const t = setInterval(syncNow, SYNC_EVERY_MS);
    return () => clearInterval(t);
  }, [online, activated, syncNow]);

  const afterSale = useCallback(() => {
    void pos.syncStatus().then(setSync);
    if (navigator.onLine) void syncNow();
  }, [syncNow]);

  return (
    <div className="shell">
      <header className="topbar">
        <strong>ShopX Till</strong>
        {shop && <span className="muted">{shop.business_name} · {shop.device_name}</span>}
        {status && <span className={`pill state-${status.state}`}>{stateLabel[status.state]}</span>}
        <span className={`pill ${online ? "online" : "offline"}`}>{online ? "Online" : "Offline"}</span>
        {activated && sync && (
          <span className={`pill ${sync.unsent === 0 ? "online" : sync.failing > 0 ? "state-limited" : "state-warning"}`} title={sync.last_error ?? undefined}>
            {sync.unsent === 0 ? "All sales sent" : `${sync.unsent} sale${sync.unsent === 1 ? "" : "s"} to send`}
          </span>
        )}
        <span className="spacer" />
        {activated && (
          <>
            <span className="muted">Today: {sync?.today_count ?? 0} bills</span>
            <button className="secondary small" disabled={!online || syncing} onClick={syncNow}>
              {syncing ? "Syncing…" : "Sync now"}
            </button>
            <button className="secondary small" onClick={() => setTab(tab === "sell" ? "licence" : "sell")}>
              {tab === "sell" ? "Licence" : "Back to selling"}
            </button>
          </>
        )}
        {device && <span className="muted">v{device.app_version}</span>}
      </header>

      <main className={activated && tab === "sell" && shop ? "content wide" : "content"}>
        {error && <p className="error">{error}</p>}
        {status === null ? (
          <p className="muted">Starting…</p>
        ) : status.state === "unactivated" ? (
          <Activation
            defaultServer={device?.server_url ?? DEFAULT_SERVER}
            online={online}
            onActivated={(s) => {
              setStatus(s);
              void syncNow();
            }}
            message={status.message}
          />
        ) : tab === "licence" ? (
          <LicenceCard status={status} online={online} onRenew={setStatus} />
        ) : shop === null ? (
          <section className="card">
            <h1>Download the shop's products</h1>
            <p className="muted">This till is activated. It needs the product list once before it can sell; after that it sells with or without internet.</p>
            <button disabled={!online || syncing} onClick={syncNow}>
              {syncing ? "Downloading…" : "Download products"}
            </button>
            {sync?.last_error && <p className="error">{sync.last_error}</p>}
          </section>
        ) : (
          <SaleScreen shop={shop} canSell={status.can_sell} onSold={afterSale} />
        )}
        {status && activated && !status.can_sell && tab === "sell" && <p className="error">{status.message}</p>}
      </main>

      {device && <footer className="muted footer">Device {device.fingerprint.slice(0, 16)}{sync?.last_sync_at && ` · last sync ${new Date(sync.last_sync_at).toLocaleTimeString()}`}{sync && ` · ${sync.catalog_items} products`}</footer>}
    </div>
  );
}

function Activation({
  defaultServer,
  online,
  onActivated,
  message,
}: {
  defaultServer: string;
  online: boolean;
  onActivated: (s: TillLicenceStatus) => void;
  message: string;
}) {
  const [server, setServer] = useState(defaultServer);
  const [started, setStarted] = useState<ActivationStarted | null>(null);
  const [offline, setOffline] = useState(!online);
  const [requestCode, setRequestCode] = useState("");
  const [responseCode, setResponseCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!started) return;
    const t = setInterval(async () => {
      try {
        const s = await core.pollActivation();
        if (s.state !== "unactivated") onActivated(s);
      } catch (e) {
        setError(String(e));
        setStarted(null);
      }
    }, 3000);
    return () => clearInterval(t);
  }, [started, onActivated]);

  useEffect(() => {
    if (offline && !requestCode) core.offlineRequestCode().then(setRequestCode, (e) => setError(String(e)));
  }, [offline, requestCode]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      setStarted(await core.startActivation(server));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const submitResponse = async () => {
    setError(null);
    try {
      onActivated(await core.enterResponseCode(responseCode));
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <section className="card">
      <h1>Activate this till</h1>
      <p className="muted">{message}</p>

      {!offline ? (
        started ? (
          <>
            <p>In the web admin, open <b>Tills and devices</b> and enter this code:</p>
            <div className="code">{started.code}</div>
            <p className="muted">Waiting for approval… The code expires at {new Date(started.expires_at).toLocaleTimeString()}.</p>
          </>
        ) : (
          <>
            <label>
              Server address
              <input value={server} onChange={(e) => setServer(e.target.value)} />
            </label>
            <button disabled={busy || !online} onClick={start}>
              Get activation code
            </button>
          </>
        )
      ) : (
        <>
          <p>No internet? Open the portal on any phone, choose <b>Till has no internet</b>, and paste this request code:</p>
          <textarea readOnly rows={4} value={requestCode} onFocus={(e) => e.currentTarget.select()} />
          <label>
            Response code from the portal
            <textarea rows={4} value={responseCode} onChange={(e) => setResponseCode(e.target.value)} />
          </label>
          <button disabled={!responseCode.trim()} onClick={submitResponse}>
            Activate
          </button>
        </>
      )}

      <button className="link" onClick={() => setOffline(!offline)}>
        {offline ? "This till has internet" : "This till has no internet"}
      </button>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

function LicenceCard({
  status,
  online,
  onRenew,
}: {
  status: TillLicenceStatus;
  online: boolean;
  onRenew: (s: TillLicenceStatus) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const p = status.pass;
  const renew = async () => {
    setError(null);
    try {
      onRenew(await core.renewPass());
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <section className={`card banner-${status.state}`}>
      <h1>{status.can_sell ? "Ready to sell" : "Selling is paused"}</h1>
      <p>{status.message}</p>
      {p && (
        <dl className="facts">
          <dt>Licence</dt>
          <dd>{p.licence_number}</dd>
          <dt>Plan</dt>
          <dd>
            {p.plan}
            {p.is_trial ? " (trial)" : ""}
          </dd>
          <dt>Licence ends</dt>
          <dd>{new Date(p.licence_ends_at).toLocaleDateString()}</dd>
          <dt>Offline pass valid until</dt>
          <dd>{new Date(p.pass_expires_at).toLocaleDateString()}</dd>
        </dl>
      )}
      <button disabled={!online} onClick={renew}>
        Check licence now
      </button>
      {error && <p className="error">{error}</p>}
    </section>
  );
}
