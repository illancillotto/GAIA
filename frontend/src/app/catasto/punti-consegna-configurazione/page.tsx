"use client";

import { CatastoPage } from "@/components/catasto/catasto-page";
import { AlertBanner } from "@/components/ui/alert-banner";

import { createDeliveryPointsConfigActions } from "./delivery-points-config-actions";
import { DeliveryPointsSourceSection, GisCacheSection } from "./delivery-points-config-sections";
import { ImportRunStats } from "./import-run-stats";
import { isActiveImport, useDeliveryPointsConfig } from "./use-delivery-points-config";

export default function CatastoDeliveryPointsConfigPage() {
  const state = useDeliveryPointsConfig();
  const actions = createDeliveryPointsConfigActions(state);

  const configLocked = state.loading || state.saving;

  return (
    <CatastoPage
      title="Configurazione punti di consegna"
      description="Configura la cartella NAS degli shapefile dei punti di consegna e avvia l'import automatico nel GIS."
      breadcrumb="Catasto / Configurazione punti di consegna"
      requiredModule="catasto"
      requiredRoles={["admin", "super_admin"]}
    >
      <div className="page-stack">
        <section className="rounded-[2rem] border border-emerald-100 bg-[#f5faf7] p-6 shadow-sm">
          <div className="max-w-3xl">
            <div className="inline-flex rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
              Import GIS da NAS
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950">Punti di consegna 2026</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Il backend legge la cartella configurata, importa gli shapefile divisi per distretto e ricollega automaticamente
              le letture contatori ai punti GIS quando trova un match.
            </p>
          </div>
        </section>

        {state.error ? (
          <AlertBanner title="Operazione non completata" variant="danger">
            {state.error}
          </AlertBanner>
        ) : null}

        <DeliveryPointsSourceSection
          config={state.config}
          rootPath={state.rootPath}
          setRootPath={state.setRootPath}
          configLocked={configLocked}
          loading={state.loading}
          saving={state.saving}
          importing={state.importing}
          handleSave={actions.handleSave}
          handleImport={actions.handleImport}
        />

        <GisCacheSection
          cacheMessage={state.cacheMessage}
          loading={state.loading}
          cacheRefreshing={state.cacheRefreshing}
          handleRefreshGisCache={actions.handleRefreshGisCache}
        />

        {state.lastRun ? (
          <section className="space-y-4">
            {isActiveImport(state.lastRun.status) ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm">
                Import punti di consegna in corso. Puoi lasciare aperta questa pagina: lo stato viene aggiornato automaticamente.
              </div>
            ) : null}
            {state.lastRun.status === "completed" ? (
              <ImportRunStats run={state.lastRun} />
            ) : null}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
              <p className="font-semibold text-slate-900">Origine elaborata</p>
              <p className="mt-2 break-all">{state.lastRun.root_path}</p>
            </div>
          </section>
        ) : null}
      </div>
    </CatastoPage>
  );
}
