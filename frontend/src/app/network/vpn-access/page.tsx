"use client";

import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { NetworkModulePage } from "@/components/network/network-module-page";
import { canManageVpnAccess, useVpnAccessData } from "@/components/network/use-vpn-access-data";
import { VpnDeviceList, VpnSessionList, statusLabel } from "@/components/network/vpn-access-lists";
import { Badge } from "@/components/ui/badge";
import { RefreshIcon, ShieldIcon } from "@/components/ui/icons";
import { updateNetworkVpnAccessDeviceStatus } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { CurrentUser, NetworkVpnAccessDevice, NetworkVpnDeviceStatus } from "@/types/api";

const DEVICE_STATUS_OPTIONS = [
  { value: "", label: "Tutti" },
  { value: "active", label: "Attivi" },
  { value: "blocked", label: "Bloccati" },
  { value: "revoked", label: "Revocati" },
] as const;

const BLOCKED_SESSIONS_TONE = { metric: "danger", badge: "warning" } as const;
const CLEAR_SESSIONS_TONE = { metric: "default", badge: "neutral" } as const;

function VpnAccessContent({ token, currentUser }: { token: string; currentUser: CurrentUser }) {
  const vpn = useVpnAccessData(token, currentUser);

  async function handleStatusChange(device: NetworkVpnAccessDevice, status: NetworkVpnDeviceStatus) {
    vpn.setBusyDeviceId(device.id);
    vpn.setActionMessage(null);
    try {
      await updateNetworkVpnAccessDeviceStatus(token, device.id, status);
      vpn.setActionMessage(`Dispositivo #${device.id} aggiornato a ${statusLabel(status).toLowerCase()}.`);
      await vpn.loadData();
    } catch (error) {
      vpn.setLoadError(errorMessageOr(error, "Errore aggiornamento dispositivo VPN"));
    } finally {
      vpn.setBusyDeviceId(null);
    }
  }

  const activeDevices = vpn.devices.filter((device) => device.status === "active").length;
  const blockedDevices = vpn.devices.filter((device) => device.status === "blocked").length;
  const revokedDevices = vpn.devices.filter((device) => device.status === "revoked").length;
  const blockedSessions = vpn.sessions.filter((session) => session.event_type === "login_blocked").length;
  const sessionsTone = blockedSessions > 0 ? BLOCKED_SESSIONS_TONE : CLEAR_SESSIONS_TONE;

  if (!canManageVpnAccess(currentUser)) {
    return (
      <article className="panel-card">
        <Badge variant="danger">Admin richiesto</Badge>
        <h3 className="mt-3 text-lg font-semibold text-gray-950">Accesso VPN riservato agli amministratori</h3>
        <p className="mt-2 text-sm text-gray-600">
          La gestione dei dispositivi VPN puo bloccare o revocare accessi applicativi GAIA.
        </p>
      </article>
    );
  }

  return (
    <>
      <section className="grid gap-4 lg:grid-cols-4">
        <MetricCard label="Dispositivi caricati" value={vpn.devicesTotal} sub="nel filtro corrente" />
        <MetricCard label="Attivi" value={activeDevices} sub="conteggiati nel limite" variant="success" />
        <MetricCard label="Bloccati / revocati" value={blockedDevices + revokedDevices} sub="richiedono verifica CED" variant="warning" />
        <MetricCard label="Login bloccati" value={blockedSessions} sub={`${vpn.sessionsTotal} sessioni caricate`} variant={sessionsTone.metric} />
      </section>

      <VpnAccessFilters
        userIdFilter={vpn.userIdFilter}
        setUserIdFilter={vpn.setUserIdFilter}
        statusFilter={vpn.statusFilter}
        setStatusFilter={vpn.setStatusFilter}
        isLoading={vpn.isLoading}
        loadData={vpn.loadData}
        loadError={vpn.loadError}
        actionMessage={vpn.actionMessage}
      />

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
        <VpnDeviceList devices={vpn.devices} busyDeviceId={vpn.busyDeviceId} onStatusChange={handleStatusChange} />
        <VpnSessionList
          sessions={vpn.sessions}
          sessionsTotal={vpn.sessionsTotal}
          totalBadgeVariant={sessionsTone.badge}
          eventFilter={vpn.eventFilter}
          onEventFilterChange={vpn.setEventFilter}
        />
      </section>
    </>
  );
}

function VpnAccessFilters({
  userIdFilter,
  setUserIdFilter,
  statusFilter,
  setStatusFilter,
  isLoading,
  loadData,
  loadError,
  actionMessage,
}: {
  userIdFilter: string;
  setUserIdFilter: (value: string) => void;
  statusFilter: NetworkVpnDeviceStatus | "";
  setStatusFilter: (value: NetworkVpnDeviceStatus | "") => void;
  isLoading: boolean;
  loadData: () => Promise<void>;
  loadError: string | null;
  actionMessage: string | null;
}) {
  return (
    <section className="panel-card">
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
        <div>
          <label className="text-xs font-semibold uppercase tracking-wide text-gray-500" htmlFor="vpn-user-id">
            User ID GAIA
          </label>
          <input
            id="vpn-user-id"
            className="form-control mt-1"
            inputMode="numeric"
            placeholder="Tutti gli utenti"
            value={userIdFilter}
            onChange={(event) => setUserIdFilter(event.target.value)}
          />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Stato dispositivi</p>
          <div className="mt-2">
            <FilterPillGroup
              options={DEVICE_STATUS_OPTIONS}
              value={statusFilter}
              onChange={(value) => setStatusFilter(value as NetworkVpnDeviceStatus | "")}
            />
          </div>
        </div>
        <button className="btn-secondary" disabled={isLoading} type="button" onClick={() => void loadData()}>
          <RefreshIcon className="h-4 w-4" />
          {isLoading ? "Aggiorno…" : "Aggiorna"}
        </button>
      </div>
      {loadError ? <p className="mt-4 text-sm font-medium text-red-700">{loadError}</p> : null}
      {actionMessage ? <p className="mt-4 text-sm font-medium text-emerald-700">{actionMessage}</p> : null}
    </section>
  );
}

function MetricCard({
  label,
  value,
  sub,
  variant = "default",
}: {
  label: string;
  value: string | number;
  sub: string;
  variant?: "default" | "success" | "warning" | "danger";
}) {
  const tone =
    variant === "success"
      ? "border-emerald-100 bg-emerald-50"
      : variant === "warning"
        ? "border-amber-100 bg-amber-50"
        : variant === "danger"
          ? "border-red-100 bg-red-50"
          : "border-gray-100 bg-white";
  return (
    <article className={`rounded-2xl border px-5 py-4 shadow-sm ${tone}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-gray-950">{value}</p>
      <p className="mt-1 text-sm text-gray-600">{sub}</p>
    </article>
  );
}

export default function NetworkVpnAccessPage() {
  return (
    <NetworkModulePage
      title="Accessi VPN GAIA"
      description="Dispositivi autorizzati, sessioni applicative e blocchi legati all'accesso remoto ufficiale via Sophos VPN."
      breadcrumb="GAIA Rete / Accessi VPN"
      actions={
        <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <ShieldIcon className="h-4 w-4" />
          Limite operativo: 4 device attivi
        </span>
      }
    >
      {({ token, currentUser }) => <VpnAccessContent token={token} currentUser={currentUser} />}
    </NetworkModulePage>
  );
}
