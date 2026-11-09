"use client";

import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ShieldIcon } from "@/components/ui/icons";
import type { NetworkTrackedSubject } from "@/types/api";

import type { VpnBypassState } from "./use-vpn-bypass-data";
import {
  describeDestination,
  formatEventLabel,
  formatEventTypeParts,
  formatIpWithMacHistory,
  subjectAddressLabel,
  subjectMacLabel,
  tagLabel,
  tagTone,
} from "./vpn-bypass-helpers";
import { RiskCounterGrid, WikiAssistantLink } from "./vpn-bypass-panels";

type TrackingModalProps = Pick<VpnBypassState, "setTrackingModalSubject"> & {
  trackingModalSubject: NetworkTrackedSubject;
};

function TrackingModalBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-[24px] border border-[#E6F0EA] bg-[#FBFCFB] p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">{title}</p>
      {children}
    </div>
  );
}

function TrackingRecentEvents({ trackingModalSubject }: { trackingModalSubject: NetworkTrackedSubject }) {
  return (
    <section className="space-y-4">
      <TrackingModalBox title="Eventi recenti">
        <div className="mt-3 space-y-3">
          {(trackingModalSubject.activity_summary?.recent_events ?? []).length === 0 ? (
            <EmptyState icon={ShieldIcon} title="Nessun evento recente" description="Non ci sono eventi recenti disponibili per questo soggetto." />
          ) : (
            // Invariante: questo ramo esiste solo se recent_events e non vuoto, quindi activity_summary e valorizzato.
            trackingModalSubject.activity_summary!.recent_events.map((event) => {
              const parts = formatEventTypeParts(event.event_type);
              const destination = describeDestination(event);
              return (
              <div key={event.id} className="rounded-2xl border border-[#E6F0EA] bg-white px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="neutral">{parts.context}</Badge>
                      {parts.channel ? <Badge variant="neutral">{parts.channel}</Badge> : null}
                      {parts.action ? <Badge variant="info">{parts.action}</Badge> : null}
                    </div>
                    <p className="mt-2 text-sm font-medium text-gray-950">{formatEventLabel(event.event_type)}</p>
                    <p className="mt-1 text-xs text-gray-500">{new Date(event.observed_at).toLocaleString("it-IT")}</p>
                  </div>
                  <Badge variant={event.detection_tags.some((tag) => tag === "vpn_suspected" || tag === "proxy_suspected" || tag === "tor_suspected") ? "danger" : "warning"}>
                    {event.protocol || "Evento"}
                  </Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {event.detection_tags.map((tag) => (
                    <Badge key={`${event.id}-${tag}`} variant={tagTone(tag)}>{tagLabel(tag)}</Badge>
                  ))}
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-[#EEF3EF] bg-[#FAFCFA] px-3 py-2">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Sorgente</p>
                    <p className="mt-1 text-sm text-gray-950">{event.src_device_label || event.src_ip || "n/d"}</p>
                  </div>
                  <div className="rounded-xl border border-[#EEF3EF] bg-[#FAFCFA] px-3 py-2">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">Destinazione</p>
                    <p className="mt-1 text-sm font-medium text-gray-950">{destination.title}</p>
                    <p className="mt-1 text-xs text-gray-500">{destination.subtitle}</p>
                  </div>
                </div>
              </div>
            )})
          )}
        </div>
      </TrackingModalBox>
    </section>
  );
}

export function VpnBypassTrackingModal({ trackingModalSubject, setTrackingModalSubject }: TrackingModalProps) {
  const trackingModalMacLabel = subjectMacLabel(trackingModalSubject);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={() => setTrackingModalSubject(null)}>
      <div
        className="max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-[32px] border border-[#DCE7DF] bg-white shadow-[0_30px_80px_rgba(15,23,42,0.24)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E6F0EA] bg-[radial-gradient(circle_at_top_left,#F6FBF7_0%,#FFFFFF_65%)] px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Tracking rapido</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-gray-950">{trackingModalSubject.resolved_label}</h2>
            <p className="mt-1 break-all font-mono text-sm text-gray-500">
              {subjectAddressLabel(trackingModalSubject)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge variant="neutral">{trackingModalSubject.entity_type.toUpperCase()}</Badge>
              {trackingModalSubject.device_id !== null
                ? <Badge variant="success">Tracked</Badge>
                : <Badge variant="warning">Untracked</Badge>}
              <Badge variant="danger">{trackingModalSubject.activity_summary?.suspicious_events ?? 0} segnali</Badge>
            </div>
            {trackingModalMacLabel ? <p className="mt-3 break-all font-mono text-sm text-gray-600">MAC: {trackingModalMacLabel}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <WikiAssistantLink />
            <button type="button" className="rounded-full border border-[#D9E8DE] bg-white px-4 py-2 text-sm font-medium text-gray-700" onClick={() => setTrackingModalSubject(null)}>
              Chiudi
            </button>
          </div>
        </div>

        <div className="max-h-[calc(90vh-110px)] overflow-y-auto px-6 py-5">
          <RiskCounterGrid
            subject={trackingModalSubject}
            className="grid gap-4 md:grid-cols-4"
            tileClassName="rounded-2xl border border-[#E6F0EA] bg-[#FAFCFA] px-4 py-4"
            valueClassName="mt-2 text-xl font-semibold text-gray-950"
          />

          <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_360px]">
            <TrackingRecentEvents trackingModalSubject={trackingModalSubject} />

            <aside className="space-y-4">
              <TrackingModalBox title="Tags principali">
                <div className="mt-3 flex flex-wrap gap-2">
                  {(trackingModalSubject.activity_summary?.top_detection_tags ?? []).length === 0 ? (
                    <p className="text-sm text-gray-500">Nessun tag disponibile.</p>
                  ) : (
                    // Invariante: questo ramo esiste solo se top_detection_tags e non vuoto, quindi activity_summary e valorizzato.
                    trackingModalSubject.activity_summary!.top_detection_tags.map((tag) => (
                      <Badge key={`top-${trackingModalSubject.id}-${tag}`} variant={tagTone(tag)}>{tagLabel(tag)}</Badge>
                    ))
                  )}
                </div>
              </TrackingModalBox>
              <TrackingModalBox title="Storico rete">
                <div className="mt-3 space-y-2">
                  {trackingModalSubject.scan_history.length === 0 ? (
                    <p className="text-sm text-gray-500">Nessuno snapshot rete disponibile.</p>
                  ) : (
                    trackingModalSubject.scan_history.map((item) => (
                      <div key={`${trackingModalSubject.id}-${item.scan_id}-${item.observed_at}`} className="rounded-xl border border-[#EEF3EF] bg-white px-3 py-2">
                        <p className="text-sm font-medium text-gray-950">{formatIpWithMacHistory(item.ip_address, trackingModalSubject.scan_history)}</p>
                        <p className="mt-1 text-xs text-gray-500">{new Date(item.observed_at).toLocaleString("it-IT")} · {item.status}</p>
                      </div>
                    ))
                  )}
                </div>
              </TrackingModalBox>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
