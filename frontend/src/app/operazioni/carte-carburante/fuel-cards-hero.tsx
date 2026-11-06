import { OperazioniCollectionHero, OperazioniHeroNotice } from "@/components/operazioni/collection-layout";
import { DocumentIcon, RefreshIcon } from "@/components/ui/icons";

import type { FuelCardsSummary } from "./use-carte-carburante-data";

export function FuelCardsHero({
  loadError,
  metrics,
  setIsImportModalOpen,
  setIsUnmatchedWizardOpen,
  loadData,
}: {
  loadError: string | null;
  metrics: FuelCardsSummary["metrics"];
  setIsImportModalOpen: (open: boolean) => void;
  setIsUnmatchedWizardOpen: (open: boolean) => void;
  loadData: () => Promise<void>;
}) {
  return (
    <OperazioniCollectionHero
      eyebrow="Carburante e assegnazioni"
      icon={<DocumentIcon className="h-3.5 w-3.5" />}
      title="Carte carburante: anagrafica PAN, stato blocco e passaggi tra operatori tracciati nel tempo."
      description="Import Excel per popolare le carte e registrare automaticamente i cambi driver. La pagina evidenzia carte bloccate, non assegnate e in scadenza."
    >
      {loadError ? (
        <OperazioniHeroNotice title="Caricamento non riuscito" description={loadError} tone="danger" />
      ) : (
        <OperazioniHeroNotice
          title="Sintesi"
          description={`${metrics.assigned} assegnate, ${metrics.unassigned} non assegnate, ${metrics.blocked} bloccate.`}
        />
      )}
      <div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500">Azioni</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-primary" type="button" onClick={() => setIsImportModalOpen(true)}>
            Importa Excel carte
          </button>
          <button className="btn-secondary" type="button" onClick={() => setIsUnmatchedWizardOpen(true)}>
            Wizard driver non matchati
          </button>
          <button className="btn-secondary" type="button" onClick={() => void loadData()}>
            <RefreshIcon className="h-4 w-4" />
            Aggiorna
          </button>
        </div>
      </div>
    </OperazioniCollectionHero>
  );
}
