import { OperazioniToolbar } from "@/components/operazioni/collection-layout";
import { AlertTriangleIcon, DocumentIcon, RefreshIcon } from "@/components/ui/icons";

import {
  type ActivityItem,
  type CaseItem,
  type ReportItem,
  renderActivityLink,
  renderCaseLink,
  renderReportLink,
} from "./personal-list-links";
import { PersonalListPanel } from "./personal-list-panel";

export function ListePersonaliToolbar({
  search,
  setSearch,
  focus,
  setFocus,
  isRefreshing,
  setIsRefreshing,
  loadData,
}: {
  search: string;
  setSearch: (value: string) => void;
  focus: string;
  setFocus: (value: string) => void;
  isRefreshing: boolean;
  setIsRefreshing: (value: boolean) => void;
  loadData: () => Promise<void>;
}) {
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr),auto]">
      <OperazioniToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cerca per titolo, numero o ID"
        filterValue={focus}
        onFilterChange={setFocus}
        filterOptions={[
          { value: "", label: "Tutte le liste" },
          { value: "activities", label: "Solo attività" },
          { value: "reports", label: "Solo segnalazioni" },
          { value: "cases", label: "Solo pratiche" },
        ]}
      />
      <div className="rounded-[24px] border border-[#e4e8e2] bg-[#fcfcf9] p-3 xl:w-[220px]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#667267]">Aggiornamento</p>
        <button
          type="button"
          className="btn-secondary mt-3 w-full"
          disabled={isRefreshing}
          onClick={() => {
            setIsRefreshing(true);
            void loadData();
          }}
        >
          {isRefreshing ? "Aggiornamento..." : "Aggiorna liste"}
        </button>
      </div>
    </div>
  );
}

export function PersonalListsGrid({
  showActivities,
  showReports,
  showCases,
  filteredActivities,
  filteredReports,
  filteredCases,
  isLoading,
  isFiltered,
}: {
  showActivities: boolean;
  showReports: boolean;
  showCases: boolean;
  filteredActivities: ActivityItem[];
  filteredReports: ReportItem[];
  filteredCases: CaseItem[];
  isLoading: boolean;
  isFiltered: boolean;
}) {
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      {showActivities ? (
        <PersonalListPanel
          title="Attività in corso"
          description="Attività ancora aperte per l'operatore corrente."
          loadingLabel="Caricamento attività."
          emptyTitle="Nessuna attività aperta"
          filteredEmptyDescription="Nessuna attività corrisponde ai filtri correnti."
          emptyDescription="Non risultano attività in corso per l'utente corrente."
          icon={RefreshIcon}
          items={filteredActivities}
          isLoading={isLoading}
          isFiltered={isFiltered}
          renderItem={renderActivityLink}
        />
      ) : null}

      {showReports ? (
        <PersonalListPanel
          title="Segnalazioni inviate"
          description="Ultime segnalazioni create dall'operatore."
          loadingLabel="Caricamento segnalazioni."
          emptyTitle="Nessuna segnalazione"
          filteredEmptyDescription="Nessuna segnalazione corrisponde ai filtri correnti."
          emptyDescription="L'utente corrente non ha ancora inviato segnalazioni."
          icon={AlertTriangleIcon}
          items={filteredReports}
          isLoading={isLoading}
          isFiltered={isFiltered}
          renderItem={renderReportLink}
        />
      ) : null}

      {showCases ? (
        <PersonalListPanel
          title="Pratiche assegnate"
          description="Pratiche attualmente assegnate all'operatore."
          loadingLabel="Caricamento pratiche."
          emptyTitle="Nessuna pratica assegnata"
          filteredEmptyDescription="Nessuna pratica corrisponde ai filtri correnti."
          emptyDescription="Non risultano pratiche assegnate all'utente corrente."
          icon={DocumentIcon}
          items={filteredCases}
          isLoading={isLoading}
          isFiltered={isFiltered}
          renderItem={renderCaseLink}
        />
      ) : null}
    </div>
  );
}
