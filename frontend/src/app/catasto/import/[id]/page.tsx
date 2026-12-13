"use client";

import { useParams } from "next/navigation";

import { CatastoPage } from "@/components/catasto/catasto-page";
import { createImportDetailActions } from "@/components/catasto/import-detail/import-detail-actions";
import {
  AnomalieReportList,
  DistrettiAnalysisList,
  ImportAnomalieHeader,
  ImportBatchPanel,
  ImportCountersPanel,
  ImportSummaryPanel,
} from "@/components/catasto/import-detail/import-detail-sections";
import {
  useImportDetailAnalysisLoader,
  useImportDetailBatchLoader,
  useImportDetailCounters,
  useImportDetailState,
  useImportDetailSummary,
} from "@/components/catasto/import-detail/use-import-detail";
import { AlertBanner } from "@/components/ui/alert-banner";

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

        <ImportSummaryPanel reportSummary={summary.reportSummary} />

        <ImportCountersPanel
          batch={state.batch}
          anomalieCounters={counters.anomalieCounters}
          reportTipo={state.reportTipo}
          setReportTipo={state.setReportTipo}
          setReportPage={state.setReportPage}
        />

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
