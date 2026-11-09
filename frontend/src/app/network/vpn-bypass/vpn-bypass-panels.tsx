"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertTriangleIcon, ShieldIcon } from "@/components/ui/icons";
import type { NetworkTrackedSubject } from "@/types/api";

import { ArpTimelineCard } from "./arp-timeline-card";
import type { VpnBypassState, VpnBypassViews } from "./use-vpn-bypass-data";
import {
  formatEventLabel,
  isBypassSignalTag,
  KPI_CARD_FIELDS,
  kpiClassName,
  NETWORK_TRACKING_WIKI_HREF,
  RISK_OPTIONS,
  subjectAddressLabel,
  subjectMacLabel,
  subjectRiskCounters,
  suspiciousCountForRisk,
  tagLabel,
  tagTone,
} from "./vpn-bypass-helpers";

type HeroProps = Pick<VpnBypassState, "summary" | "watchlist" | "riskFilter" | "trackingScope">
  & Pick<VpnBypassViews, "openBypassAlerts" | "suspiciousArpTimeline" | "detectRules" | "allowRules" | "topSuspiciousSubject">;

type SubjectsColumnProps = Pick<VpnBypassState, "riskFilter" | "trackingScope" | "setTrackingModalSubject">
  & Pick<
    VpnBypassViews,
    "suspiciousSubjects" | "trackedSuspiciousSubjects" | "untrackedSuspiciousSubjects" | "topSuspiciousSubject" | "suspiciousArpTimeline"
  >;

type SubjectGroupProps = Pick<VpnBypassState, "riskFilter" | "setTrackingModalSubject"> & {
  groupSubjects: NetworkTrackedSubject[];
  groupCopy: (typeof SUBJECT_GROUP_COPY)[keyof typeof SUBJECT_GROUP_COPY];
};

type AlertsPanelProps = Pick<VpnBypassViews, "openBypassAlerts" | "subjectByDeviceId">;

// Testi e classi dei due gruppi di target: stesso markup, cambiano solo questi dati.
const SUBJECT_GROUP_COPY = {
  tracked: {
    title: "Tracked Device",
    copy: "Device noti o monitorati con segnali di bypass.",
    headerClassName: "flex items-center justify-between gap-3 rounded-2xl border border-[#D9E8DE] bg-[#F8FBF8] px-4 py-3",
    titleClassName: "text-xs font-semibold uppercase tracking-[0.16em] text-[#1D4E35]",
    countClassName: "rounded-full bg-[#E8F3EC] px-2.5 py-1 text-xs font-medium text-[#1D4E35]",
  },
  untracked: {
    title: "Target Esterni / Untracked",
    copy: "IP, domini o URL sospetti non ancora agganciati a un device tracciato.",
    headerClassName: "flex items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-[#FBFBFC] px-4 py-3",
    titleClassName: "text-xs font-semibold uppercase tracking-[0.16em] text-slate-600",
    countClassName: "rounded-full bg-[#EEF1F4] px-2.5 py-1 text-xs font-medium text-slate-600",
  },
} as const;

export function WikiAssistantLink() {
  return (
    <Link href={NETWORK_TRACKING_WIKI_HREF} className="rounded-full border border-[#D9E8DE] bg-[#F7FAF7] px-4 py-2 text-sm font-medium text-[#1D4E35]">
      Apri assistente Wiki
    </Link>
  );
}

export function RiskCounterGrid({
  subject,
  className,
  tileClassName,
  valueClassName,
}: {
  subject: NetworkTrackedSubject;
  className: string;
  tileClassName: string;
  valueClassName: string;
}) {
  return (
    <div className={className}>
      {subjectRiskCounters(subject).map((counter) => (
        <div key={counter.label} className={tileClassName}>
          <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">{counter.label}</p>
          <p className={valueClassName}>{counter.value}</p>
        </div>
      ))}
    </div>
  );
}

function FocusTile({ title, value, copy }: { title: string; value: ReactNode; copy: ReactNode }) {
  return (
    <div className="rounded-[24px] border border-[#E4ECE6] bg-white/90 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">{title}</p>
      <p className="mt-2 text-lg font-semibold text-gray-950">{value}</p>
      <p className="mt-1 text-sm text-gray-600">{copy}</p>
    </div>
  );
}

