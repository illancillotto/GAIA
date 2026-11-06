"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import type {
  DashboardAssignmentFilter,
  NetworkDashboardActions,
  NetworkDashboardData,
  NetworkDashboardDeviceMatcher,
  NetworkDashboardFilters,
} from "@/components/network/use-network-dashboard-data";
import {
  ModuleWorkspaceHero,
  ModuleWorkspaceKpiRow,
  ModuleWorkspaceKpiTile,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertTriangleIcon, RefreshIcon, ServerIcon } from "@/components/ui/icons";
import { formatIpWithReference, getDeviceDisplayLabel, getNetworkDeviceAdminUrl } from "@/lib/network-device-utils";
import type { NetworkDevice } from "@/types/api";

type DashboardPanelProps = NetworkDashboardData & NetworkDashboardFilters & NetworkDashboardDeviceMatcher;

function BadgeCount({ value }: { value: number }) {
  return (
    <span className="rounded-full bg-[#EAF3E8] px-2.5 py-1 text-xs font-semibold text-[#1D4E35]">
      {value}
    </span>
  );
}

function DashboardPanelHeader({ title, copy, children }: { title: string; copy: string; children: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div>
        <p className="section-title">{title}</p>
        <p className="section-copy">{copy}</p>
      </div>
      {children}
    </div>
  );
}

