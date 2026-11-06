"use client";

import { ParticellaDetailDialog } from "@/components/catasto/anagrafica/ParticellaDetailDialog";
import { CatastoPage } from "@/components/catasto/catasto-page";
import { formatEuro, formatInteger, formatMaybe } from "@/components/catasto/colture/colture-format";
import {
  ColtureBreakdownSection,
  ColtureDetailPanel,
  ColtureFiltersPanel,
  ColtureMatrixPanel,
  PanelHeading,
} from "@/components/catasto/colture/colture-sections";
import {
  useColtureColumns,
  useColtureFilteredItems,
  useColtureOverviewLoader,
  useColtureParticelleLoader,
  useColtureSelection,
  useColtureState,
} from "@/components/catasto/colture/use-colture-data";
import { DataTable } from "@/components/table/data-table";
import { AlertBanner } from "@/components/ui/alert-banner";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { SearchIcon } from "@/components/ui/icons";
import type { CatAnagraficaMatch, CatParticella } from "@/types/catasto";

function particellaToMatch(p: CatParticella): CatAnagraficaMatch {
  return {
    particella_id: p.id,
    unit_id: null,
    comune_id: p.comune_id,
    comune: p.nome_comune,
    cod_comune_capacitas: p.cod_comune_capacitas,
    codice_catastale: p.codice_catastale,
    foglio: p.foglio,
    particella: p.particella,
    subalterno: p.subalterno,
    num_distretto: p.num_distretto,
    nome_distretto: p.nome_distretto,
    superficie_mq: p.superficie_mq,
    superficie_grafica_mq: p.superficie_grafica_mq,
    presente_in_catasto_consorzio: false,
    utenza_latest: null,
    cert_com: null,
    cert_pvc: null,
    cert_fra: null,
    cert_ccs: null,
    stato_ruolo: null,
    stato_cnc: null,
    intestatari: [],
    anomalie_count: 0,
    anomalie_top: [],
    note: null,
  };
}

export default function CatastoColturePage() {
  const state = useColtureState();
  useColtureOverviewLoader(state);
  const filtered = useColtureFilteredItems(state);
  useColtureParticelleLoader(state);
  const selection = useColtureSelection(filtered.filteredItems, state.selectedColtura);
  const columns = useColtureColumns();

  return (
    <CatastoPage
      title="Colture"
      description="Vista completa per coltura con incroci ruolo, consumi idrici e rapporti costo/consumo."
      breadcrumb="Catasto / Colture"
      requiredModule="catasto"
    >
      <div className="page-stack">
        {state.error ? <AlertBanner variant="danger" title="Errore caricamento">{state.error}</AlertBanner> : null}

        <section className="grid gap-4 md:grid-cols-5">
          <MetricCard label="Anno riferimento" value={state.overview?.anno_riferimento ?? "—"} sub="Annualita attiva per i totali della vista" />
          <MetricCard label="Colture attive" value={state.overview?.total_colture ?? 0} sub="Colture con dati ruolo o consumo nel perimetro" />
          <MetricCard label="Particelle ruolo" value={state.overview?.total_role_particelle ?? 0} sub="Particelle con coltura e superficie irrigata" />
          <MetricCard label="Importo ruolo" value={formatEuro(state.overview?.total_importo_totale)} sub="Somma importi reali o stimati nel perimetro" />
          <MetricCard label="Consumo reale" value={formatMaybe(state.overview?.total_consumo_reale_mc, "mc")} sub="Somma letture contatori con consumo effettivo" />
        </section>

        <ColtureFiltersPanel
          overview={state.overview}
          selectedAnno={state.selectedAnno}
          setSelectedAnno={state.setSelectedAnno}
          groupFilter={state.groupFilter}
          setGroupFilter={state.setGroupFilter}
          qualityFilter={state.qualityFilter}
          setQualityFilter={state.setQualityFilter}
          search={state.search}
          setSearch={state.setSearch}
        />

        <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
          <ColtureMatrixPanel
            filteredItems={filtered.filteredItems}
            selectedColtura={state.selectedColtura}
            setSelectedColtura={state.setSelectedColtura}
            overviewChartData={selection.overviewChartData}
          />

          <ColtureDetailPanel selectedItem={selection.selectedItem} yearSeriesData={selection.yearSeriesData} />
        </section>

        <ColtureBreakdownSection selectedItem={selection.selectedItem} breakdownColumns={columns.breakdownColumns} />

        <article className="panel-card">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <PanelHeading
                eyebrow="Particelle a ruolo"
                title="Drill-down catastale per coltura selezionata"
                description="L'elenco particelle usa la coltura dell'ultima riga ruolo disponibile per l'anno selezionato."
              />
            </div>
            <div className="rounded-2xl border border-[#d7e4da] bg-[#f7fbf8] px-4 py-3 text-sm text-slate-600">
              {state.loadingParticelle ? "Caricamento particelle..." : `${formatInteger(state.particelle.length)} righe mostrate (max 200)`}
            </div>
          </div>
          <div className="mt-6">
            {state.loadingOverview || state.loadingParticelle ? (
              <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-5 text-sm text-gray-500">Caricamento workspace colture...</div>
            ) : state.particelle.length === 0 ? (
              <EmptyState icon={SearchIcon} title="Nessuna particella trovata" description="Non risultano particelle a ruolo per la coltura e l'anno selezionati." />
            ) : (
              <DataTable data={state.particelle} columns={columns.particelleColumns} initialPageSize={12} onRowClick={(row) => state.setSelectedParticella(row)} />
            )}
          </div>
        </article>
      </div>

      <ParticellaDetailDialog
        open={state.selectedParticella !== null}
        match={state.selectedParticella ? particellaToMatch(state.selectedParticella) : null}
        onClose={() => state.setSelectedParticella(null)}
      />
    </CatastoPage>
  );
}
