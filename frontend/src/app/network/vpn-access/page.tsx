"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { NetworkModulePage } from "@/components/network/network-module-page";
import { VpnDeviceList, VpnSessionList, statusLabel } from "@/components/network/vpn-access-lists";
import { Badge } from "@/components/ui/badge";
import { RefreshIcon, ShieldIcon } from "@/components/ui/icons";
import {
  listNetworkVpnAccessDevices,
  listNetworkVpnAccessSessions,
  updateNetworkVpnAccessDeviceStatus,
} from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type {
  CurrentUser,
  NetworkVpnAccessDevice,
  NetworkVpnAccessSession,
  NetworkVpnDeviceStatus,
} from "@/types/api";

const DEVICE_STATUS_OPTIONS = [
  { value: "", label: "Tutti" },
  { value: "active", label: "Attivi" },
  { value: "blocked", label: "Bloccati" },
  { value: "revoked", label: "Revocati" },
] as const;

const BLOCKED_SESSIONS_TONE = { metric: "danger", badge: "warning" } as const;
const CLEAR_SESSIONS_TONE = { metric: "default", badge: "neutral" } as const;

function canManageVpnAccess(currentUser: CurrentUser): boolean {
  return currentUser.role === "admin" || currentUser.role === "super_admin";
}

function VpnAccessContent({ token, currentUser }: { token: string; currentUser: CurrentUser }) {
  const [devices, setDevices] = useState<NetworkVpnAccessDevice[]>([]);
  const [sessions, setSessions] = useState<NetworkVpnAccessSession[]>([]);
  const [devicesTotal, setDevicesTotal] = useState(0);
  const [sessionsTotal, setSessionsTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState<NetworkVpnDeviceStatus | "">("");
  const [eventFilter, setEventFilter] = useState("");
  const [userIdFilter, setUserIdFilter] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyDeviceId, setBusyDeviceId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const parsedUserId = useMemo(() => {
    const numeric = Number(userIdFilter.trim());
    return Number.isInteger(numeric) && numeric > 0 ? numeric : undefined;
  }, [userIdFilter]);

  const loadData = useCallback(async () => {
    if (!canManageVpnAccess(currentUser)) {
      return;
    }
    setIsLoading(true);
    try {
      const [deviceResponse, sessionResponse] = await Promise.all([
        listNetworkVpnAccessDevices(token, {
          userId: parsedUserId,
          status: statusFilter,
          limit: 100,
        }),
        listNetworkVpnAccessSessions(token, {
          userId: parsedUserId,
          eventType: eventFilter,
          limit: 100,
        }),
      ]);
      setDevices(deviceResponse.items);
      setDevicesTotal(deviceResponse.total);
      setSessions(sessionResponse.items);
      setSessionsTotal(sessionResponse.total);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento accessi VPN"));
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, eventFilter, parsedUserId, statusFilter, token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleStatusChange(device: NetworkVpnAccessDevice, status: NetworkVpnDeviceStatus) {
    setBusyDeviceId(device.id);
    setActionMessage(null);
    try {
      await updateNetworkVpnAccessDeviceStatus(token, device.id, status);
      setActionMessage(`Dispositivo #${device.id} aggiornato a ${statusLabel(status).toLowerCase()}.`);
      await loadData();
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore aggiornamento dispositivo VPN"));
    } finally {
      setBusyDeviceId(null);
    }
  }

  const activeDevices = devices.filter((device) => device.status === "active").length;
  const blockedDevices = devices.filter((device) => device.status === "blocked").length;
  const revokedDevices = devices.filter((device) => device.status === "revoked").length;
  const blockedSessions = sessions.filter((session) => session.event_type === "login_blocked").length;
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
        <MetricCard label="Dispositivi caricati" value={devicesTotal} sub="nel filtro corrente" />
        <MetricCard label="Attivi" value={activeDevices} sub="conteggiati nel limite" variant="success" />
        <MetricCard label="Bloccati / revocati" value={blockedDevices + revokedDevices} sub="richiedono verifica CED" variant="warning" />
        <MetricCard label="Login bloccati" value={blockedSessions} sub={`${sessionsTotal} sessioni caricate`} variant={sessionsTone.metric} />
      </section>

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

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
        <VpnDeviceList devices={devices} busyDeviceId={busyDeviceId} onStatusChange={handleStatusChange} />
        <VpnSessionList
          sessions={sessions}
          sessionsTotal={sessionsTotal}
          totalBadgeVariant={sessionsTone.badge}
          eventFilter={eventFilter}
          onEventFilterChange={setEventFilter}
        />
      </section>
    </>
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
