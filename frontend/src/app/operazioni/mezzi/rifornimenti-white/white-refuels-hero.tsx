import Link from "next/link";

import { OperazioniCollectionHero, OperazioniHeroNotice } from "@/components/operazioni/collection-layout";
import { DocumentIcon, RefreshIcon } from "@/components/ui/icons";

type WhiteRefuelsHeroProps = {
  loadError: string | null;
  matchedFilter: string;
  onRefresh: () => Promise<void>;
};

export function WhiteRefuelsHero({ loadError, matchedFilter, onRefresh }: WhiteRefuelsHeroProps) {
  return (
    <OperazioniCollectionHero
      eyebrow="WhiteCompany refuels"
      icon={<DocumentIcon className="h-3.5 w-3.5" />}
      title="Eventi rifornimento WhiteCompany per verificare cosa è già riconciliato con l’import Excel Q8."
      description="La vista mostra gli eventi operativi recuperati dal registro rifornimenti White, compresi quelli che non hanno ancora generato un fuel log GAIA. Il match finale passa da carta carburante, cronologia assegnazioni e transazioni flotte."
    >
      {loadError ? (
        <OperazioniHeroNotice title="Caricamento non riuscito" description={loadError} tone="danger" />
      ) : (
        <OperazioniHeroNotice
          title="Filtro corrente"
          description={
            matchedFilter === "true"
              ? "Stai guardando solo gli eventi già riconciliati con un fuel log GAIA."
              : "Stai guardando gli eventi ancora da riconciliare con l’import Excel delle transazioni flotte."
          }
        />
      )}
      <div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500">Azioni</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button className="btn-secondary inline-flex items-center gap-2" type="button" onClick={() => void onRefresh()}>
            <RefreshIcon className="h-4 w-4" />
            Aggiorna elenco
          </button>
          <Link href="/operazioni/mezzi" className="btn-secondary">
            Torna ai mezzi
          </Link>
        </div>
      </div>
    </OperazioniCollectionHero>
  );
}
