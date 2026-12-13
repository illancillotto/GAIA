import { OperazioniCollectionPanel, OperazioniList, OperazioniListLink } from "@/components/operazioni/collection-layout";
import { EmptyState } from "@/components/ui/empty-state";
import { RefreshIcon } from "@/components/ui/icons";

export type ActivityItem = {
  id: string;
  started_at: string | null;
};

export function OpenActivitiesPanel({
  activities,
  isLoading,
  selectedId,
  onSelect,
}: {
  activities: ActivityItem[];
  isLoading: boolean;
  selectedId: string;
  onSelect: (activityId: string) => void;
}) {
  return (
    <OperazioniCollectionPanel title="Attività aperte" description="Elenco delle attività in corso filtrate per operatore corrente." count={activities.length}>
      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento attività in corso.</p>
      ) : activities.length === 0 ? (
        <EmptyState icon={RefreshIcon} title="Nessuna attività in corso" description="Non risultano attività aperte da chiudere per questo operatore." />
      ) : (
        <OperazioniList>
          {activities.map((activity) => (
            <OperazioniListLink
              key={activity.id}
              onClick={() => onSelect(activity.id)}
              title={`Attività ${activity.id.slice(0, 8)}…`}
              meta={activity.started_at ? `Avviata il ${new Date(activity.started_at).toLocaleString("it-IT")}` : "Data avvio non disponibile"}
              status={selectedId === activity.id ? "Selezionata" : "Disponibile"}
              statusTone={selectedId === activity.id ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600"}
            />
          ))}
        </OperazioniList>
      )}
    </OperazioniCollectionPanel>
  );
}
