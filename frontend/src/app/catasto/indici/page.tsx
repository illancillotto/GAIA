"use client";

import { CatastoPage } from "@/components/catasto/catasto-page";
import { DistrettiIndiciTable } from "@/components/catasto/indici/distretti-table";
import { RuoloReconciliationCard } from "@/components/catasto/indici/ruolo-reconciliation-card";
import { AlertBanner } from "@/components/ui/alert-banner";
import { MetricCard } from "@/components/ui/metric-card";

import { IndiceDetailPanel } from "./indice-detail-panel";
import { formatInteger } from "./indici-format";
import { IndiciInsightsSection, IndiciQuadroPanel } from "./indici-sections";
import { useIndiciInsights, useIndiciOverviewData, useIndiciSelection } from "./use-indici-data";

export default function CatastoIndiciPage() {
  const data = useIndiciOverviewData();
  const selection = useIndiciSelection(data.overview, data.selectedIndice);
  const insights = useIndiciInsights(selection.selectedGroup);

  return (
    <CatastoPage
      title="Indici"
      description="Classificazione distretti per indice irriguo, colture prevalenti e quadro completo dei distretti con superfici e importi ruolo."
      breadcrumb="Catasto / Indici"
      requiredModule="catasto"
    >
      <div className="page-stack">
        {data.error ? <AlertBanner variant="danger" title="Errore caricamento">{data.error}</AlertBanner> : null}

        <section className="grid gap-4 md:grid-cols-4">
          <MetricCard label="Anno ruolo" value={data.overview?.anno_riferimento ?? "—"} sub="Anno di riferimento per colture e importi" />
          <MetricCard label="Indici attivi" value={data.overview?.items.length ?? 0} sub="Classi operative disponibili" />
          <MetricCard
            label="Distretti coperti"
            value={selection.distrettiCoverage.classificati}
            sub={
              selection.distrettiCoverage.fuoriQuadro > 0
                ? `Distretti del quadro indici · +${formatInteger(selection.distrettiCoverage.fuoriQuadro)} raggruppamenti fuori quadro (FD, adduttori, legacy)`
                : "Distretti classificati dal quadro indici"
            }
          />
          <MetricCard label="Particelle correnti" value={data.overview?.total_particelle ?? 0} sub="Particelle aggregate sui distretti classificati" />
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <IndiciQuadroPanel
            overview={data.overview}
            selectedIndice={data.selectedIndice}
            setSelectedIndice={data.setSelectedIndice}
            chartData={selection.chartData}
          />

          <IndiceDetailPanel selectedGroup={selection.selectedGroup} selectedDerivedStats={selection.selectedDerivedStats} />
        </section>

        <IndiciInsightsSection
          cropChartData={selection.cropChartData}
          selectedIndice={data.selectedIndice}
          qualityCards={insights.qualityCards}
          topComuni={insights.topComuni}
          topDistretti={insights.topDistretti}
          topColtureByImporto={insights.topColtureByImporto}
        />

        <RuoloReconciliationCard reconciliation={data.overview?.ruolo_reconciliation} anno={data.overview?.anno_riferimento} />

        <DistrettiIndiciTable overview={data.overview} isLoading={data.isLoadingOverview} />
      </div>
    </CatastoPage>
  );
}
