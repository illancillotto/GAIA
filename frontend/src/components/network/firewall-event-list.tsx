"use client";

import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import { NetworkTrackToggle } from "@/components/network/network-track-toggle";
import type { NetworkFirewallsData } from "@/components/network/use-network-firewalls-data";
import { EmptyState } from "@/components/ui/empty-state";
import { ServerIcon } from "@/components/ui/icons";
import { buildNetworkTrackingKey } from "@/lib/network-device-utils";
import type { NetworkFirewallEvent } from "@/types/api";


const SEVERITY_FILTER_OPTIONS = [
  { value: "", label: "Tutte" },
  { value: "critical", label: "Critical" },
  { value: "danger", label: "Danger" },
  { value: "warning", label: "Warning" },
  { value: "info", label: "Info" },
] as const;

function toTitleCase(value: string) {
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function formatEventType(eventType: string) {
  const parts = eventType.split(".").filter(Boolean);
  const action = parts.pop() ?? eventType;
  const context = parts.map((part) => toTitleCase(part)).join(" / ");
  const normalizedAction = action.toLowerCase();
  const actionTone =
    normalizedAction === "allowed"
      ? "bg-emerald-50 text-emerald-700 border-emerald-100"
      : normalizedAction === "denied" || normalizedAction === "blocked" || normalizedAction === "dropped"
        ? "bg-rose-50 text-rose-700 border-rose-100"
        : "bg-gray-50 text-gray-700 border-gray-100";
  return {
    context: context || "Evento Sophos",
    action: toTitleCase(action),
    actionTone,
  };
}

function formatBytes(value: number | null | undefined) {
  if (!value || value <= 0) {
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

export function parseEventDetails(event: NetworkFirewallEvent) {
  const rawPayload = event.raw_payload;
  const parsed =
    rawPayload && typeof rawPayload === "object" && "parsed" in rawPayload && rawPayload.parsed && typeof rawPayload.parsed === "object"
      ? (rawPayload.parsed as Record<string, unknown>)
      : null;

  const readNumber = (key: string) => {
    const value = parsed?.[key];
    const numeric = Number(typeof value === "string" || typeof value === "number" ? value : 0);
    return Number.isFinite(numeric) ? numeric : 0;
  };

  const readText = (key: string) => {
    const value = parsed?.[key];
    return typeof value === "string" && value.trim().length > 0 ? value : null;
  };

  return {
    bytesSent: readNumber("bytes_sent"),
    bytesReceived: readNumber("bytes_received"),
    ruleName: readText("fw_rule_name"),
    url: readText("url"),
    domain: readText("domain"),
    srcZone: readText("src_zone"),
    dstZone: readText("dst_zone"),
  };
}

function formatEventEndpoint(ipAddress: string | null, label: string | null, fallback: string) {
  if (!ipAddress) {
    return fallback;
  }
  if (label && label !== ipAddress) {
    return `${ipAddress} · ${label}`;
  }
  return ipAddress;
}

type FirewallTracking = Pick<NetworkFirewallsData, "trackedSubjectMap" | "trackingBusyKey" | "handleTrack">;

type FirewallTrackPayload = {
  entity_type: "ip" | "domain" | "url";
  value: string;
  label?: string | null;
};

function FirewallTrackToggle({
  trackedSubjectId,
  label,
  payload,
  tracking,
}: {
  trackedSubjectId: number | null;
  label: string;
  payload: FirewallTrackPayload;
  tracking: FirewallTracking;
}) {
  const trackKey = buildNetworkTrackingKey(payload.entity_type, payload.value);
  return (
    <NetworkTrackToggle
      compact
      tracked={Boolean(trackedSubjectId || tracking.trackedSubjectMap.get(trackKey))}
      label={label}
      busy={tracking.trackingBusyKey === trackKey}
      onClick={() => void tracking.handleTrack(trackKey, payload)}
    />
  );
}

function FirewallEndpointToggle({
  ip,
  deviceLabel,
  trackedSubjectId,
  label,
  tracking,
}: {
  ip: string | null;
  deviceLabel: string | null;
  trackedSubjectId: number | null;
  label: string;
  tracking: FirewallTracking;
}) {
  return ip ? (
    <FirewallTrackToggle
      trackedSubjectId={trackedSubjectId}
      label={label}
      payload={{
        entity_type: "ip",
        value: ip,
        label: deviceLabel && deviceLabel !== ip ? deviceLabel : null,
      }}
      tracking={tracking}
    />
  ) : null;
}

function FirewallTrackedDetail({
  caption,
  entityType,
  value,
  trackedSubjectId,
  tracking,
}: {
  caption: string;
  entityType: "domain" | "url";
  value: string | null;
  trackedSubjectId: number | null;
  tracking: FirewallTracking;
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span><span className="text-gray-400">{caption}</span> {value || "n/d"}</span>
      {value ? (
        <FirewallTrackToggle
          trackedSubjectId={trackedSubjectId}
          label="Traccia"
          payload={{
            entity_type: entityType,
            value,
          }}
          tracking={tracking}
        />
      ) : null}
    </span>
  );
}

function FirewallEventStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-gray-400">{label}</p>
      <p className="mt-1 text-sm font-medium text-gray-900">{value}</p>
    </div>
  );
}

function FirewallEventCard({ event, tracking }: { event: NetworkFirewallEvent; tracking: FirewallTracking }) {
    const details = parseEventDetails(event);
    const eventType = formatEventType(event.event_type);
  return (
    <div className="rounded-2xl border border-gray-100 bg-white px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#F3F8F1] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1D4E35]">
              {eventType.context}
            </span>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${eventType.actionTone}`}>
              {eventType.action}
            </span>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {formatEventEndpoint(event.src_ip, event.src_device_label, "src n/d")}
            {" → "}
            {formatEventEndpoint(event.dst_ip, event.dst_device_label, "dst n/d")}
            {event.protocol ? ` · ${event.protocol}` : ""}
            {details.srcZone || details.dstZone ? ` · ${details.srcZone || "?"} → ${details.dstZone || "?"}` : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <FirewallEndpointToggle
              ip={event.src_ip}
              deviceLabel={event.src_device_label}
              trackedSubjectId={event.tracked_src_ip_subject_id}
              label="Traccia src"
              tracking={tracking}
            />
            <FirewallEndpointToggle
              ip={event.dst_ip}
              deviceLabel={event.dst_device_label}
              trackedSubjectId={event.tracked_dst_ip_subject_id}
              label="Traccia dst"
              tracking={tracking}
            />
          </div>
        </div>
        <NetworkStatusBadge status={event.severity} />
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <FirewallEventStat label="Traffico uscita" value={formatBytes(details.bytesSent)} />
        <FirewallEventStat label="Traffico ingresso" value={formatBytes(details.bytesReceived)} />
        <div className="rounded-xl bg-gray-50 px-3 py-2 md:col-span-2">
          <p className="text-[11px] uppercase tracking-wide text-gray-400">Regola</p>
          <p className="mt-1 truncate text-sm font-medium text-gray-900">{details.ruleName || "n/d"}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-600">
        <FirewallTrackedDetail
          caption="Dominio:"
          entityType="domain"
          value={details.domain}
          trackedSubjectId={event.tracked_domain_subject_id}
          tracking={tracking}
        />
        <FirewallTrackedDetail
          caption="URL:"
          entityType="url"
          value={details.url}
          trackedSubjectId={event.tracked_url_subject_id}
          tracking={tracking}
        />
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-xs text-gray-400">{new Date(event.observed_at).toLocaleString("it-IT")}</p>
        <details className="max-w-full text-xs text-gray-500">
          <summary className="cursor-pointer select-none text-[#1D4E35]">Dettaglio grezzo</summary>
          <pre className="mt-2 max-w-full overflow-x-auto whitespace-pre-wrap rounded-xl bg-gray-50 p-3 text-[11px] leading-5 text-gray-600">
            {event.message || "Nessun dettaglio aggiuntivo."}
          </pre>
        </details>
      </div>
    </div>
  );
}

export function FirewallEventsPanel({
  eventSearch,
  setEventSearch,
  severityFilter,
  setSeverityFilter,
  trackingError,
  filteredEvents,
  tracking,
}: Pick<NetworkFirewallsData, "eventSearch" | "setEventSearch" | "severityFilter" | "setSeverityFilter" | "trackingError"> & {
  filteredEvents: NetworkFirewallEvent[];
  tracking: FirewallTracking;
}) {
  return (
    <article className="panel-card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="section-title">Eventi recenti</p>
          <p className="section-copy">Log syslog Sophos correlati nel modulo rete.</p>
        </div>
        <div className="flex w-full flex-wrap justify-end gap-3 xl:w-auto">
          <input
            className="form-control w-full xl:w-80"
            value={eventSearch}
            onChange={(event) => setEventSearch(event.target.value)}
            placeholder="Cerca per IP, utente, dominio, regola"
          />
          <select className="form-control w-full xl:w-52" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)}>
            <option value="">Tutte le severita</option>
            <option value="critical">Critical</option>
            <option value="danger">Danger</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>
        </div>
      </div>
      {trackingError ? <p className="mb-4 text-sm text-red-600">{trackingError}</p> : null}
      <div className="mb-4">
        <FilterPillGroup options={SEVERITY_FILTER_OPTIONS} value={severityFilter} onChange={setSeverityFilter} />
      </div>
      <p className="mb-4 text-xs text-gray-500">{filteredEvents.length} eventi mostrati</p>

      {filteredEvents.length === 0 ? (
        <EmptyState
          icon={ServerIcon}
          title="Nessun evento disponibile"
          description="Nessun log Sophos corrisponde ai filtri attuali."
        />
      ) : (
        <div className="space-y-3">
          {filteredEvents.map((event) => (
            <FirewallEventCard key={event.id} event={event} tracking={tracking} />
          ))}
        </div>
      )}
    </article>
  );
}
