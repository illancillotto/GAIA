"use client";

import { CatastoPage } from "@/components/catasto/catasto-page";
import {
  AdeAlignmentPopup,
  CoveragePanel,
  DashboardHeadlineCards,
  DashboardHero,
  DistrettiPanel,
  QualityPanel,
  StatCard,
} from "@/components/catasto/dashboard/dashboard-sections";
import { formatDate, formatDateTime, formatNumber, toneWhenPositive } from "@/components/catasto/dashboard/dashboard-format";
import { useCatastoDashboardData, useCatastoDashboardLists } from "@/components/catasto/dashboard/use-catasto-dashboard-data";
import { CatastoWorkspaceModal } from "@/components/catasto/workspace-modal";
import { AlertBanner } from "@/components/ui/alert-banner";

export default function CatastoDashboardPage() {
  const dashboard = useCatastoDashboardData();
  const lists = useCatastoDashboardLists(dashboard.summary);

  const activeYear = dashboard.summary?.anno ?? dashboard.anno;
  const showAdeAlignmentPopup = Boolean(dashboard.summary?.ade_alignment.has_disallineamenti && !dashboard.alignmentPopupDismissed);

  return (
    <CatastoPage
      title="GAIA Catasto"
      description="Dashboard operativa Catasto con copertura dati, ruolo, anomalie, distretti e stato import."
      breadcrumb="Catasto / Dashboard"
      requiredModule="catasto"
    >
      <div className="page-stack">
        <DashboardHero summary={dashboard.summary} activeYear={activeYear} yearOptions={lists.yearOptions} setAnno={dashboard.setAnno} />

        {dashboard.loadError ? (
          <AlertBanner variant="danger" title="Errore caricamento">
            {dashboard.loadError}
          </AlertBanner>
        ) : null}

        {dashboard.summary?.ade_alignment.has_disallineamenti ? (
          <AlertBanner variant="warning" title="Disallineamento particelle AdE">
            Sono presenti differenze tra staging Agenzia Entrate e particelle GAIA: {formatNumber(dashboard.summary.ade_alignment.nuove_in_ade)} nuove in AdE e{" "}
            {formatNumber(dashboard.summary.ade_alignment.geometrie_variate)} geometrie variate. Ultimo controllo: {formatDateTime(dashboard.summary.ade_alignment.latest_fetched_at)}.
          </AlertBanner>
        ) : null}

        <DashboardHeadlineCards summary={dashboard.summary} isLoading={dashboard.isLoading} activeYear={activeYear} />

        <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
          <CoveragePanel summary={dashboard.summary} />

          <QualityPanel summary={dashboard.summary} isLoading={dashboard.isLoading} />
        </div>

        <div className="grid gap-4 xl:grid-cols-[0.8fr_1.2fr]">
          <article className="panel-card">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-slate-500">Stato import</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-950">Freschezza del dato</h2>
            <div className="mt-5 space-y-3">
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <p className="text-xs uppercase tracking-[0.16em] text-slate-400">Ultimo completato</p>
                <p className="mt-2 font-semibold text-slate-900">{dashboard.summary?.imports.latest_completed?.filename ?? "—"}</p>
                <p className="mt-1 text-sm text-slate-500">{formatDate(dashboard.summary?.imports.latest_completed?.completed_at)} · anno {dashboard.summary?.imports.latest_completed?.anno_campagna ?? "—"}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label="Completati" value={formatNumber(dashboard.summary?.imports.completed_batch)} sub="Batch import" tone="success" />
                <StatCard label="In corso" value={formatNumber(dashboard.summary?.imports.processing_batch)} sub="Da monitorare" tone={toneWhenPositive(dashboard.summary?.imports.processing_batch, "warning", "default")} />
                <StatCard label="Falliti" value={formatNumber(dashboard.summary?.imports.failed_batch)} sub="Richiedono verifica" tone={toneWhenPositive(dashboard.summary?.imports.failed_batch, "danger", "default")} />
              </div>
            </div>
          </article>

          <DistrettiPanel sortedDistretti={lists.sortedDistretti} setSelectedDistretto={dashboard.setSelectedDistretto} />
        </div>

        <CatastoWorkspaceModal
          open={dashboard.selectedDistretto != null}
          href={dashboard.selectedDistretto ? `/catasto/distretti/${dashboard.selectedDistretto.distretto_id}` : null}
          title={dashboard.selectedDistretto ? `Distretto ${dashboard.selectedDistretto.num_distretto}` : "Dettaglio distretto"}
          description={dashboard.selectedDistretto?.nome_distretto ?? "Dettaglio distretto aperto dalla dashboard Catasto."}
          onClose={() => dashboard.setSelectedDistretto(null)}
        />

        {showAdeAlignmentPopup ? (
          <AdeAlignmentPopup summary={dashboard.summary} setAlignmentPopupDismissed={dashboard.setAlignmentPopupDismissed} />
        ) : null}
      </div>
    </CatastoPage>
  );
}
