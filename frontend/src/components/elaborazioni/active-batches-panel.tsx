"use client";

import { useRouter } from "next/navigation";

import { EmptyState } from "@/components/ui/empty-state";
import { ElaborazioneNoticeCard, ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { ElaborazioneStatusBadge } from "@/components/elaborazioni/status-badge";
import { RefreshIcon } from "@/components/ui/icons";
import { formatDateTime } from "@/lib/presentation";
import type { CatastoBatch } from "@/types/api";

type ElaborazioneActiveBatchesPanelProps = {
  activeBatches: CatastoBatch[];
  activeBatchesBusy: boolean;
  activeBatchesError: string | null;
  embedded: boolean;
};

export function ElaborazioneActiveBatchesPanel({
  activeBatches,
  activeBatchesBusy,
  activeBatchesError,
  embedded,
}: ElaborazioneActiveBatchesPanelProps) {
  const router = useRouter();
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
      <ElaborazionePanelHeader
        badge={
          <>
            <RefreshIcon className="h-3.5 w-3.5" />
            In corso
          </>
        }
        title="Elaborazioni attive dell'utente corrente"
        description="Qui trovi i batch ancora in attesa o in lavorazione senza uscire dalla pagina della visura singola."
      />
      <div className="p-6">
        {activeBatchesError ? (
          <ElaborazioneNoticeCard compact={embedded} title="Errore caricamento stato" description={activeBatchesError} tone="danger" />
        ) : activeBatchesBusy && activeBatches.length === 0 ? (
          <p className="text-sm text-gray-500">Caricamento elaborazioni in corso.</p>
        ) : activeBatches.length === 0 ? (
          <EmptyState icon={RefreshIcon} title="Nessuna elaborazione in corso" description="Non risultano batch pending o processing per l'utente corrente." />
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {activeBatches.map((batch) => {
              const processedItems = batch.completed_items + batch.failed_items + batch.skipped_items + batch.not_found_items;
              return (
                <article key={batch.id} className="rounded-[24px] border border-gray-100 bg-gray-50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-900">{batch.name ?? `Batch ${batch.id.slice(0, 8)}`}</p>
                      <p className="mt-1 text-xs text-gray-500">
                        Creato {formatDateTime(batch.created_at)}
                        {batch.started_at ? ` · Avviato ${formatDateTime(batch.started_at)}` : ""}
                      </p>
                    </div>
                    <ElaborazioneStatusBadge status={batch.status} />
                  </div>
                  <p className="mt-3 text-sm text-gray-600">{batch.current_operation ?? "In attesa del worker elaborazioni"}</p>
                  <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                    <span>{processedItems}/{batch.total_items} righe gestite</span>
                    <span>completate {batch.completed_items}</span>
                    <span>senza risultato {batch.not_found_items}</span>
                  </div>
                  <div className="mt-4">
                    <button
                      className="btn-secondary"
                      onClick={() => router.push(`/elaborazioni/batches/${batch.id}`)}
                      type="button"
                    >
                      Apri batch
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
}
