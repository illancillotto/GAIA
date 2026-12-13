"use client";

import {
  useState,
  type ComponentType,
  type Dispatch,
  type SetStateAction,
  type SVGProps,
} from "react";

import {
  OperazioniCollectionPanel,
  OperazioniList,
  OperazioniListLink,
} from "@/components/operazioni/collection-layout";
import { OperazioniDashboardHero, OperazioniQuickAccess } from "@/components/operazioni/dashboard/dashboard-sections";
import {
  normalizeSearchTerm,
  useAutodocSync,
  useAutodocSyncState,
  useDashboardRecordsLoad,
  useDashboardRecordsState,
  useDeferredSearchTerms,
  useQuickSearchEffects,
  useQuickSearchState,
  type DashboardRecordsState,
  type DeferredSearchTerms,
  type QuickSearchState,
  type QuickSearchStateHook,
} from "@/components/operazioni/dashboard/use-operazioni-dashboard-data";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { OperazioniWorkspaceModal } from "@/components/operazioni/workspace-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { TruckIcon, RefreshIcon, AlertTriangleIcon, DocumentIcon, SearchIcon } from "@/components/ui/icons";
import {
  activityListItem,
  caseListItem,
  reportListItem,
  vehicleListItem,
  type DashboardListItem,
} from "@/lib/operazioni-dashboard-list-items";

type WorkspaceModalState = {
  href: string;
  title: string;
  description: string;
} | null;

function QuickSearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="mb-4 block">
      <span className="sr-only">Ricerca rapida</span>
      <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <SearchIcon className="h-4 w-4 text-gray-400" />
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="w-full border-0 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
        />
      </div>
    </label>
  );
}

function openWorkspaceModal(
  setWorkspaceModal: Dispatch<SetStateAction<WorkspaceModalState>>,
  next: NonNullable<WorkspaceModalState>,
) {
  setWorkspaceModal(next);
}

type WorkspaceModalSetter = Dispatch<SetStateAction<WorkspaceModalState>>;

type DashboardRecordMapper = (record: Record<string, unknown>) => DashboardListItem;

type QuickSearchPanelCopy = {
  title: string;
  modal: NonNullable<WorkspaceModalState>;
  placeholder: string;
  noun: string;
  emptyIcon: ComponentType<SVGProps<SVGSVGElement>>;
  emptyTitle: string;
  emptyDescription: string;
  hint: string;
  notFoundTitle: string;
};

const VEHICLE_PANEL_COPY: QuickSearchPanelCopy = {
  title: "Mezzi recenti",
  modal: {
    href: "/operazioni/mezzi",
    title: "Gestione mezzi",
    description: "Anagrafica, filtri e collegamenti alle schede veicolo senza uscire dalla dashboard.",
  },
  placeholder: "Cerca per nome, codice, targa o note",
  noun: "mezzi",
  emptyIcon: TruckIcon,
  emptyTitle: "Nessun mezzo registrato",
  emptyDescription: "Nessun veicolo corrisponde ai filtri correnti.",
  hint: "Appena raggiungi 3 caratteri compariranno i primi mezzi corrispondenti.",
  notFoundTitle: "Nessun mezzo trovato",
};

const ACTIVITY_PANEL_COPY: QuickSearchPanelCopy = {
  title: "Attività recenti",
  modal: {
    href: "/operazioni/attivita",
    title: "Attività operatori",
    description: "Elenco e avvio attività in modale, con contesto dashboard preservato.",
  },
  placeholder: "Cerca per catalogo, note o contenuto attività",
  noun: "attività",
  emptyIcon: RefreshIcon,
  emptyTitle: "Nessuna attività registrata",
  emptyDescription: "Nessuna attività corrisponde ai filtri correnti.",
  hint: "Appena raggiungi 3 caratteri compariranno le prime attività corrispondenti.",
  notFoundTitle: "Nessuna attività trovata",
};

const REPORT_PANEL_COPY: QuickSearchPanelCopy = {
  title: "Segnalazioni recenti",
  modal: {
    href: "/operazioni/segnalazioni",
    title: "Segnalazioni",
    description: "Segnalazioni dal campo e stato collegamento alle pratiche interne.",
  },
  placeholder: "Cerca per numero, titolo, descrizione o contenuto",
  noun: "segnalazioni",
  emptyIcon: AlertTriangleIcon,
  emptyTitle: "Nessuna segnalazione",
  emptyDescription: "Non risultano segnalazioni registrate.",
  hint: "Appena raggiungi 3 caratteri compariranno le prime segnalazioni corrispondenti.",
  notFoundTitle: "Nessuna segnalazione trovata",
};

