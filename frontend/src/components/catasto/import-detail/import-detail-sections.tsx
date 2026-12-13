"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { AnomaliaStatusBadge } from "@/components/catasto/AnomaliaStatusBadge";
import { ImportStatusBadge } from "@/components/catasto/ImportStatusBadge";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { DocumentIcon, SearchIcon } from "@/components/ui/icons";
import type { CatAnomaliaListResponse, CatDistrettiExcelAnalysisItem, CatImportBatch } from "@/types/catasto";

import type { ImportDetailActions } from "./import-detail-actions";
import type { DistrettoCounter, ImportDetailState, useImportDetailSummary } from "./use-import-detail";

type DistrettoAnalysisOutcomeMeta = {
  label: string;
  description: string;
};

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function getDistrettiAnalysisOutcomeMeta(esito: string): DistrettoAnalysisOutcomeMeta {
  switch (esito) {
    case "ALREADY_ALIGNED":
      return {
        label: "Gia allineata",
        description: "La particella e stata trovata e il distretto presente in archivio coincide gia con quello del file.",
      };
    case "MATCHED":
      return {
        label: "Da aggiornare",
        description: "La particella e stata trovata, ma il distretto presente in archivio e diverso da quello del file.",
      };
    case "NOT_FOUND":
      return {
        label: "Particella non trovata",
        description: "Comune, sezione, foglio e particella sono validi nel file ma non esiste una particella corrente corrispondente in archivio.",
      };
    case "COMUNE_NOT_FOUND":
      return {
        label: "Comune non risolto",
        description: "Il valore del comune nel file non e stato ricondotto a un comune canonico del database.",
      };
    case "INVALID_ROW":
      return {
        label: "Campi obbligatori mancanti",
        description: "La riga Excel non contiene uno o piu campi necessari per il match della particella.",
      };
    case "DUPLICATE_CONFLICT":
      return {
        label: "Duplicati in conflitto",
        description: "Nel file ci sono piu righe per la stessa particella logica ma con distretti diversi.",
      };
    default:
      return {
        label: esito,
        description: esito,
      };
  }
}

export function PanelHeading({ title, description }: { title: string; description: ReactNode }) {
  return (
    <div>
      <p className="text-sm font-medium text-gray-900">{title}</p>
      <p className="mt-1 text-sm text-gray-500">{description}</p>
    </div>
  );
}

export function PanelEmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="mt-4">
      <EmptyState icon={SearchIcon} title={title} description={description} />
    </div>
  );
}

export function DetectedValuesBox({ label, values }: { label: string; values: string[] }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-4">
      <p className="text-xs uppercase tracking-wide text-gray-400">{label}</p>
      <p className="mt-2 text-sm text-gray-700">
        {values.length ? values.join(", ") : "—"}
      </p>
    </div>
  );
}

export function ImportBatchPanel({
  batch,
  actionBusy,
  exportBatchExcel,
  openBatchInGis,
}: {
  batch: CatImportBatch | null;
  actionBusy: ImportDetailState["actionBusy"];
  exportBatchExcel: ImportDetailActions["exportBatchExcel"];
  openBatchInGis: ImportDetailActions["openBatchInGis"];
}) {
  return (
    <article className="panel-card">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PanelHeading title="Batch import" description={batch?.filename ?? "Caricamento…"} />
        <div className="flex flex-wrap items-center gap-2">
          {batch?.tipo === "distretti_excel" ? (
            <>
              <button type="button" className="btn-secondary" disabled={actionBusy !== null} onClick={() => void exportBatchExcel("all")}>
                {actionBusy === "export" ? "Export…" : "Esporta Excel"}
              </button>
              <button type="button" className="btn-secondary" disabled={actionBusy !== null} onClick={() => void openBatchInGis()}>
                {actionBusy === "gis" ? "Creazione layer…" : "Apri nel GIS"}
              </button>
            </>
          ) : null}
          {batch ? <ImportStatusBadge status={batch.status} /> : null}
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <MetricCard label="Creato" value={formatDateTime(batch?.created_at ?? null)} />
        <MetricCard label="Completato" value={formatDateTime(batch?.completed_at ?? null)} />
        <MetricCard label="Importate" value={batch?.righe_importate ?? "—"} />
        <MetricCard label="Anomalie" value={batch?.righe_anomalie ?? "—"} />
      </div>
    </article>
  );
}