function TargetSummaryTile({ label, valueClassName, value }: { label: string; valueClassName: string; value: ReactNode }) {
  return (
    <div className="rounded-2xl border border-[#E6F0EA] bg-[#FAFCFA] px-4 py-3">
      <p className="text-[11px] uppercase tracking-[0.14em] text-gray-400">{label}</p>
      <p className={valueClassName}>{value}</p>
    </div>
  );
}

export function VpnBypassHero({
  summary,
  watchlist,
  riskFilter,
  trackingScope,
  openBypassAlerts,
  suspiciousArpTimeline,
  detectRules,
  allowRules,
  topSuspiciousSubject,
}: HeroProps) {
  const kpiCards = [
    ...KPI_CARD_FIELDS.map(({ label, field, tone, note }) => ({ label, value: summary?.[field] ?? 0, tone, note })),
    {
      label: "Regole watchlist",
      value: summary?.watchlist_rules ?? watchlist.length,
      tone: "text-emerald-700 bg-emerald-50 border-emerald-100",
      note: "detection + whitelist attive",
    },
  ];
  return (
    <article className="overflow-hidden rounded-[30px] border border-[#DCE7DF] bg-[radial-gradient(circle_at_top_left,#F6FBF7_0%,#FFFFFF_46%,#FBFCF9_100%)] shadow-[0_24px_60px_rgba(15,23,42,0.06)]">
      <div className="grid gap-6 p-6 xl:grid-cols-[1.05fr_0.95fr] xl:p-7">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">VPN / Proxy Bypass</p>
          <p className="mt-3 max-w-2xl text-3xl font-semibold tracking-[-0.03em] text-gray-950">
            Segnali operativi di tentativi di aggiramento dei blocchi.
          </p>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-gray-600">
            La vista usa eventi Sophos e watchlist interne per evidenziare traffico compatibile con VPN, proxy, Tor o DNS cifrato.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Badge variant="danger">{openBypassAlerts.length} alert aperti</Badge>
            <Badge variant="warning">{suspiciousArpTimeline.length} anomalie ARP</Badge>
            <Badge variant="info">{detectRules.length} regole detect</Badge>
            <Badge variant="success">{allowRules.length} whitelist</Badge>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/network/alerts" className="rounded-full border border-[#D9E8DE] bg-white px-4 py-2 text-sm font-medium text-[#1D4E35] shadow-sm">
              Apri coda alert
            </Link>
            <WikiAssistantLink />
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <FocusTile
              title="Focus attuale"
              value={riskFilter === "" ? "Tutti i segnali" : `Filtro ${RISK_OPTIONS.find((item) => item.value === riskFilter)?.label ?? riskFilter}`}
              copy="La console mostra il sottoinsieme operativo che stai triaggiando."
            />
            <FocusTile
              title="Target prioritario"
              value={topSuspiciousSubject?.resolved_label ?? "Nessuno"}
              copy={topSuspiciousSubject ? `${suspiciousCountForRisk(topSuspiciousSubject, riskFilter)} segnali nella finestra corrente` : "Nessun soggetto sopra soglia"}
            />
            <FocusTile
              title="Vista target"
              value={trackingScope === "all" ? "Tracked + untracked" : trackingScope === "tracked" ? "Solo tracked" : "Solo untracked"}
              copy="Separazione utile per distinguere device interni e indicatori esterni."
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {kpiCards.map((card) => (
            <div key={card.label} className={`rounded-[22px] border px-4 py-4 transition-colors ${kpiClassName(card.tone, card.value)}`}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-75">{card.label}</p>
                {card.value > 0 ? <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-600">attivo</span> : null}
              </div>
              <p className="mt-2 text-2xl font-semibold text-gray-950">{card.value}</p>
              <p className="mt-1 text-xs text-gray-500">{card.note}</p>
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}

function SuspiciousSubjectGroup({
  groupSubjects,
  groupCopy,
  riskFilter,
  setTrackingModalSubject,
}: SubjectGroupProps) {
  function renderSuspiciousSubjectCard(subject: NetworkTrackedSubject) {
    const recentEvents = subject.activity_summary?.recent_events ?? [];
    const macLabel = subjectMacLabel(subject);
    return (
      <article key={subject.id} className="rounded-[28px] border border-[#E4ECE6] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="neutral">{subject.entity_type.toUpperCase()}</Badge>
              {subject.device_id !== null
                ? <Badge variant="success">Tracked device</Badge>
                : <Badge variant="neutral">Untracked</Badge>}
              <Badge variant="danger">{suspiciousCountForRisk(subject, riskFilter)} segnali</Badge>
            </div>
            <p className="mt-3 text-xl font-semibold text-gray-950">{subject.resolved_label}</p>
            <p className="mt-1 break-all font-mono text-sm text-gray-500">
              {subjectAddressLabel(subject)}
            </p>
            {macLabel ? <p className="mt-1 break-all font-mono text-xs text-gray-500">MAC {macLabel}</p> : null}
          </div>
          <button
            type="button"
            className="rounded-full border border-[#D9E8DE] bg-[#F7FAF7] px-3 py-1.5 text-xs font-medium text-[#1D4E35]"
            onClick={() => setTrackingModalSubject(subject)}
          >
            Apri tracking
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {(subject.activity_summary?.top_detection_tags ?? []).map((tag) => (
            <Badge key={`${subject.id}-${tag}`} variant={tagTone(tag)}>{tagLabel(tag)}</Badge>
          ))}
        </div>
        {recentEvents.length > 0 ? (
          <div className="mt-4 rounded-2xl border border-[#E6F0EA] bg-[#FAFCFA] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">Ultimo segnale</p>
            <p className="mt-2 text-sm font-medium text-gray-950">{formatEventLabel(recentEvents[0].event_type)}</p>
            <p className="mt-1 text-xs text-gray-500">{new Date(recentEvents[0].observed_at).toLocaleString("it-IT")}</p>
          </div>
        ) : null}
        <RiskCounterGrid
          subject={subject}
          className="mt-4 grid gap-3 md:grid-cols-4"
          tileClassName="rounded-2xl border border-[#E6F0EA] bg-[#FAFCFA] px-3 py-3 text-sm"
          valueClassName="mt-2 font-semibold text-gray-950"
        />
      </article>
    );
  }

  return (
    <section className="space-y-4">
      <div className={groupCopy.headerClassName}>
        <div>
          <p className={groupCopy.titleClassName}>{groupCopy.title}</p>
          <p className="mt-1 text-sm text-gray-600">{groupCopy.copy}</p>
        </div>
        <span className={groupCopy.countClassName}>{groupSubjects.length}</span>
      </div>
      {groupSubjects.map(renderSuspiciousSubjectCard)}
    </section>
  );
}

export function VpnBypassSubjectsColumn({
  riskFilter,
  trackingScope,
  setTrackingModalSubject,
  suspiciousSubjects,
  trackedSuspiciousSubjects,
  untrackedSuspiciousSubjects,
  topSuspiciousSubject,
  suspiciousArpTimeline,
}: SubjectsColumnProps) {
  return (
    <section className="space-y-4">
      <article className="panel-card">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="section-title">Target sospetti</p>
            <p className="section-copy">Solo soggetti con segnali di bypass nella finestra operativa.</p>
          </div>
          <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700">{suspiciousSubjects.length}</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <TargetSummaryTile label="Tracked" valueClassName="mt-2 text-xl font-semibold text-gray-950" value={trackedSuspiciousSubjects.length} />
          <TargetSummaryTile label="Untracked" valueClassName="mt-2 text-xl font-semibold text-gray-950" value={untrackedSuspiciousSubjects.length} />
          <TargetSummaryTile label="Top target" valueClassName="mt-2 truncate text-sm font-semibold text-gray-950" value={topSuspiciousSubject?.resolved_label ?? "Nessuno"} />
        </div>
      </article>
      {suspiciousSubjects.length === 0 ? (
        <EmptyState icon={ShieldIcon} title="Nessun target sospetto" description="Non ci sono soggetti con i filtri correnti." />
      ) : (
        <div className="space-y-5">
          {(trackingScope === "all" || trackingScope === "tracked") && trackedSuspiciousSubjects.length > 0 ? (
            <SuspiciousSubjectGroup
              groupSubjects={trackedSuspiciousSubjects}
              groupCopy={SUBJECT_GROUP_COPY.tracked}
              riskFilter={riskFilter}
              setTrackingModalSubject={setTrackingModalSubject}
            />
          ) : null}
          {(trackingScope === "all" || trackingScope === "untracked") && untrackedSuspiciousSubjects.length > 0 ? (
            <SuspiciousSubjectGroup
              groupSubjects={untrackedSuspiciousSubjects}
              groupCopy={SUBJECT_GROUP_COPY.untracked}
              riskFilter={riskFilter}
              setTrackingModalSubject={setTrackingModalSubject}
            />
          ) : null}
          {trackingScope === "tracked" && trackedSuspiciousSubjects.length === 0 ? (
            <EmptyState icon={ShieldIcon} title="Nessun tracked sospetto" description="Non ci sono device tracciati con i filtri correnti." />
          ) : null}
          {trackingScope === "untracked" && untrackedSuspiciousSubjects.length === 0 ? (
            <EmptyState icon={ShieldIcon} title="Nessun untracked sospetto" description="Non ci sono target esterni o non agganciati con i filtri correnti." />
          ) : null}
        </div>
      )}

      <article className="panel-card">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="section-title">Timeline ARP</p>
            <p className="section-copy">Storico persistito per IP/MAC con segnali di churn, ricomparse rapide e possibili spoofing.</p>
          </div>
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">{suspiciousArpTimeline.length}</span>
        </div>
        {suspiciousArpTimeline.length === 0 ? (
          <div className="mt-4">
            <EmptyState icon={ShieldIcon} title="Nessuna anomalia ARP" description="Nella finestra corrente non risultano pattern ARP sospetti." />
          </div>
        ) : (
          <div className="mt-4 grid gap-4">
            {suspiciousArpTimeline.map((item) => (
              <ArpTimelineCard key={item.scope_key} item={item} />
            ))}
          </div>
        )}
      </article>

    </section>
  );
}

export function VpnBypassAlertsPanel({ openBypassAlerts, subjectByDeviceId }: AlertsPanelProps) {
  return (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="section-title">Alert aperti</p>
          <p className="section-copy mt-1">Alert automatici generati quando l&apos;ingest vede segnali sospetti.</p>
        </div>
        <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700">{openBypassAlerts.length}</span>
      </div>
      <div className="mt-4 space-y-3">
        {openBypassAlerts.length === 0 ? (
          <EmptyState icon={AlertTriangleIcon} title="Nessun alert aperto" description="Nella finestra corrente non risultano casi aperti di bypass." />
        ) : (
          openBypassAlerts.map((alert) => (
            <div key={alert.id} className={`rounded-2xl border px-4 py-3 ${alert.alert_type === "ARP_IP_ROTATION_SUSPECTED" ? "border-red-200 bg-red-50/70" : "border-rose-200 bg-rose-50/70"}`}>
              <p className="text-sm font-medium text-rose-950">{alert.title}</p>
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-rose-700">{alert.alert_type}</p>
              <p className="mt-1 text-xs leading-5 text-rose-900">{alert.message || "Nessun dettaglio."}</p>
              {alert.alert_type === "VPN_BYPASS_TRANSIENT_DEVICE" && alert.device_id !== null ? (() => {
                const subject = subjectByDeviceId.get(alert.device_id);
                const recentBypassEvents = (subject?.activity_summary?.recent_events ?? [])
                  .filter((event) => event.detection_tags.some(isBypassSignalTag))
                  .slice(0, 3);
                const lastSeenAt = subject?.scan_history?.[0]?.observed_at;
                if (!subject) {
                  return null;
                }
                return (
                  <div className="mt-3 rounded-xl border border-rose-200/70 bg-white/70 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-rose-700">Timeline caso</p>
                    <div className="mt-2 space-y-2 text-xs text-rose-950">
                      <p>
                        <span className="font-medium">Target:</span> {subject.resolved_label}
                      </p>
                      {lastSeenAt ? (
                        <p>
                          <span className="font-medium">Ultimo seen in rete:</span> {new Date(lastSeenAt).toLocaleString("it-IT")}
                        </p>
                      ) : null}
                      {recentBypassEvents.map((event) => (
                        <div key={event.id} className="rounded-lg border border-rose-100 bg-rose-50/60 px-2.5 py-2">
                          <p className="font-medium">{new Date(event.observed_at).toLocaleString("it-IT")}</p>
                          <p className="mt-1">{event.event_type} {event.protocol ? `· ${event.protocol}` : ""}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {event.detection_tags.filter(isBypassSignalTag).map((tag) => (
                              <Badge key={`${event.id}-${tag}`} variant={tagTone(tag)}>{tagLabel(tag)}</Badge>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })() : null}
            </div>
          ))
        )}
      </div>
    </article>
  );
}
