"use client";

import { DataTable } from "@/components/table/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertBanner } from "@/components/ui/alert-banner";
import { DocumentIcon } from "@/components/ui/icons";

import { createBulkPanelActions } from "./anagraficaBulkPanelActions";
import { useBulkResultColumns } from "./anagraficaBulkResultColumns";
import { BulkExportControls, BulkRecentExports } from "./AnagraficaBulkExportSections";
import { BulkConfirmDialogs, BulkHistoryCard, BulkProgressDialog, BulkUploadSection } from "./AnagraficaBulkPanelSections";
import { useBulkExportPolling, useBulkPanelInitialLoad, useBulkPanelState, useBulkPanelView } from "./useAnagraficaBulkPanel";

export function AnagraficaBulkPanel() {
  const s = useBulkPanelState();
  const view = useBulkPanelView(s);
  useBulkPanelInitialLoad(s);
  useBulkExportPolling(s, view.isDistrettoExportRunning);
  const columns = useBulkResultColumns(s.inferredKind);
  const actions = createBulkPanelActions(s);

  return (
    <div className="page-stack">
      {s.error ? (
        <AlertBanner variant="danger" title="Errore">
          {s.error}
        </AlertBanner>
      ) : null}

      <BulkConfirmDialogs {...s} {...actions} busy={view.busy} />

      <BulkProgressDialog {...s} />

      <article className="panel-card">
        <BulkUploadSection {...s} {...actions} busy={view.busy} />
        <BulkExportControls {...s} {...actions} {...view} />
        <BulkRecentExports {...s} {...actions} busy={view.busy} />
      </article>

      <BulkHistoryCard {...s} {...actions} />

      <article className="panel-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-gray-900">Riepilogo</p>
            <p className="mt-1 text-sm text-gray-500">Contatori sintetici dell’elaborazione.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm text-gray-700">
            <span className="rounded-full bg-gray-100 px-3 py-1">Totale: {view.summary.total}</span>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700">FOUND: {view.summary.found}</span>
            <span className="rounded-full bg-gray-100 px-3 py-1">NOT_FOUND: {view.summary.notFound}</span>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-700">MULTIPLE: {view.summary.multiple}</span>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">INVALID: {view.summary.invalid}</span>
            <span className="rounded-full bg-red-50 px-3 py-1 text-red-700">ERROR: {view.summary.error}</span>
          </div>
        </div>
      </article>

      <article className="panel-card">
        {view.busy && s.results.length === 0 ? (
          <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">Elaborazione…</div>
        ) : s.results.length === 0 ? (
          <EmptyState icon={DocumentIcon} title="Nessun risultato" description="Carica un file e avvia l’elaborazione per vedere la preview." />
        ) : (
          <DataTable data={s.results.slice(0, 500)} columns={columns} initialPageSize={12} />
        )}
      </article>
    </div>
  );
}