const CASE_PANEL_COPY: QuickSearchPanelCopy = {
  title: "Pratiche recenti",
  modal: {
    href: "/operazioni/pratiche",
    title: "Pratiche interne",
    description: "Workflow pratiche, stati e assegnazioni in vista modale.",
  },
  placeholder: "Cerca per numero, titolo, descrizione o note",
  noun: "pratiche",
  emptyIcon: DocumentIcon,
  emptyTitle: "Nessuna pratica",
  emptyDescription: "Non risultano pratiche registrate.",
  hint: "Appena raggiungi 3 caratteri compariranno le prime pratiche corrispondenti.",
  notFoundTitle: "Nessuna pratica trovata",
};

function DashboardRecordList({
  items,
  toListItem,
  setWorkspaceModal,
}: {
  items: Record<string, unknown>[];
  toListItem: DashboardRecordMapper;
  setWorkspaceModal: WorkspaceModalSetter;
}) {
  return (
    <div className="max-h-[28rem] overflow-y-auto pr-1">
      <OperazioniList>
        {items.map(toListItem).map(({ key, modal, ...row }) => (
          <OperazioniListLink
            key={key}
            onClick={() => setWorkspaceModal(modal)}
            {...row}
          />
        ))}
      </OperazioniList>
    </div>
  );
}

type QuickSearchPanelProps = {
  copy: QuickSearchPanelCopy;
  searchValue: string;
  onSearchChange: (value: string) => void;
  deferredTerm: string;
  search: QuickSearchState;
  recentItems: Record<string, unknown>[];
  isLoading: boolean;
  toListItem: DashboardRecordMapper;
  setWorkspaceModal: WorkspaceModalSetter;
};

function QuickSearchResults({
  copy,
  searchValue,
  search,
  recentItems,
  isLoading,
  toListItem,
  setWorkspaceModal,
}: Omit<QuickSearchPanelProps, "onSearchChange" | "deferredTerm">) {
  const term = normalizeSearchTerm(searchValue);
  return search.error ? (
    <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{search.error}</div>
  ) : term.length === 0 ? (
    isLoading ? (
      <p className="text-sm text-gray-500">Caricamento {copy.noun} in corso.</p>
    ) : recentItems.length === 0 ? (
      <EmptyState icon={copy.emptyIcon} title={copy.emptyTitle} description={copy.emptyDescription} />
    ) : (
      <DashboardRecordList items={recentItems} toListItem={toListItem} setWorkspaceModal={setWorkspaceModal} />
    )
  ) : term.length < 3 ? (
    <EmptyState icon={SearchIcon} title="Inserisci almeno 3 caratteri" description={copy.hint} />
  ) : search.isSearching ? (
    <p className="text-sm text-gray-500">Ricerca {copy.noun} in corso per “{term}”.</p>
  ) : search.items.length === 0 ? (
    <EmptyState icon={SearchIcon} title={copy.notFoundTitle} description={`${copy.notFoundTitle} per “${term}”.`} />
  ) : (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-500">
          {search.total} risultati per <span className="font-medium text-gray-800">“{term}”</span>
        </p>
        {search.total > search.items.length ? (
          <p className="text-xs text-gray-400">Mostrati i primi {search.items.length}</p>
        ) : null}
      </div>
      <DashboardRecordList items={search.items} toListItem={toListItem} setWorkspaceModal={setWorkspaceModal} />
    </div>
  );
}

function QuickSearchPanel({ onSearchChange, deferredTerm, ...props }: QuickSearchPanelProps) {
  const { copy, search, recentItems, setWorkspaceModal } = props;
  return (
    <div className="panel-card">
      <OperazioniCollectionPanel
        title={copy.title}
        description="Usa il pulsante Apri elenco per la lista completa; clic su una riga per il dettaglio."
        count={deferredTerm.length >= 3 ? search.total : recentItems.length}
        action={
          <button
            className="btn-secondary whitespace-nowrap"
            type="button"
            aria-label={`${copy.title}: apri la gestione in modale`}
            onClick={() => openWorkspaceModal(setWorkspaceModal, copy.modal)}
          >
            Apri elenco
          </button>
        }
      >
        <QuickSearchInput value={props.searchValue} onChange={onSearchChange} placeholder={copy.placeholder} />
        <QuickSearchResults {...props} />
      </OperazioniCollectionPanel>
    </div>
  );
}

type QuickSearchPanelsGridProps = Pick<
  QuickSearchStateHook,
  "searchTerms" | "setSearchTerms" | "vehicleSearch" | "activitySearch" | "reportSearch" | "caseSearch"
