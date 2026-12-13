"use client";

import {
  OperazioniCollectionHero,
  OperazioniCollectionPanel,
  OperazioniHeroNotice,
  OperazioniMetricStrip,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { MetricCard } from "@/components/ui/metric-card";
import { ServerIcon } from "@/components/ui/icons";

import { StorageStatusPanel, type StorageUsageVariant } from "./storage-status-panel";
import { useStorageData } from "./use-storage-data";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function StorageContent() {
  const storage = useStorageData();

  const percentageUsed = storage.metric?.percentage_used ?? 0;
  const usedLabel = formatBytes(storage.metric?.total_bytes_used ?? 0);
  const quotaLabel = formatBytes(storage.metric?.quota_bytes ?? 0);
  const usageVariant: StorageUsageVariant = percentageUsed >= 95 ? "danger" : percentageUsed >= 70 ? "warning" : "success";

  return (
    <div className="page-stack">
      <OperazioniCollectionHero
        eyebrow="Attachment quota"
        icon={<ServerIcon className="h-3.5 w-3.5" />}
        title="Monitoraggio storage allegati, soglie attive e spazio residuo del modulo."
        description="La pagina espone l'ultimo campionamento disponibile e consente di forzare un nuovo ricalcolo della quota senza uscire dal modulo."
      >
        {storage.loadError ? (
          <OperazioniHeroNotice title="Caricamento non riuscito" description={storage.loadError} tone="danger" />
        ) : (
          <OperazioniHeroNotice
            title="Ultimo campionamento"
            description={
              storage.metric?.measured_at
                ? `Rilevato il ${new Date(storage.metric.measured_at).toLocaleString("it-IT")}.`
                : "Nessun campionamento disponibile, verra generato al primo accesso."
            }
          />
        )}
        <div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500">Azione rapida</p>
          <button type="button" className="btn-secondary mt-3" onClick={() => void storage.handleRecalculate()} disabled={storage.isRefreshing}>
            {storage.isRefreshing ? "Ricalcolo in corso..." : "Ricalcola quota"}
          </button>
        </div>
      </OperazioniCollectionHero>

      <OperazioniMetricStrip>
        <MetricCard label="Spazio utilizzato" value={usedLabel} sub="Occupazione attuale allegati" />
        <MetricCard label="Quota totale" value={quotaLabel} sub="Capienza configurata" />
        <MetricCard label="Percentuale" value={`${percentageUsed.toFixed(1)}%`} sub="Quota consumata" variant={usageVariant} />
        <MetricCard
          label="Alert attivi"
          value={storage.alerts.length}
          sub="Soglie attualmente superate"
          variant={storage.alerts.length > 0 ? "warning" : "default"}
        />
      </OperazioniMetricStrip>

      <StorageStatusPanel
        isLoading={storage.isLoading}
        alertCount={storage.alerts.length}
        percentageUsed={percentageUsed}
        usageVariant={usageVariant}
        usedLabel={usedLabel}
        quotaLabel={quotaLabel}
      />

      <OperazioniCollectionPanel
        title="Soglie alert"
        description="Soglie operative del modulo e stato corrente in base ai dati rilevati."
        count={3}
      >
        <div className="space-y-3">
          {[
            { level: "70%", label: "Warning", tone: "bg-amber-50 text-amber-700" },
            { level: "85%", label: "Warning alto", tone: "bg-orange-50 text-orange-700" },
            { level: "95%", label: "Critico", tone: "bg-rose-50 text-rose-700" },
          ].map((threshold) => (
            <div key={threshold.level} className="flex items-center justify-between rounded-lg border border-gray-100 px-4 py-3">
              <div className="flex items-center gap-3">
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${threshold.tone}`}>{threshold.level}</span>
                <span className="text-sm font-medium text-gray-900">{threshold.label}</span>
              </div>
              <span className="text-sm text-gray-500">
                {storage.alerts.some((alert) => `${alert.threshold}%` === threshold.level) ? "Superata" : "Non superata"}
              </span>
            </div>
          ))}
        </div>
      </OperazioniCollectionPanel>
    </div>
  );
}

export default function StoragePage() {
  return (
    <OperazioniModulePage
      title="Storage allegati"
      description="Quota storage allegati e alert sulle soglie."
      breadcrumb="Monitoraggio"
    >
      {() => <StorageContent />}
    </OperazioniModulePage>
  );
}
