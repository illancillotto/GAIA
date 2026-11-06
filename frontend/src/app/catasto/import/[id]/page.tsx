"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

import { CatastoPage } from "@/components/catasto/catasto-page";
import { ImportStatusBadge } from "@/components/catasto/ImportStatusBadge";
import { createImportDetailActions } from "@/components/catasto/import-detail/import-detail-actions";
import {
  AnomalieReportList,
  DetectedValuesBox,
  DistrettiAnalysisList,
  ImportAnomalieHeader,
  ImportBatchPanel,
  PanelEmptyState,
  PanelHeading,
} from "@/components/catasto/import-detail/import-detail-sections";
import {
  useImportDetailAnalysisLoader,
  useImportDetailBatchLoader,
  useImportDetailCounters,
  useImportDetailState,
  useImportDetailSummary,
} from "@/components/catasto/import-detail/use-import-detail";
import { AlertBanner } from "@/components/ui/alert-banner";
import { MetricCard } from "@/components/ui/metric-card";

export default function CatastoImportDetailPage() {
  const params = useParams<{ id: string }>();
  const batchId = params.id;

  const state = useImportDetailState();

  const reportJson = state.batch?.report_json ?? null;
  const counters = useImportDetailCounters(state.batch, reportJson, state.reportTipo);

  const summary = useImportDetailSummary(reportJson);

  useImportDetailBatchLoader(state, batchId);

  useImportDetailAnalysisLoader(state, counters.anomalieCounters, batchId);

  const actions = createImportDetailActions(state, batchId);

  return (
    <CatastoPage
      title="Dettaglio import"
      description="Vista dedicata di un batch import Catasto con metadati, contatori e anomalie."
      breadcrumb="Catasto / Import / Dettaglio"
      requiredModule="catasto"
      requiredRoles={["admin", "super_admin"]}
    >
      <div className="page-stack">
        {state.error ? (
          <AlertBanner variant="danger" title="Errore caricamento">
            {state.error}
          </AlertBanner>
        ) : null}

        <ImportBatchPanel
          batch={state.batch}
          actionBusy={state.actionBusy}
          exportBatchExcel={actions.exportBatchExcel}
          openBatchInGis={actions.openBatchInGis}
        />

        <article className="panel-card">
          <div className="flex items-start justify-between gap-4">
            <PanelHeading title="Sintesi batch" description="Snapshot da `report_json` del batch selezionato." />
            <Link className="text-sm font-medium text-[#1D4E35] underline underline-offset-2" href="/catasto/import">
              Torna allo storico import
            </Link>
          </div>

          {!summary.reportSummary ? (
            <PanelEmptyState title="Sintesi non disponibile" description="Il batch non contiene metadati di riepilogo nel report JSON." />
          ) : (
            <>
              <div className="mt-4 grid gap-3 md:grid-cols-4">
                <MetricCard label="Anno campagna" value={summary.reportSummary.annoCampagna ?? "—"} />
                <MetricCard label="Righe totali" value={summary.reportSummary.righeTotali} />
                <MetricCard label="Righe importate" value={summary.reportSummary.righeImportate} />
                <MetricCard label="Con anomalie" value={summary.reportSummary.righeConAnomalie} />
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <DetectedValuesBox label="Distretti rilevati" values={summary.reportSummary.distrettiRilevati} />
                <DetectedValuesBox label="Comuni rilevati" values={summary.reportSummary.comuniRilevati} />
              </div>
            </>
          )}
        </article>

        <div className="grid gap-6">
          <article className="panel-card">
            <div className="flex items-start justify-between gap-4">
              <PanelHeading title="Contatori anomalie" description="Filtra il report per tipo anomalia." />
              {state.batch ? <ImportStatusBadge status={state.batch.status} /> : null}
            </div>

            {counters.anomalieCounters.length === 0 ? (
              <PanelEmptyState title="Nessun contatore disponibile" description="Il batch non espone contatori anomalie." />
            ) : (
              <div className="mt-4 space-y-2">
                {counters.anomalieCounters.map((c) => (
                  <button
                    key={c.tipo}
                    type="button"
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                      state.reportTipo === c.tipo ? "border-[#1D4E35] bg-[#eef6f0]" : "border-gray-100 bg-white hover:border-gray-200"
                    }`}
                    onClick={() => {
                      state.setReportTipo(c.tipo);
                      state.setReportPage(1);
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

        <article className="panel-card">
          <ImportAnomalieHeader
            batch={state.batch}
            selectedCounter={counters.selectedCounter}
            reportTipo={state.reportTipo}
            reportPage={state.reportPage}
            setReportPage={state.setReportPage}
            analysisLoading={state.analysisLoading}
            distrettiAnalysisTotal={state.distrettiAnalysisTotal}
          />

          {state.batch?.tipo === "distretti_excel" ? (
            <DistrettiAnalysisList
              analysisLoading={state.analysisLoading}
              distrettiAnalysisItems={state.distrettiAnalysisItems}
              selectedCounter={counters.selectedCounter}
            />
          ) : (
            <AnomalieReportList
              analysisLoading={state.analysisLoading}
              report={state.report}
            />
          )}
        </article>
      </div>
    </CatastoPage>
  );
}
