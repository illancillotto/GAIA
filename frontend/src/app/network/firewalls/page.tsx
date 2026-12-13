"use client";

import { useMemo } from "react";

import { FirewallEventsPanel, parseEventDetails } from "@/components/network/firewall-event-list";
import { NetworkModulePage } from "@/components/network/network-module-page";
import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import {
  LOG_COVERAGE_WINDOW_HOURS,
  type NetworkFirewallsData,
  useNetworkFirewallsData,
} from "@/components/network/use-network-firewalls-data";
import { EmptyState } from "@/components/ui/empty-state";
import { RefreshIcon, ServerIcon } from "@/components/ui/icons";
import { pollNetworkFirewallMetrics } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { NetworkFirewallEvent, NetworkFirewallMetric } from "@/types/api";


const METRIC_LABELS: Record<string, string> = {
  if_number: "Interfacce",
  sys_uptime_ticks: "Uptime",
  sys_descr: "Descrizione SNMP",
  sys_name: "Nome sistema",
};

function getCoverageTone(status: "ok" | "missing" | "observed") {
  if (status === "ok") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "missing") {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }
  return "border-amber-200 bg-amber-50 text-amber-800";
}


function createFirewallActions(data: NetworkFirewallsData, token: string) {
  async function handlePoll() {
    if (data.selectedFirewallId === null) {
      return;
    }
    data.setIsPolling(true);
    try {
      await pollNetworkFirewallMetrics(token, data.selectedFirewallId);
      await data.loadDetails(data.selectedFirewallId, data.severityFilter);
    } catch (error) {
      data.setLoadError(errorMessageOr(error, "Errore durante il polling SNMP"));
    } finally {
      data.setIsPolling(false);
    }
  }

  return {
    handlePoll,
  };
}