export function ImportSummaryPanel({
  reportSummary,
}: {
  reportSummary: ReturnType<typeof useImportDetailSummary>["reportSummary"];
}) {
  return (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-4">
        <PanelHeading title="Sintesi batch" description="Snapshot da `report_json` del batch selezionato." />
        <Link className="text-sm font-medium text-[#1D4E35] underline underline-offset-2" href="/catasto/import">
          Torna allo storico import
        </Link>
      </div>

      {!reportSummary ? (
        <PanelEmptyState title="Sintesi non disponibile" description="Il batch non contiene metadati di riepilogo nel report JSON." />
      ) : (
        <>
          <div className="mt-4 grid gap-3 md:grid-cols-4">
            <MetricCard label="Anno campagna" value={reportSummary.annoCampagna ?? "—"} />
            <MetricCard label="Righe totali" value={reportSummary.righeTotali} />
            <MetricCard label="Righe importate" value={reportSummary.righeImportate} />
            <MetricCard label="Con anomalie" value={reportSummary.righeConAnomalie} />
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <DetectedValuesBox label="Distretti rilevati" values={reportSummary.distrettiRilevati} />
            <DetectedValuesBox label="Comuni rilevati" values={reportSummary.comuniRilevati} />
          </div>
        </>
      )}
    </article>
  );
}