function dashboardDeviceHaystack(device: NetworkDevice) {
  return [
    device.resolved_label,
    device.display_name,
    device.hostname,
    device.ip_address,
    device.mac_address,
    device.device_type,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function DashboardDeviceButton({
  device,
  className,
  setSelectedDeviceId,
  children,
}: {
  device: NetworkDevice;
  className: string;
  setSelectedDeviceId: NetworkDashboardData["setSelectedDeviceId"];
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => setSelectedDeviceId(device.id)}
      className={className}
    >
      <div>
        <p className="text-sm font-medium text-gray-900">{getDeviceDisplayLabel(device)}</p>
        {children}
      </div>
      <NetworkStatusBadge status={device.status} />
    </button>
  );
}

function DeviceProfileBadges({ device }: { device: NetworkDevice }) {
  return (
    <>
      {device.assigned_user?.is_placeholder_profile ? <Badge variant="warning">Profilo placeholder</Badge> : null}
      {device.lifecycle_state === "retired" ? <Badge variant="neutral">Rotamato</Badge> : null}
    </>
  );
}

function DeviceAssetNotes({ device }: { device: NetworkDevice }) {
  return device.asset_label || device.notes ? (
    <p className="mt-1 text-xs text-gray-500">
      {device.asset_label || "Nessuna label"}{device.notes ? ` · ${device.notes}` : ""}
    </p>
  ) : null;
}

function NetworkDashboardKpis({
  summary,
  firewallLogCoverage,
}: Pick<NetworkDashboardData, "summary" | "firewallLogCoverage">) {
  return (
    <ModuleWorkspaceKpiRow>
      <ModuleWorkspaceKpiTile label="Dispositivi" variant="emerald" value={summary.total_devices} hint="host in anagrafica" />
      <ModuleWorkspaceKpiTile label="Online" variant="emerald" value={summary.online_devices} hint="raggiungibili" />
      <ModuleWorkspaceKpiTile
        label="Offline"
        variant={summary.offline_devices > 0 ? "amber" : "default"}
        value={summary.offline_devices}
        hint="non rilevati"
      />
      <ModuleWorkspaceKpiTile
        label="Alert"
        variant={summary.open_alerts > 0 ? "amber" : "default"}
        value={summary.open_alerts}
        hint="sconosciuti / assenti"
      />
      <ModuleWorkspaceKpiTile
        label="Firewall"
        variant={summary.firewalls_online > 0 ? "emerald" : "amber"}
        value={summary.firewalls_online}
        hint="sorgenti attive"
      />
      <ModuleWorkspaceKpiTile
        label="Coverage log"
        variant={firewallLogCoverage && firewallLogCoverage.missing_expected_families.length > 0 ? "amber" : "default"}
        value={firewallLogCoverage ? Math.max(0, 5 - firewallLogCoverage.missing_expected_families.length) : "—"}
        hint={
          firewallLogCoverage
            ? `${firewallLogCoverage.missing_expected_families.length} famiglie mancanti`
            : "coverage n/d"
        }
      />
    </ModuleWorkspaceKpiRow>
  );
}

export function NetworkDashboardHero({
  loadError,
  firewallLogCoverage,
  handleScanTrigger,
  isTriggeringScan,
  summary,
}: NetworkDashboardData & NetworkDashboardActions) {
  return (
    <ModuleWorkspaceHero
      badge={
        <>
          <ServerIcon className="h-3.5 w-3.5" />
          Workspace Rete
        </>
      }
      title="Monitoraggio LAN, inventario dispositivi e alert operativi."
      description="Tracciamento host conosciuti, stato online/offline e segnalazioni per assenze prolungate o nodi non registrati."
      actions={
        <>
          {loadError ? (
            <ModuleWorkspaceNoticeCard title="Caricamento non riuscito" description={loadError} tone="danger" />
          ) : firewallLogCoverage && firewallLogCoverage.missing_expected_families.length > 0 ? (
            <ModuleWorkspaceNoticeCard
              title="Coverage log Sophos incompleta"
              description={`Mancano nella finestra 168h: ${firewallLogCoverage.missing_expected_families.join(", ")}. Apri Firewall per il dettaglio completo.`}
              tone="warning"
            />
          ) : (
            <ModuleWorkspaceNoticeCard
              title="Scansione manuale"
              description="Puoi lanciare una scansione completa oppure una discovery ARP rapida per far emergere i device ancora non classificati sul segmento locale."
            />
          )}
          <div className="flex flex-wrap gap-3">
            <button className="btn-secondary w-fit" onClick={() => void handleScanTrigger("arp")} type="button" disabled={isTriggeringScan}>
              <RefreshIcon className="h-4 w-4" />
              {isTriggeringScan ? "Discovery in corso" : "Discovery ARP"}
            </button>
            <button className="btn-primary w-fit" onClick={() => void handleScanTrigger("incremental")} type="button" disabled={isTriggeringScan}>
              <RefreshIcon className="h-4 w-4" />
              {isTriggeringScan ? "Scansione in corso" : "Scansione completa"}
            </button>
          </div>
        </>
      }
    >
      <NetworkDashboardKpis summary={summary} firewallLogCoverage={firewallLogCoverage} />
    </ModuleWorkspaceHero>
  );
}

export function NetworkDashboardOnlinePanel({
  onlineDevices,
  matchesDashboardDeviceFilters,
  onlineFilter,
  setOnlineFilter,
  isLoading,
  setSelectedDeviceId,
}: DashboardPanelProps) {
  const filteredOnlineDevices = onlineDevices.filter((device) => {
    const haystack = dashboardDeviceHaystack(device);
    return matchesDashboardDeviceFilters(device) && haystack.includes(onlineFilter.trim().toLowerCase());
  });

  return (
    <article className="panel-card">
      <DashboardPanelHeader title="Dispositivi online" copy="Host attualmente raggiungibili nell’ultimo scan.">
        <BadgeCount value={filteredOnlineDevices.length} />
      </DashboardPanelHeader>

      <input
        className="form-control mb-4"
        value={onlineFilter}
        onChange={(event) => setOnlineFilter(event.target.value)}
        placeholder="Filtra online per IP, host o MAC"
      />

      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento dispositivi in corso.</p>
      ) : filteredOnlineDevices.length === 0 ? (
        <EmptyState
          icon={ServerIcon}
          title="Nessun dispositivo online"
          description="Non risultano host raggiungibili con i filtri correnti."
        />
      ) : (
        <div className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
          {filteredOnlineDevices.map((device) => (
            <DashboardDeviceButton
              key={device.id}
              device={device}
              setSelectedDeviceId={setSelectedDeviceId}
              className="flex w-full items-center justify-between rounded-lg border border-gray-100 px-4 py-3 text-left transition hover:bg-gray-50"
            >
              <p className="mt-1 text-xs text-gray-500">{formatIpWithReference(device)} · {device.mac_address || "MAC n/d"}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <DeviceProfileBadges device={device} />
              </div>
              <DeviceAssetNotes device={device} />
            </DashboardDeviceButton>
          ))}
        </div>
      )}
    </article>
  );
}

export function NetworkDashboardUnassignedPanel({
  recentDevices,
  lifecycleFilter,
  assignmentFilter,
  isLoading,
  setSelectedDeviceId,
}: DashboardPanelProps) {
  const unassignedDevices = recentDevices.filter(
    (device) =>
      !device.assigned_user_id &&
      device.lifecycle_state !== "retired" &&
      lifecycleFilter !== "retired" &&
      haystacklessAssignmentMatch(assignmentFilter),
  );

  function haystacklessAssignmentMatch(filter: DashboardAssignmentFilter) {
    return filter === "all" || filter === "unassigned";
  }

  return (
    <article className="panel-card">
      <DashboardPanelHeader title="Device non assegnati" copy="Host senza collegamento a `application_users`.">
        <BadgeCount value={unassignedDevices.length} />
      </DashboardPanelHeader>

      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento dispositivi in corso.</p>
      ) : unassignedDevices.length === 0 ? (
        <EmptyState
          icon={ServerIcon}
          title="Nessun device non assegnato"
          description="Tutti i dispositivi recenti hanno gia un utente o un profilo collegato."
        />
      ) : (
        <div className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
          {unassignedDevices.map((device) => (
            <DashboardDeviceButton
              key={device.id}
              device={device}
              setSelectedDeviceId={setSelectedDeviceId}
              className="flex w-full items-center justify-between rounded-lg border border-amber-100 bg-amber-50/40 px-4 py-3 text-left transition hover:bg-amber-50"
            >
              <p className="mt-1 text-xs text-gray-500">{formatIpWithReference(device)} · {device.device_type || "tipo n/d"}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Badge variant="warning">Senza utente</Badge>
                {device.is_known_device ? <Badge variant="info">Conosciuto</Badge> : null}
              </div>
            </DashboardDeviceButton>
          ))}
        </div>
      )}
    </article>
  );
}

