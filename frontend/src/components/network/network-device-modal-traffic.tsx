"use client";

import type { ReactNode } from "react";

import { IpInfoLink, type NetworkDeviceTracking } from "@/components/network/network-device-modal-overview";
import { NetworkTrackToggle } from "@/components/network/network-track-toggle";
import { buildNetworkTrackingKey } from "@/lib/network-device-utils";
import type { NetworkDevice } from "@/types/api";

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

function formatTrafficEndpoint(ipAddress: string | null, peerIp: string | null, peerLabel: string | null) {
  const base = ipAddress || "n/d";
  if (ipAddress && peerIp && ipAddress === peerIp && peerLabel && peerLabel !== ipAddress) {
    return `${ipAddress} · ${peerLabel}`;
  }
  return base;
}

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

function TrafficStatCard({ className, label, value, caption }: { className: string; label: string; value: ReactNode; caption: ReactNode }) {
  return (
    <div className={className}>
      <p className="label-caption">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-gray-900">
        {value}
      </p>
      <p className="mt-1 text-xs text-gray-500">{caption}</p>
    </div>
  );
}

type TrafficIpActionsProps = {
  ipAddress: string;
  peerLabel: string | null;
  trackedSubjectId: number | null;
  tracking: NetworkDeviceTracking;
};

function TrafficIpActions({ ipAddress, peerLabel, trackedSubjectId, tracking }: TrafficIpActionsProps) {
  const trackingKey = buildNetworkTrackingKey("ip", ipAddress);

  return (
    <>
      <IpInfoLink ipAddress={ipAddress} />
      <NetworkTrackToggle
        compact
        tracked={Boolean(trackedSubjectId || tracking.trackedSubjectMap.get(trackingKey))}
        label="Traccia IP"
        busy={tracking.trackingBusyKey === trackingKey}
        onClick={() =>
          void tracking.handleTrack(trackingKey, {
            entity_type: "ip",
            value: ipAddress,
            label: peerLabel && peerLabel !== ipAddress ? peerLabel : null,
          })
        }
      />
    </>
  );
}

type NetworkDeviceTrafficSectionProps = {
  selectedDevice: NetworkDevice;
  tracking: NetworkDeviceTracking;
};

function NetworkDeviceTrafficEvents({ selectedDevice, tracking }: NetworkDeviceTrafficSectionProps) {
  return (
    <div>
      <p className="label-caption">Ultimi eventi traffico</p>
      <div className="mt-3 space-y-3">
        {selectedDevice.traffic_summary?.recent_events.length ? (
          selectedDevice.traffic_summary.recent_events.map((event) => {
            const eventType = formatEventType(event.event_type);
            return (
            <div key={event.id} className="rounded-lg border border-gray-100 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#F3F8F1] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1D4E35]">
                    {eventType.context}
                  </span>
                  <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${eventType.actionTone}`}>
                    {eventType.action}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <span>{event.protocol || "n/d"}</span>
                  <span>{new Date(event.observed_at).toLocaleString("it-IT")}</span>
                </div>
              </div>
              <p className="mt-2 text-xs text-gray-500">
                {formatTrafficEndpoint(event.src_ip, event.peer_ip, event.peer_label)}
                {" → "}
                {formatTrafficEndpoint(event.dst_ip, event.peer_ip, event.peer_label)}
                {" · "}In {formatBytes(event.bytes_in)} · Out {formatBytes(event.bytes_out)}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {event.peer_ip ? (
                  <TrafficIpActions
                    ipAddress={event.peer_ip}
                    peerLabel={event.peer_label}
                    trackedSubjectId={event.tracked_peer_ip_subject_id}
                    tracking={tracking}
                  />
                ) : null}
                {event.peer_label ? (
                  <NetworkTrackToggle
                    compact
                    tracked={Boolean(event.tracked_peer_label_subject_id || tracking.trackedSubjectMap.get(buildNetworkTrackingKey("domain", event.peer_label)))}
                    label="Traccia dominio"
                    busy={tracking.trackingBusyKey === buildNetworkTrackingKey("domain", event.peer_label)}
                    onClick={() =>
                      void tracking.handleTrack(buildNetworkTrackingKey("domain", event.peer_label!), {
                        entity_type: "domain",
                        value: event.peer_label!,
                      })
                    }
                  />
                ) : null}
              </div>
            </div>
          )})
        ) : (
          <p className="text-sm text-gray-500">Nessun evento Sophos correlato al dispositivo.</p>
        )}
      </div>
    </div>
  );
}

export function NetworkDeviceTrafficPanel({ selectedDevice, tracking }: NetworkDeviceTrafficSectionProps) {
  return (
    <article className="panel-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="section-title">Traffico osservato</p>
          <p className="section-copy">
            Sintesi dagli eventi Sophos delle ultime {selectedDevice.traffic_summary?.window_hours ?? 24} ore per il dispositivo.
          </p>
        </div>
        <div className="text-right text-xs text-gray-500">
          Ultimo evento{" "}
          {selectedDevice.traffic_summary?.last_observed_at
            ? new Date(selectedDevice.traffic_summary.last_observed_at).toLocaleString("it-IT")
            : "n/d"}
        </div>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        <TrafficStatCard
          className="rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-4"
          label="Traffico in ingresso"
          value={formatBytes(selectedDevice.traffic_summary?.bytes_in ?? 0)}
          caption="Dati ricevuti dal dispositivo."
        />
        <TrafficStatCard
          className="rounded-2xl border border-sky-100 bg-sky-50/70 px-4 py-4"
          label="Traffico in uscita"
          value={formatBytes(selectedDevice.traffic_summary?.bytes_out ?? 0)}
          caption="Dati inviati dal dispositivo."
        />
        <TrafficStatCard
          className="rounded-2xl border border-gray-200 bg-gray-50 px-4 py-4"
          label="Eventi consentiti"
          value={selectedDevice.traffic_summary?.allowed_events ?? 0}
          caption="Connessioni o eventi marcati come allowed."
        />
        <TrafficStatCard
          className="rounded-2xl border border-amber-100 bg-amber-50/70 px-4 py-4"
          label="Eventi bloccati"
          value={selectedDevice.traffic_summary?.blocked_events ?? 0}
          caption={<>Denied, blocked o drop. Totale eventi: {selectedDevice.traffic_summary?.total_events ?? 0}</>}
        />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
        <div>
          <p className="label-caption">Peer principali</p>
          <div className="mt-3 space-y-3">
            {selectedDevice.traffic_summary?.top_peers.length ? (
              selectedDevice.traffic_summary.top_peers.map((peer) => (
                <div key={peer.ip_address} className="rounded-lg border border-gray-100 px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {peer.label && peer.label !== peer.ip_address ? `${peer.ip_address} · ${peer.label}` : peer.ip_address}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <TrafficIpActions ipAddress={peer.ip_address} peerLabel={peer.label} trackedSubjectId={peer.tracked_subject_id} tracking={tracking} />
                      <p className="text-xs text-gray-500">{peer.events_count} eventi</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-gray-500">
                    <span>In: {formatBytes(peer.bytes_in)}</span>
                    <span>Out: {formatBytes(peer.bytes_out)}</span>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">Nessun peer osservato per il dispositivo nel periodo selezionato.</p>
            )}
          </div>
        </div>
        <NetworkDeviceTrafficEvents selectedDevice={selectedDevice} tracking={tracking} />
      </div>
    </article>
  );
}
