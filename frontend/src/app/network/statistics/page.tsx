"use client";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceKpiRow,
  ModuleWorkspaceKpiTile,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { NetworkModulePage } from "@/components/network/network-module-page";
import { NetworkTrackToggle } from "@/components/network/network-track-toggle";
import {
  type NetworkStatisticsData,
  useNetworkStatisticsData,
  WINDOW_OPTIONS,
} from "@/components/network/use-network-statistics-data";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertTriangleIcon, CalendarIcon, GridIcon } from "@/components/ui/icons";
import { buildDeviceTrackingKey, buildNetworkTrackingKey } from "@/lib/network-device-utils";
import type {
  NetworkStatisticsCountItem,
  NetworkStatisticsSummary,
  NetworkStatisticsTimelinePoint,
  NetworkStatisticsTrafficItem,
  NetworkTrackedSubject,
} from "@/types/api";

const TRAFFIC_LISTS = [
  { title: "Top domini navigati", field: "top_domains", entityType: "domain" },
  { title: "Top destinazioni esterne", field: "top_destinations", entityType: "ip" },
  { title: "Top sorgenti interne", field: "top_source_devices", entityType: "device" },
] as const;

const COUNT_LIST_SECTIONS = [
  [
    { title: "Top tipi dispositivo", field: "top_device_types" },
    { title: "Top vendor", field: "top_vendors" },
    { title: "Top uffici / sedi", field: "top_offices" },
    { title: "Top assegnatari", field: "top_assignees" },
  ],
  [
    { title: "Severità eventi", field: "severity_breakdown" },
    { title: "Protocolli", field: "protocol_breakdown" },
    { title: "Top eventi Sophos", field: "top_event_types" },
    { title: "Top regole firewall", field: "top_firewall_rules" },
  ],
] as const;

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size >= 100 || unitIndex === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[unitIndex]}`;
}

function formatIpWithLabel(ipAddress: string, label: string) {
  if (label && label !== ipAddress) {
    return `${ipAddress} · ${label}`;
  }
  return ipAddress;
}

function CountList({ title, items }: { title: string; items: NetworkStatisticsCountItem[] }) {
  const maxCount = Math.max(...items.map((item) => item.count), 1);

  return (
    <article className="panel-card">
      <p className="section-title">{title}</p>
      <div className="mt-4 space-y-3">
        {items.length === 0 ? (
          <p className="text-sm text-gray-500">Nessun dato disponibile nel perimetro selezionato.</p>
        ) : (
          items.map((item) => (
            <div key={item.key}>
              <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                <span className="truncate font-medium text-gray-800">{item.label}</span>
                <span className="text-gray-500">{item.count}</span>
              </div>
              <div className="h-2 rounded-full bg-gray-100">
                <div className="h-2 rounded-full bg-[#8CB39D]" style={{ width: `${Math.max((item.count / maxCount) * 100, 8)}%` }} />
              </div>
            </div>
          ))
        )}
      </div>
    </article>
  );
}

type TrafficTrackPayload =
  | { entity_type: "device"; device_id: number; label?: string | null }
  | { entity_type: "ip" | "domain" | "url"; value: string; label?: string | null };

function trafficTrackTarget(
  entityType: "device" | "ip" | "domain",
  item: NetworkStatisticsTrafficItem,
): { key: string; payload: TrafficTrackPayload } | null {
  if (entityType === "device") {
    return item.device_id
      ? { key: buildDeviceTrackingKey(item.device_id), payload: { entity_type: "device", device_id: item.device_id, label: item.label } }
      : null;
  }
  if (entityType === "ip") {
    return item.ip_address
      ? {
          key: buildNetworkTrackingKey("ip", item.ip_address),
          payload: { entity_type: "ip", value: item.ip_address, label: item.label !== item.ip_address ? item.label : null },
        }
      : null;
  }
  return { key: buildNetworkTrackingKey("domain", item.label), payload: { entity_type: "domain", value: item.label } };
}

function TrafficList({
  title,
  items,
  onTrack,
  trackingBusyKey,
  trackedSubjectMap,
  entityType,
}: {
  title: string;
  items: NetworkStatisticsTrafficItem[];
  onTrack: (key: string, payload: TrafficTrackPayload) => void;
  trackingBusyKey: string | null;
  trackedSubjectMap: Map<string, NetworkTrackedSubject>;
  entityType: "device" | "ip" | "domain";
}) {
  return (
    <article className="panel-card">
      <p className="section-title">{title}</p>
      <div className="mt-4 space-y-3">
        {items.length === 0 ? (
          <p className="text-sm text-gray-500">Nessun traffico osservato nel periodo selezionato.</p>
        ) : (
          items.map((item) => {
            const trackTarget = trafficTrackTarget(entityType, item);
            return (
              <div key={`${title}-${item.label}-${item.ip_address || "na"}`} className="rounded-xl border border-gray-100 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900">{item.label}</p>
                    {item.ip_address ? <p className="mt-1 text-xs text-gray-500">{formatIpWithLabel(item.ip_address, item.label)}</p> : null}
                  </div>
                  <div className="flex items-center gap-2">
                    {trackTarget ? (
                      <NetworkTrackToggle
                        compact
                        tracked={Boolean(item.tracked_subject_id || trackedSubjectMap.get(trackTarget.key))}
                        label="Traccia"
                        busy={trackingBusyKey === trackTarget.key}
                        onClick={() => onTrack(trackTarget.key, trackTarget.payload)}
                      />
                    ) : null}
                    <Badge variant="info">{item.events_count} eventi</Badge>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-gray-500">
                  <span>In {formatBytes(item.bytes_in)}</span>
                  <span>Out {formatBytes(item.bytes_out)}</span>
                  <span>Tot {formatBytes(item.bytes_total)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </article>
  );
}

function TimelineCard({ items }: { items: NetworkStatisticsTimelinePoint[] }) {
  const maxCount = Math.max(...items.map((item) => item.events_count), 1);

  return (
    <article className="panel-card">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="section-title">Timeline traffico</p>
          <p className="section-copy">Distribuzione per finestra oraria degli eventi Sophos aggregati.</p>
        </div>
        <Badge variant="neutral">{items.length} bucket</Badge>
      </div>
      <div className="mt-5 space-y-3">
        {items.length === 0 ? (
          <EmptyState icon={CalendarIcon} title="Nessuna timeline disponibile" description="Mancano eventi Sophos nel periodo selezionato." />
        ) : (
          items.map((item) => (
            <div key={item.bucket}>
              <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                <span className="font-medium text-gray-800">{item.bucket}</span>
                <span className="text-gray-500">{item.events_count} eventi</span>
              </div>
              <div className="h-2 rounded-full bg-gray-100">
                <div className="h-2 rounded-full bg-[#1D4E35]" style={{ width: `${Math.max((item.events_count / maxCount) * 100, 6)}%` }} />
              </div>
              <div className="mt-1 flex flex-wrap gap-3 text-xs text-gray-500">
                <span>In {formatBytes(item.bytes_in)}</span>
                <span>Out {formatBytes(item.bytes_out)}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </article>
  );
}

function StatisticsOverview({
  stats,
  onTrack,
  trackingBusyKey,
  trackedSubjectMap,
}: {
  stats: NetworkStatisticsSummary;
  onTrack: (key: string, payload: TrafficTrackPayload) => void;
  trackingBusyKey: string | null;
  trackedSubjectMap: Map<string, NetworkTrackedSubject>;
}) {
  return (
    <>
      <section className="grid gap-6 xl:grid-cols-4">
        <article className="panel-card xl:col-span-2">
          <p className="section-title">Stato rete e anagrafica dispositivi</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard label="Totale dispositivi" value={stats.total_devices} sub="storico in anagrafica" />
            <MetricCard label="Rotamati" value={stats.retired_devices} sub="fuori monitoraggio" />
            <MetricCard label="Monitorati" value={stats.monitored_devices} sub="poll attivo" />
            <MetricCard label="Conosciuti" value={stats.known_devices} sub="classificati" />
            <MetricCard label="Sconosciuti" value={stats.unknown_devices} sub="da verificare" />
            <MetricCard label="Profili placeholder" value={stats.placeholder_profiles} sub="utente creato automaticamente" />
            <MetricCard label="Con utente" value={stats.assigned_devices} sub="mappati a application_users" />
            <MetricCard label="Con traffico" value={stats.devices_with_traffic} sub={`ultime ${stats.window_hours}h`} />
            <MetricCard label="Alert aperti" value={stats.open_alerts} sub="anomalie correnti" />
          </div>
        </article>

        <article className="panel-card xl:col-span-2">
          <p className="section-title">Navigazione e traffico</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard label="Traffico in ingresso" value={formatBytes(stats.bytes_in)} sub="dati ricevuti" />
            <MetricCard label="Traffico in uscita" value={formatBytes(stats.bytes_out)} sub="dati inviati" />
            <MetricCard label="Domini osservati" value={stats.unique_domains} sub="host applicativi unici" />
            <MetricCard label="Peer esterni" value={stats.unique_external_peers} sub="IP pubblici unici" />
            <MetricCard label="Eventi allowed" value={stats.allowed_events} sub="navigazione consentita" />
            <MetricCard label="Firewall censiti" value={stats.firewall_count} sub="sorgenti telemetriche" />
          </div>
        </article>
      </section>

      {COUNT_LIST_SECTIONS.map((lists) => (
        <section key={lists[0].title} className="grid gap-6 xl:grid-cols-4">
          {lists.map(({ title, field }) => (
            <CountList key={title} title={title} items={stats[field]} />
          ))}
        </section>
      ))}

      <section className="grid gap-6 xl:grid-cols-3">
        {TRAFFIC_LISTS.map(({ title, field, entityType }) => (
          <TrafficList
            key={title}
            title={title}
            items={stats[field]}
            entityType={entityType}
            onTrack={onTrack}
            trackedSubjectMap={trackedSubjectMap}
            trackingBusyKey={trackingBusyKey}
          />
        ))}
      </section>

      <TimelineCard items={stats.hourly_timeline} />
    </>
  );
}

function StatisticsWindowPanel({ data }: { data: NetworkStatisticsData }) {
  return (
    <article className="panel-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="section-title">Contesto analisi</p>
          <p className="section-copy">Scegli l&apos;orizzonte temporale per ricalcolare navigazione, top device e timeline traffico.</p>
        </div>
        <select className="form-control min-w-[220px]" value={data.windowHours} onChange={(event) => data.setWindowHours(Number(event.target.value))}>
          {WINDOW_OPTIONS.map((value) => (
            <option key={value} value={value}>
              Ultime {value} ore
            </option>
          ))}
        </select>
      </div>
      <div className="mt-4">
        <FilterPillGroup
          options={WINDOW_OPTIONS.map((value) => ({ value: String(value), label: `Ultime ${value}h` }))}
          value={String(data.windowHours)}
          onChange={(value) => data.setWindowHours(Number(value))}
        />
      </div>
      {data.loadError ? <p className="mt-4 text-sm text-red-600">{data.loadError}</p> : null}
      {data.trackingError ? <p className="mt-2 text-sm text-red-600">{data.trackingError}</p> : null}
    </article>
  );
}

function StatisticsContent({ token }: { token: string }) {
  const data = useNetworkStatisticsData(token);
  const hasBlockedEvents = (data.stats?.blocked_events ?? 0) > 0;
  const kpiTiles = [
    { label: "Dispositivi attivi", value: data.stats?.active_devices, hint: "in esercizio", variant: "emerald" },
    { label: "Online", value: data.stats?.online_devices, hint: "raggiungibili", variant: "emerald" },
    { label: "Senza utente", value: data.stats?.unassigned_devices, hint: "da assegnare", variant: (data.stats?.unassigned_devices ?? 0) > 0 ? "amber" : "default" },
    { label: "Eventi Sophos", value: data.stats?.total_events, hint: `ultime ${data.windowHours}h`, variant: "default" },
    { label: "Blocchi", value: data.stats?.blocked_events, hint: "deny / block / drop", variant: hasBlockedEvents ? "amber" : "default" },
  ] as const;

  return (
    <div className="page-stack">
      <ModuleWorkspaceHero
        badge={
          <>
            <GridIcon className="h-3.5 w-3.5" />
            Analytics Rete
          </>
        }
        title="Statistiche operative su rete, dispositivi e navigazione."
        description="Vista aggregata per operatore: stato dell'infrastruttura, assegnazioni device, navigazione osservata dal firewall Sophos e distribuzione del traffico."
        actions={
          <>
            <ModuleWorkspaceNoticeCard
              title="Finestra osservazione"
              description={`Perimetro corrente: ultime ${data.windowHours} ore.`}
              tone="info"
            />
            <ModuleWorkspaceNoticeCard
              title="Sintesi traffico"
              description={data.overviewNotice}
              tone={hasBlockedEvents ? "warning" : "success"}
            />
          </>
        }
      >
        <ModuleWorkspaceKpiRow>
          {kpiTiles.map((tile) => (
            <ModuleWorkspaceKpiTile key={tile.label} label={tile.label} value={tile.value ?? "—"} hint={tile.hint} variant={tile.variant} />
          ))}
        </ModuleWorkspaceKpiRow>
      </ModuleWorkspaceHero>

      <StatisticsWindowPanel data={data} />

      {data.isLoading ? (
        <article className="panel-card text-sm text-gray-500">Caricamento statistiche rete.</article>
      ) : !data.stats ? (
        <article className="panel-card">
          <EmptyState icon={AlertTriangleIcon} title="Statistiche non disponibili" description="Non sono riuscito a costruire il riepilogo della rete." />
        </article>
      ) : (
        <StatisticsOverview
          stats={data.stats}
          onTrack={data.handleTrack}
          trackingBusyKey={data.trackingBusyKey}
          trackedSubjectMap={data.trackedSubjectMap}
        />
      )}
    </div>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-4">
      <p className="label-caption">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{sub}</p>
    </div>
  );
}

export default function NetworkStatisticsPage() {
  return (
    <NetworkModulePage
      title="Statistiche"
      description="Analisi aggregata di rete, dispositivi e navigazione osservata dal firewall."
      breadcrumb="Statistiche"
    >
      {({ token }) => <StatisticsContent token={token} />}
    </NetworkModulePage>
  );
}
