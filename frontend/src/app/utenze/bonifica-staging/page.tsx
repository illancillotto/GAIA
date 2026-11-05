"use client";

import { UtenzeModulePage } from "@/components/utenze/utenze-module-page";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckIcon, RefreshIcon, SearchIcon, UserIcon } from "@/components/ui/icons";

import { BonificaStagingTable } from "./bonifica-staging-table";
import { createBonificaStagingActions, useBonificaStagingData } from "./use-bonifica-staging-data";

export default function UtenzeBonificaStagingPage() {
  return (
    <UtenzeModulePage
      title="Staging consorziati"
      description="Elenco consorziati importati da WhiteCompany in staging, con import esplicito verso Utenze."
      breadcrumb="Utenze / Staging consorziati"
    >
      {({ token }) => <BonificaStagingWorkspace token={token} />}
    </UtenzeModulePage>
  );
}

function BonificaStagingWorkspace({ token }: { token: string }) {
  const state = useBonificaStagingData(token);
  const actions = createBonificaStagingActions(state, token);

  return (
    <section className="page-body">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <UserIcon className="h-4 w-4 text-[#1D4E35]" />
          {state.total} record
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" type="button" onClick={() => void state.load()} disabled={state.loading}>
            <RefreshIcon className="mr-2 inline h-4 w-4" />
            Aggiorna
          </button>
          <button
            className="btn-primary"
            type="button"
            onClick={() => void actions.handleBulkApprove()}
            disabled={state.approving || state.selectedIds.length === 0}
          >
            <CheckIcon className="mr-2 inline h-4 w-4" />
            {state.approving ? "Import in corso..." : `Importa in anagrafica (${state.selectedIds.length})`}
          </button>
        </div>
      </div>

      {state.error ? (
        <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{state.error}</div>
      ) : null}

      {state.loading ? (
        <div className="rounded-2xl border border-gray-100 bg-white p-5 text-sm text-gray-500">Caricamento staging...</div>
      ) : state.items.length === 0 ? (
        <EmptyState icon={SearchIcon} title="Nessun consorziato in staging" description="Avvia una sync WhiteCompany (consorziati) per popolare lo staging." />
      ) : (
        <BonificaStagingTable
          items={state.items}
          selectedIds={state.selectedIds}
          toggleAll={actions.toggleAll}
          toggleRow={actions.toggleRow}
        />
      )}

      <div className="mt-5 flex items-center justify-between text-sm text-gray-600">
        <button className="btn-secondary" type="button" disabled={state.page <= 1 || state.loading} onClick={() => state.setPage((v) => Math.max(1, v - 1))}>
          Indietro
        </button>
        <span>
          Pagina {state.page} / {state.totalPages}
        </span>
        <button
          className="btn-secondary"
          type="button"
          disabled={state.page >= state.totalPages || state.loading}
          onClick={() => state.setPage((v) => Math.min(state.totalPages, v + 1))}
        >
          Avanti
        </button>
      </div>
    </section>
  );
}
