"use client";

import { useRouter } from "next/navigation";

import { EmptyState } from "@/components/ui/empty-state";
import { FolderIcon, SearchIcon } from "@/components/ui/icons";
import { ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { createRecentBatchesActions } from "@/components/elaborazioni/recent-batches-panel-actions";
import { RecentBatchRow } from "@/components/elaborazioni/recent-batch-row";
import { useRecentBatchesOpenHandler } from "@/components/elaborazioni/recent-batches-open-context";
import { useRecentBatchesRefresh, useRecentBatchesState } from "@/components/elaborazioni/use-recent-batches-panel";

type RecentBatchesPanelProps = {
  limit?: number;
  onOpenBatch?: (batchId: string) => void;
};

export function RecentBatchesPanel({ limit = 6, onOpenBatch }: RecentBatchesPanelProps) {
  const router = useRouter();
  const contextOpenBatch = useRecentBatchesOpenHandler();
  const state = useRecentBatchesState(limit);
  useRecentBatchesRefresh(state);
  const actions = createRecentBatchesActions(state, router, onOpenBatch, contextOpenBatch);

  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <ElaborazionePanelHeader
        badge={
          <>
            <FolderIcon className="h-3.5 w-3.5" />
            Batch recenti
          </>
        }
        title="Ultimi lotti creati dall'utente corrente delle visure"
        description="Apri il dettaglio del batch per consultare stato, richieste riga per riga e CAPTCHA manuali."
      />
      {state.error ? (
        <div className="p-5">
          <EmptyState icon={SearchIcon} title="Errore caricamento batch" description={state.error} />
        </div>
      ) : state.recentBatches.length === 0 ? (
        <div className="p-5">
          <EmptyState icon={SearchIcon} title="Nessun batch presente" description="Crea una visura o importa un lotto per vedere qui lo storico recente." />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Stato</th>
                <th>Totale</th>
                <th>Esito</th>
                <th>Operazione</th>
                <th>Creato</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {state.recentBatches.map((batch) => (
                <RecentBatchRow
                  key={batch.id}
                  batch={batch}
                  detail={state.batchDetails[batch.id]}
                  startBusy={state.startBusyId === batch.id}
                  retryBusy={state.retryBusyId === batch.id}
                  onOpen={actions.handleOpenBatch}
                  onStart={actions.handleStartBatch}
                  onRetry={actions.handleRetryBatch}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
