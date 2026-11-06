import {
  OperazioniCollectionHero,
  OperazioniCollectionPanel,
  OperazioniHeroNotice,
  OperazioniMetricStrip,
} from "@/components/operazioni/collection-layout";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { DocumentIcon } from "@/components/ui/icons";
import type { DraftRecord } from "@/features/operazioni/utils/offline-drafts";

const statusLabels: Record<string, string> = {
  draft: "Bozza locale",
  pending: "In attesa di sincronizzazione",
  synced: "Sincronizzato",
  error: "Errore di invio",
};

const statusTone: Record<string, string> = {
  draft: "bg-gray-100 text-gray-600",
  pending: "bg-amber-50 text-amber-700",
  synced: "bg-emerald-50 text-emerald-700",
  error: "bg-rose-50 text-rose-700",
};

const retrySyncAction = { idle: "Sincronizza", busy: "Sincronizzazione..." };

const syncActionLabels: Partial<Record<DraftRecord["syncStatus"], { idle: string; busy: string }>> = {
  pending: retrySyncAction,
  error: retrySyncAction,
  draft: { idle: "Invia ora", busy: "Invia ora" },
};

type BozzeHeroProps = {
  pendingCount: number;
  isOnline: boolean;
  syncingIds: string[];
  syncPendingDrafts: (mode?: "manual" | "auto") => Promise<void>;
};

export function BozzeHero({
  pendingCount,
  isOnline,
  syncingIds,
  syncPendingDrafts,
}: BozzeHeroProps) {
  return (
    <OperazioniCollectionHero
      eyebrow="Offline queue"
      icon={<DocumentIcon className="h-3.5 w-3.5" />}
      title="Bozze locali, code di sincronizzazione e recupero errori per la mini-app."
      description="La pagina mostra tutto ciò che è stato trattenuto in IndexedDB e aiuta a leggere subito cosa è in attesa, cosa è fallito e cosa è già stato inviato."
    >
      {pendingCount > 0 ? (
        <OperazioniHeroNotice
          title="Sincronizzazione in sospeso"
          description={`${pendingCount} bozze restano in attesa di invio automatico appena la connessione torna disponibile.`}
        />
      ) : (
        <OperazioniHeroNotice title="Coda pulita" description="Non risultano bozze in attesa di sincronizzazione." />
      )}
      <div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500">Sincronizzazione</p>
        <button type="button" className="btn-secondary mt-3" onClick={() => void syncPendingDrafts()} disabled={!isOnline || syncingIds.length > 0}>
          {syncingIds.length > 0 ? "Sincronizzazione..." : "Sincronizza coda"}
        </button>
      </div>
    </OperazioniCollectionHero>
  );
}

type BozzeMetricsProps = {
  drafts: DraftRecord[];
  pendingCount: number;
};

export function BozzeMetrics({
  drafts,
  pendingCount,
}: BozzeMetricsProps) {
  const errorCount = drafts.filter((d) => d.syncStatus === "error").length;

  return (
    <OperazioniMetricStrip>
      <MetricCard label="Bozze totali" value={drafts.length} sub="Tutte le bozze salvate localmente" />
      <MetricCard label="In attesa" value={pendingCount} sub="Da sincronizzare" variant={pendingCount > 0 ? "warning" : "default"} />
      <MetricCard label="Sincronizzate" value={drafts.filter((d) => d.syncStatus === "synced").length} sub="Inviate con successo" variant="success" />
      <MetricCard label="Con errori" value={errorCount} sub="Da ritentare" variant={errorCount > 0 ? "danger" : "default"} />
    </OperazioniMetricStrip>
  );
}

type BozzeDraftsPanelProps = {
  drafts: DraftRecord[];
  error: string | null;
  feedback: string | null;
  isLoading: boolean;
  isOnline: boolean;
  syncingIds: string[];
  syncDraft: (draft: DraftRecord, options?: { silentSuccess?: boolean }) => Promise<boolean>;
  removeDraft: (id: string) => Promise<void>;
};

export function BozzeDraftsPanel({
  drafts,
  error,
  feedback,
  isLoading,
  isOnline,
  syncingIds,
  syncDraft,
  removeDraft,
}: BozzeDraftsPanelProps) {
  return (
    <OperazioniCollectionPanel
      title="Elenco bozze"
      description="Bozze salvate localmente con timestamp di ultimo aggiornamento e stato di sincronizzazione."
      count={drafts.length}
    >
      {error ? <p className="mb-4 text-sm text-red-700">{error}</p> : null}
      {feedback ? <p className="mb-4 text-sm text-emerald-700">{feedback}</p> : null}
      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento bozze in corso.</p>
      ) : drafts.length === 0 ? (
        <EmptyState
          icon={DocumentIcon}
          title="Nessuna bozza salvata"
          description="Le azioni eseguite offline verranno salvate qui automaticamente."
        />
      ) : (
        <div className="max-h-[32rem] overflow-y-auto pr-1">
          <div className="space-y-3">
            {drafts.map((draft) => {
              const syncAction = syncActionLabels[draft.syncStatus];
              return (
                <div key={draft.id} className="rounded-[24px] border border-[#e6ebe5] bg-[linear-gradient(180deg,_#ffffff,_#fbfcfa)] px-4 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900">{draft.type === "activity" ? "Attività" : "Segnalazione"}</p>
                      <p className="mt-1 text-xs leading-5 text-gray-500">
                        {new Date(draft.updatedAt).toLocaleString("it-IT")}
                        {draft.syncError ? ` · ${draft.syncError}` : ""}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone[draft.syncStatus] || "bg-gray-100 text-gray-600"}`}>
                      {statusLabels[draft.syncStatus]}
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-3">
                    {syncAction ? (
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={!isOnline || syncingIds.includes(draft.id)}
                        onClick={() => void syncDraft(draft)}
                      >
                        {syncingIds.includes(draft.id) ? syncAction.busy : syncAction.idle}
                      </button>
                    ) : null}
                    <button type="button" className="btn-secondary" onClick={() => void removeDraft(draft.id)}>
                      Elimina
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </OperazioniCollectionPanel>
  );
}