export function ImportCountersPanel({
  batch,
  anomalieCounters,
  reportTipo,
  setReportTipo,
  setReportPage,
}: {
  batch: CatImportBatch | null;
  anomalieCounters: DistrettoCounter[];
  reportTipo: string;
  setReportTipo: ImportDetailState["setReportTipo"];
  setReportPage: ImportDetailState["setReportPage"];
}) {
  return (
    <div className="grid gap-6">
      <article className="panel-card">
        <div className="flex items-start justify-between gap-4">
          <PanelHeading title="Contatori anomalie" description="Filtra il report per tipo anomalia." />
          {batch ? <ImportStatusBadge status={batch.status} /> : null}
        </div>

        {anomalieCounters.length === 0 ? (
          <PanelEmptyState title="Nessun contatore disponibile" description="Il batch non espone contatori anomalie." />
        ) : (
          <div className="mt-4 space-y-2">
            {anomalieCounters.map((c) => (
              <button
                key={c.tipo}
                type="button"
                className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                  reportTipo === c.tipo ? "border-[#1D4E35] bg-[#eef6f0]" : "border-gray-100 bg-white hover:border-gray-200"
                }`}
                onClick={() => {
                  setReportTipo(c.tipo);
                  setReportPage(1);
                }}
              >
                <span>
                  <span className="block text-sm font-medium text-gray-900">{c.label}</span>
                  <span className="mt-0.5 block text-xs text-gray-500">{c.description}</span>
                </span>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">{c.count}</span>
              </button>
            ))}
          </div>
        )}
      </article>
    </div>
  );
}

export function ImportAnomalieHeader({
  batch,
  selectedCounter,
  reportTipo,
  reportPage,
  setReportPage,
  analysisLoading,
  distrettiAnalysisTotal,
}: {
  batch: CatImportBatch | null;
  selectedCounter: DistrettoCounter | null;
  reportTipo: string;
  reportPage: number;
  setReportPage: ImportDetailState["setReportPage"];
  analysisLoading: boolean;
  distrettiAnalysisTotal: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-gray-900">Anomalie</p>
          <DocumentIcon className="h-5 w-5 text-gray-400" />
        </div>
        <p className="mt-1 text-sm text-gray-500">
          {batch?.tipo === "distretti_excel" ? (
            <>
              Per i batch `Distretti Excel` non vengono creati record `CatAnomalia`: qui vedi l&apos;analisi completa del file sorgente.
              Filtro tipo: <span className="font-medium text-gray-800">{selectedCounter?.label ?? "tutti"}</span>
            </>
          ) : (
            <>
              Filtro tipo: <span className="font-medium text-gray-800">{selectedCounter?.label ?? reportTipo}</span>
            </>
          )}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button className="btn-secondary" type="button" disabled={reportPage <= 1} onClick={() => setReportPage((p) => Math.max(1, p - 1))}>
          Prev
        </button>
        {batch?.tipo === "distretti_excel" ? (
          <>
            <button
              className="btn-secondary"
              type="button"
              disabled={analysisLoading || reportPage * 50 >= distrettiAnalysisTotal}
              onClick={() => setReportPage((p) => p + 1)}
            >
              Next
            </button>
            <span className="text-sm text-gray-500">
              {analysisLoading ? "Aggiornamento…" : `${distrettiAnalysisTotal.toLocaleString("it-IT")} record`}
            </span>
          </>
        ) : (
          <button className="btn-secondary" type="button" onClick={() => setReportPage((p) => p + 1)}>
            Next
          </button>
        )}
      </div>
    </div>
  );
}

export function DistrettiAnalysisList({
  analysisLoading,
  distrettiAnalysisItems,
  selectedCounter,
}: {
  analysisLoading: boolean;
  distrettiAnalysisItems: CatDistrettiExcelAnalysisItem[];
  selectedCounter: DistrettoCounter | null;
}) {
  return analysisLoading ? (
    <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">Aggiornamento anomalie…</div>
  ) : distrettiAnalysisItems.length === 0 ? (
    <PanelEmptyState title="Nessuna anomalia" description="Non ci sono record per i filtri correnti." />
  ) : (
    <div className="mt-4 max-h-[32rem] overflow-auto rounded-xl border border-gray-100">
      <table className="data-table">
        <thead>
          <tr>
            <th>Riga</th>
            <th>Esito</th>
            <th>Comune</th>
            <th>Sezione</th>
            <th>Foglio</th>
            <th>Particella</th>
            <th>Dettagli</th>
          </tr>
        </thead>
        <tbody>
          {distrettiAnalysisItems.map((item) => (
            <tr key={`${item.esito}-${item.row_number}-${item.foglio_input}-${item.particella_input}`}>
              <td className="text-sm text-gray-600">{item.row_number}</td>
              <td className="text-sm font-medium text-gray-900">{selectedCounter?.label ?? getDistrettiAnalysisOutcomeMeta(item.esito).label}</td>
              <td className="text-sm text-gray-600">{item.comune_resolved ?? item.comune_input ?? "—"}</td>
              <td className="text-sm text-gray-600">{item.sezione_resolved ?? item.sezione_input ?? "—"}</td>
              <td className="text-sm text-gray-600">{item.foglio_input ?? "—"}</td>
              <td className="text-sm text-gray-600">{item.particella_input ?? "—"}</td>
              <td className="text-sm text-gray-600">{selectedCounter?.description ?? getDistrettiAnalysisOutcomeMeta(item.esito).description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AnomalieReportList({
  analysisLoading,
  report,
}: {
  analysisLoading: boolean;
  report: CatAnomaliaListResponse | null;
}) {
  return analysisLoading || !report ? (
    <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">Caricamento lista anomalie…</div>
  ) : report.items.length === 0 ? (
    <PanelEmptyState title="Nessuna anomalia" description="Non ci sono anomalie per i filtri correnti." />
  ) : (
    <div className="mt-4 max-h-[32rem] overflow-auto rounded-xl border border-gray-100">
      <table className="data-table">
        <thead>
          <tr>
            <th>Severità</th>
            <th>Tipo</th>
            <th>Descrizione</th>
            <th>Anno</th>
          </tr>
        </thead>
        <tbody>
          {report.items.map((item) => (
            <tr key={item.id}>
              <td>
                <AnomaliaStatusBadge severita={item.severita} />
              </td>
              <td className="text-sm font-medium text-gray-900">{item.tipo}</td>
              <td className="text-sm text-gray-600">{item.descrizione ?? "—"}</td>
              <td className="text-sm text-gray-600">{item.anno_campagna ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