> &
  Pick<DashboardRecordsState, "vehicles" | "activities" | "reports" | "cases" | "isLoading"> &
  DeferredSearchTerms & {
    setWorkspaceModal: WorkspaceModalSetter;
  };

function QuickSearchPanelsGrid({
  searchTerms,
  setSearchTerms,
  deferredVehicleSearch,
  deferredActivitySearch,
  deferredReportSearch,
  deferredCaseSearch,
  vehicleSearch,
  activitySearch,
  reportSearch,
  caseSearch,
  vehicles,
  activities,
  reports,
  cases,
  isLoading,
  setWorkspaceModal,
}: QuickSearchPanelsGridProps) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <QuickSearchPanel
        copy={VEHICLE_PANEL_COPY}
        searchValue={searchTerms.vehicles}
        onSearchChange={(value) => setSearchTerms((current) => ({ ...current, vehicles: value }))}
        deferredTerm={deferredVehicleSearch}
        search={vehicleSearch}
        recentItems={vehicles}
        isLoading={isLoading}
        toListItem={vehicleListItem}
        setWorkspaceModal={setWorkspaceModal}
      />
      <QuickSearchPanel
        copy={ACTIVITY_PANEL_COPY}
        searchValue={searchTerms.activities}
        onSearchChange={(value) => setSearchTerms((current) => ({ ...current, activities: value }))}
        deferredTerm={deferredActivitySearch}
        search={activitySearch}
        recentItems={activities}
        isLoading={isLoading}
        toListItem={activityListItem}
        setWorkspaceModal={setWorkspaceModal}
      />
      <QuickSearchPanel
        copy={REPORT_PANEL_COPY}
        searchValue={searchTerms.reports}
        onSearchChange={(value) => setSearchTerms((current) => ({ ...current, reports: value }))}
        deferredTerm={deferredReportSearch}
        search={reportSearch}
        recentItems={reports}
        isLoading={isLoading}
        toListItem={reportListItem}
        setWorkspaceModal={setWorkspaceModal}
      />
      <QuickSearchPanel
        copy={CASE_PANEL_COPY}
        searchValue={searchTerms.cases}
        onSearchChange={(value) => setSearchTerms((current) => ({ ...current, cases: value }))}
        deferredTerm={deferredCaseSearch}
        search={caseSearch}
        recentItems={cases}
        isLoading={isLoading}
        toListItem={caseListItem}
        setWorkspaceModal={setWorkspaceModal}
      />
    </div>
  );
}

function DashboardContent() {
  const [workspaceModal, setWorkspaceModal] = useState<WorkspaceModalState>(null);
  const records = useDashboardRecordsState();
  const search = useQuickSearchState();
  const autodoc = useAutodocSyncState();
  const deferred = useDeferredSearchTerms(search.searchTerms);

  useDashboardRecordsLoad(records);
  const autodocSync = useAutodocSync(autodoc);
  useQuickSearchEffects(search, deferred);

  return (
    <div className="page-stack">
      <OperazioniDashboardHero
        loadError={records.loadError}
        autodocSyncError={autodoc.autodocSyncError}
        autodocSyncJob={autodoc.autodocSyncJob}
        autodocSyncLoading={autodoc.autodocSyncLoading}
        handleAutodocSync={autodocSync.handleAutodocSync}
        totals={records.totals}
      />

      <OperazioniQuickAccess />

      <QuickSearchPanelsGrid
        searchTerms={search.searchTerms}
        setSearchTerms={search.setSearchTerms}
        deferredVehicleSearch={deferred.deferredVehicleSearch}
        deferredActivitySearch={deferred.deferredActivitySearch}
        deferredReportSearch={deferred.deferredReportSearch}
        deferredCaseSearch={deferred.deferredCaseSearch}
        vehicleSearch={search.vehicleSearch}
        activitySearch={search.activitySearch}
        reportSearch={search.reportSearch}
        caseSearch={search.caseSearch}
        vehicles={records.vehicles}
        activities={records.activities}
        reports={records.reports}
        cases={records.cases}
        isLoading={records.isLoading}
        setWorkspaceModal={setWorkspaceModal}
      />

      <OperazioniWorkspaceModal
        description={workspaceModal?.description}
        href={workspaceModal?.href ?? null}
        onClose={() => setWorkspaceModal(null)}
        open={workspaceModal != null}
        title={workspaceModal?.title ?? "Workspace"}
      />
    </div>
  );
}

export default function OperazioniDashboardPage() {
  return (
    <OperazioniModulePage
      title="Dashboard"
      description="Vista operativa di mezzi, attività, segnalazioni dal campo e pratiche interne."
    >
      {() => <DashboardContent />}
    </OperazioniModulePage>
  );
}