function useFirewallEventViews(metrics: NetworkFirewallMetric[], events: NetworkFirewallEvent[], eventSearch: string) {
  const latestMetricByKey = useMemo(() => {
    const map = new Map<string, NetworkFirewallMetric>();
    for (const metric of metrics) {
      if (!map.has(metric.metric_key)) {
        map.set(metric.metric_key, metric);
      }
    }
    return Array.from(map.values());
  }, [metrics]);

  const filteredEvents = useMemo(() => {
    const normalizedSearch = eventSearch.trim().toLowerCase();
    if (!normalizedSearch) {
      return events;
    }

    return events.filter((event) => {
      const details = parseEventDetails(event);
      const haystack = [
        event.event_type,
        event.message,
        event.src_ip,
        event.dst_ip,
        event.src_device_label,
        event.dst_device_label,
        event.protocol,
        event.severity,
        details.ruleName,
        details.domain,
        details.url,
        details.srcZone,
        details.dstZone,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });
  }, [eventSearch, events]);

  return {
    latestMetricByKey,
    filteredEvents,
  };
}

function FirewallApplianceList({
  firewalls,
  selectedFirewallId,
  setSelectedFirewallId,
}: Pick<NetworkFirewallsData, "firewalls" | "selectedFirewallId" | "setSelectedFirewallId">) {
  return (
    <article className="panel-card">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="section-title">Appliance</p>
          <p className="section-copy">Firewall registrati dal collector Sophos.</p>
        </div>
      </div>

      {firewalls.length === 0 ? (
        <EmptyState
          icon={ServerIcon}
          title="Nessun firewall disponibile"
          description="Avvia prima i collector Sophos oppure collega l’XGS87."
        />
      ) : (
        <div className="space-y-3">
          {firewalls.map((firewall) => (
            <button
              key={firewall.id}
              type="button"
              onClick={() => setSelectedFirewallId(firewall.id)}
              className={`w-full rounded-lg border px-4 py-3 text-left transition ${
                firewall.id === selectedFirewallId ? "border-[#1D4E35] bg-[#F3F8F1]" : "border-gray-100 hover:bg-gray-50"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">{firewall.name}</p>
                  <p className="mt-1 text-xs text-gray-500">{firewall.management_ip || "IP gestione n/d"}</p>
                </div>
                <NetworkStatusBadge status={firewall.status} />
              </div>
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function FirewallLogCoveragePanel({ logCoverage }: Pick<NetworkFirewallsData, "logCoverage">) {
  return (
    <article className="panel-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="section-title">Coverage log Sophos</p>
          <p className="section-copy">
            Verifica automatica delle famiglie attese nelle ultime {logCoverage?.window_hours ?? LOG_COVERAGE_WINDOW_HOURS} ore.
          </p>
        </div>
        <div className="text-right text-xs text-gray-500">
          <p>{logCoverage?.total_events ?? 0} eventi osservati</p>
          <p>{logCoverage ? new Date(logCoverage.generated_at).toLocaleString("it-IT") : "—"}</p>
        </div>
      </div>

      {logCoverage ? (
        <>
          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            {logCoverage.expected_families.map((family) => (
              <div key={family.family_key} className={`rounded-2xl border px-4 py-4 ${getCoverageTone(family.status)}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] opacity-70">{family.label}</p>
                    <p className="mt-2 text-2xl font-semibold">{family.observed_count}</p>
                  </div>
                  <span className="rounded-full bg-white/70 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide">
                    {family.status === "ok" ? "Ok" : "Missing"}
                  </span>
                </div>
                <p className="mt-2 text-xs opacity-80">
                  {family.last_observed_at ? new Date(family.last_observed_at).toLocaleString("it-IT") : "Nessun evento nella finestra"}
                </p>
                {family.examples.length > 0 ? <p className="mt-2 text-xs opacity-80">{family.examples.join(" · ")}</p> : null}
              </div>
            ))}
          </div>

          <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="rounded-2xl border border-gray-100 bg-white px-4 py-4">
              <p className="text-sm font-semibold text-gray-900">Verifica attesa</p>
              <p className="mt-1 text-sm text-gray-600">
                {logCoverage.missing_expected_families.length === 0
                  ? "Tutte le famiglie attese stanno arrivando dal Sophos."
                  : `Mancano: ${logCoverage.missing_expected_families.join(", ")}.`}
              </p>
              {logCoverage.additional_families.length > 0 ? (
                <p className="mt-3 text-xs text-gray-500">
                  Altre famiglie osservate:{" "}
                  {logCoverage.additional_families
                    .slice(0, 4)
                    .map((item) => `${item.label} (${item.observed_count})`)
                    .join(" · ")}
                </p>
              ) : null}
            </div>
            <div className="rounded-2xl border border-gray-100 bg-white px-4 py-4">
              <p className="text-sm font-semibold text-gray-900">Top eventi recenti</p>
              <div className="mt-3 space-y-2">
                {logCoverage.top_event_types.length > 0 ? (
                  logCoverage.top_event_types.map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-3 text-sm">
                      <span className="truncate text-gray-600">{item.label}</span>
                      <span className="font-medium text-gray-900">{item.count}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-gray-500">Nessun evento nella finestra.</p>
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <p className="mt-4 text-sm text-gray-500">Coverage non disponibile.</p>
      )}
    </article>
  );
}

function FirewallsContent({ token }: { token: string }) {
  const data = useNetworkFirewallsData(token);
  const actions = createFirewallActions(data, token);

  const selectedFirewall = data.firewalls.find((item) => item.id === data.selectedFirewallId) ?? null;
  const views = useFirewallEventViews(data.metrics, data.events, data.eventSearch);

  return (
    <div className="page-stack">
      {data.loadError ? (
        <article className="panel-card">
          <p className="text-sm font-medium text-red-700">Telemetria firewall non disponibile</p>
          <p className="mt-2 text-sm text-gray-600">{data.loadError}</p>
        </article>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <FirewallApplianceList
          firewalls={data.firewalls}
          selectedFirewallId={data.selectedFirewallId}
          setSelectedFirewallId={data.setSelectedFirewallId}
        />

        <div className="page-stack">
          <article className="panel-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="section-title">{selectedFirewall?.name || "Dettaglio firewall"}</p>
                <p className="section-copy">
                  {selectedFirewall
                    ? `${selectedFirewall.management_ip || "IP n/d"} · ${selectedFirewall.model_name || selectedFirewall.vendor}`
                    : "Seleziona un firewall per visualizzare metriche ed eventi."}
                </p>
              </div>
              <button className="btn-primary" type="button" onClick={actions.handlePoll} disabled={data.selectedFirewallId === null || data.isPolling}>
                <RefreshIcon className="h-4 w-4" />
                {data.isPolling ? "Polling in corso" : "Poll SNMP"}
              </button>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {views.latestMetricByKey.map((metric) => (
                <div key={metric.metric_key} className="rounded-2xl border border-gray-100 bg-white px-4 py-4">
                  <p className="text-xs uppercase tracking-wide text-gray-400">{METRIC_LABELS[metric.metric_key] || metric.metric_key}</p>
                  <p className="mt-2 text-sm font-medium text-gray-900">
                    {metric.metric_text ?? metric.metric_value ?? "n/d"}{metric.unit ? ` ${metric.unit}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">{new Date(metric.observed_at).toLocaleString("it-IT")}</p>
                </div>
              ))}
            </div>
          </article>

          <FirewallLogCoveragePanel logCoverage={data.logCoverage} />

          <FirewallEventsPanel
            eventSearch={data.eventSearch}
            setEventSearch={data.setEventSearch}
            severityFilter={data.severityFilter}
            setSeverityFilter={data.setSeverityFilter}
            trackingError={data.trackingError}
            filteredEvents={views.filteredEvents}
            tracking={data}
          />
        </div>
      </div>
    </div>
  );
}

export default function NetworkFirewallsPage() {
  return (
    <NetworkModulePage
      title="Firewall"
      description="Telemetria Sophos XGS: appliance registrate, metriche SNMP ed eventi syslog correlati."
      breadcrumb="Firewall"
    >
      {({ token }) => <FirewallsContent token={token} />}
    </NetworkModulePage>
  );
}
