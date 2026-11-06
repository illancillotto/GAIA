"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";

import { CatastoPage } from "@/components/catasto/catasto-page";
import {
  createDistrettoFileExportActions,
  createDistrettoPrintActions,
} from "@/components/catasto/distretti/distretto-detail-export";
import {
  DistrettoDetailAlerts,
  DistrettoDetailHeader,
  DistrettoDetailTabPanel,
  DistrettoDetailTabs,
  useDistrettoDetailColumns,
} from "@/components/catasto/distretti/distretto-detail-sections";
import { useDistrettoDetailState } from "@/components/catasto/distretti/use-distretto-detail";
import { MetricCard } from "@/components/ui/metric-card";

function formatEuro(value: string | number): string {
  const amount = Number(value);
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(Number.isFinite(amount) ? amount : 0);
}

export default function CatastoDistrettoDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const distrettoId = params.id;
  const isEmbedded = searchParams.get("embedded") === "1";

  const state = useDistrettoDetailState(distrettoId);

  const columns = useDistrettoDetailColumns();

  const fileExport = createDistrettoFileExportActions(state);
  const printExport = createDistrettoPrintActions(state);

  // Durante il caricamento i KPI mostrano "—" anche se resta il valore precedente.
  const shownKpi = state.isLoading ? null : state.kpi;
  return (
    <CatastoPage
      title={`Distretto ${state.distretto?.num_distretto ?? ""}`.trim()}
      description="Dettaglio distretto con KPI e liste correlate."
      breadcrumb="Catasto / Distretti / Dettaglio"
      requiredModule="catasto"
    >
      <div className="page-stack">
        <DistrettoDetailAlerts
          loadError={state.loadError}
          annoNotice={state.annoNotice}
          exportError={state.exportError}
        />

        <DistrettoDetailHeader
          distretto={state.distretto}
          anno={state.anno}
          setAnno={state.setAnno}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3">
          <p className="text-sm text-gray-500">
            Export vista corrente: <span className="font-medium text-gray-800">{state.tab === "particelle" ? "Particelle" : "Anomalie"}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={fileExport.exportCurrentCsv}>Esporta CSV</button>
            <button type="button" className="btn-secondary" onClick={fileExport.exportCurrentXls}>Esporta XLSX</button>
            <button type="button" className="btn-secondary" onClick={printExport.exportCurrentPdf}>Esporta PDF</button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <MetricCard label="Particelle" value={shownKpi?.totale_particelle ?? "—"} />
          <MetricCard label="Utenze" value={shownKpi?.totale_utenze ?? "—"} />
          <MetricCard label="Importo 0648" value={shownKpi ? formatEuro(shownKpi.importo_totale_0648) : "—"} />
          <MetricCard label="Importo 0985" value={shownKpi ? formatEuro(shownKpi.importo_totale_0985) : "—"} />
        </div>

        <DistrettoDetailTabs
          tab={state.tab}
          setTab={state.setTab}
        />

        <DistrettoDetailTabPanel
          tab={state.tab}
          particelle={state.particelle}
          anomalie={state.anomalie}
          particelleColumns={columns.particelleColumns}
          anomalieColumns={columns.anomalieColumns}
          isLoading={state.isLoading}
          router={router}
          isEmbedded={isEmbedded}
        />
      </div>
    </CatastoPage>
  );
}
