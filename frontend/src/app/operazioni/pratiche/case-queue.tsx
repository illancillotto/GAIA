import { OperazioniList, OperazioniListLink } from "@/components/operazioni/collection-layout";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";

export const statusLabels: Record<string, string> = {
  open: "Aperta",
  assigned: "Assegnata",
  acknowledged: "Presa in carico",
  in_progress: "In lavorazione",
  resolved: "Risolto",
  closed: "Chiusa",
  cancelled: "Annullata",
  reopened: "Riaperta",
};

const statusTone: Record<string, string> = {
  open: "bg-sky-50 text-sky-700",
  assigned: "bg-indigo-50 text-indigo-700",
  acknowledged: "bg-purple-50 text-purple-700",
  in_progress: "bg-amber-50 text-amber-700",
  resolved: "bg-emerald-50 text-emerald-700",
  closed: "bg-gray-100 text-gray-600",
  cancelled: "bg-rose-50 text-rose-700",
  reopened: "bg-orange-50 text-orange-700",
};

export function PraticheCaseQueue({ isLoading, cases }: { isLoading: boolean; cases: Record<string, unknown>[] }) {
  return (
    <div className="mt-4">
      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento pratiche in corso.</p>
      ) : cases.length === 0 ? (
        <EmptyState
          icon={DocumentIcon}
          title="Nessuna pratica trovata"
          description="Non risultano pratiche con i filtri correnti."
        />
      ) : (
        <OperazioniList>
          {cases.map((caseItem) => (
            <OperazioniListLink
              key={String(caseItem.id)}
              href={`/operazioni/pratiche/${caseItem.id as string}`}
              title={String(caseItem.title ?? "Senza titolo")}
              meta={`${String(caseItem.case_number ?? "Pratica senza numero")}${caseItem.created_at ? ` · ${new Date(caseItem.created_at as string).toLocaleDateString("it-IT")}` : ""}`}
              status={statusLabels[String(caseItem.status)] || String(caseItem.status)}
              statusTone={statusTone[String(caseItem.status)] || "bg-gray-100 text-gray-600"}
            />
          ))}
        </OperazioniList>
      )}
    </div>
  );
}