export function NetworkDashboardRecentPanel({
  recentDevices,
  matchesDashboardDeviceFilters,
  recentFilter,
  setRecentFilter,
  isLoading,
  setSelectedDeviceId,
}: DashboardPanelProps) {
  const filteredRecentDevices = recentDevices.filter((device) => {
    const haystack = dashboardDeviceHaystack(device);
    return matchesDashboardDeviceFilters(device) && haystack.includes(recentFilter.trim().toLowerCase());
  });

  return (
    <article className="panel-card">
      <DashboardPanelHeader title="Dispositivi recenti" copy="Ultimi host rilevati o aggiornati nel monitoraggio.">
        <Link href="/network/devices" className="text-sm font-medium text-[#1D4E35]">
          Apri lista completa
        </Link>
      </DashboardPanelHeader>

      <input
        className="form-control mb-4"
        value={recentFilter}
        onChange={(event) => setRecentFilter(event.target.value)}
        placeholder="Filtra recenti per IP, host o MAC"
      />

      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento dispositivi in corso.</p>
      ) : filteredRecentDevices.length === 0 ? (
        <EmptyState
          icon={ServerIcon}
          title="Nessun dispositivo rilevato"
          description="Nessun dispositivo corrisponde ai filtri correnti."
        />
      ) : (
        <div className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
          {filteredRecentDevices.map((device) => (
            <DashboardDeviceButton
              key={device.id}
              device={device}
              setSelectedDeviceId={setSelectedDeviceId}
              className="flex w-full items-center justify-between rounded-lg border border-gray-100 px-4 py-3 text-left transition hover:bg-gray-50"
            >
              <p className="mt-1 text-xs text-gray-500">{formatIpWithReference(device)} · {device.mac_address || "MAC n/d"} · {device.device_type || "tipo n/d"}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <DeviceProfileBadges device={device} />
                {!device.assigned_user_id && device.lifecycle_state !== "retired" ? <Badge variant="warning">Senza utente</Badge> : null}
              </div>
              <DeviceAssetNotes device={device} />
              {getNetworkDeviceAdminUrl(device) ? (
                <p className="mt-1 text-xs text-[#1D4E35]">Pagina admin disponibile</p>
              ) : null}
            </DashboardDeviceButton>
          ))}
        </div>
      )}
    </article>
  );
}

export function NetworkDashboardAlertsPanel({
  alerts,
  alertFilter,
  setAlertFilter,
  isLoading,
}: DashboardPanelProps) {
  const filteredAlerts = alerts.filter((alert) => {
    const haystack = [alert.title, alert.message, alert.alert_type, alert.severity].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(alertFilter.trim().toLowerCase());
  });

  return (
    <article className="panel-card xl:col-span-1">
      <DashboardPanelHeader title="Alert attivi" copy="Segnalazioni correnti da revisionare.">
        <Link href="/network/alerts" className="text-sm font-medium text-[#1D4E35]">
          Apri alert
        </Link>
      </DashboardPanelHeader>

      <input
        className="form-control mb-4"
        value={alertFilter}
        onChange={(event) => setAlertFilter(event.target.value)}
        placeholder="Filtra alert per titolo, messaggio o severità"
      />

      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento alert in corso.</p>
      ) : filteredAlerts.length === 0 ? (
        <EmptyState
          icon={AlertTriangleIcon}
          title="Nessun alert visibile"
          description="Nessun alert corrisponde ai filtri correnti."
        />
      ) : (
        <div className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
          {filteredAlerts.map((alert) => (
            <div key={alert.id} className="rounded-lg border border-gray-100 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-gray-900">{alert.title}</p>
                <NetworkStatusBadge status={alert.severity} />
              </div>
              <p className="mt-2 text-sm text-gray-600">{alert.message || "Nessun dettaglio aggiuntivo."}</p>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
