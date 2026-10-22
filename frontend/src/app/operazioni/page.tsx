"use client";

import Link from "next/link";
import {
  useCallback,
  useDeferredValue,
  useEffect,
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
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { OperazioniWorkspaceModal } from "@/components/operazioni/workspace-modal";
import { SyncButton } from "@/components/ui/sync-button";
import {
  ModuleWorkspaceHero,
  ModuleWorkspaceKpiRow,
  ModuleWorkspaceKpiTile,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { EmptyState } from "@/components/ui/empty-state";
import { TruckIcon, RefreshIcon, AlertTriangleIcon, DocumentIcon, SearchIcon } from "@/components/ui/icons";
import { getVehicleAutodocSyncStatus, getVehicles, getActivities, getReports, getCases, queueVehicleAutodocSync, type VehicleAutodocSyncJob } from "@/features/operazioni/api/client";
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

type QuickSearchState = {
  items: Record<string, unknown>[];
  total: number;
  isSearching: boolean;
  error: string | null;
};

const EMPTY_QUICK_SEARCH_STATE: QuickSearchState = {
  items: [],
  total: 0,
  isSearching: false,
  error: null,
};

function normalizeSearchTerm(value: string): string {
  return value.trim();
}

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

function DashboardContent() {
  const [workspaceModal, setWorkspaceModal] = useState<WorkspaceModalState>(null);
  const [vehicles, setVehicles] = useState<Record<string, unknown>[]>([]);
  const [activities, setActivities] = useState<Record<string, unknown>[]>([]);
  const [reports, setReports] = useState<Record<string, unknown>[]>([]);
  const [cases, setCases] = useState<Record<string, unknown>[]>([]);
  const [totals, setTotals] = useState({ vehicles: 0, activities: 0, reports: 0, cases: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerms, setSearchTerms] = useState({
    vehicles: "",
    activities: "",
    reports: "",
    cases: "",
  });
  const [vehicleSearch, setVehicleSearch] = useState<QuickSearchState>(EMPTY_QUICK_SEARCH_STATE);
  const [activitySearch, setActivitySearch] = useState<QuickSearchState>(EMPTY_QUICK_SEARCH_STATE);
  const [reportSearch, setReportSearch] = useState<QuickSearchState>(EMPTY_QUICK_SEARCH_STATE);
  const [caseSearch, setCaseSearch] = useState<QuickSearchState>(EMPTY_QUICK_SEARCH_STATE);
  const [autodocSyncJob, setAutodocSyncJob] = useState<VehicleAutodocSyncJob | null>(null);
  const [autodocSyncLoading, setAutodocSyncLoading] = useState(false);
  const [autodocSyncError, setAutodocSyncError] = useState<string | null>(null);
  const deferredVehicleSearch = useDeferredValue(normalizeSearchTerm(searchTerms.vehicles));
  const deferredActivitySearch = useDeferredValue(normalizeSearchTerm(searchTerms.activities));
  const deferredReportSearch = useDeferredValue(normalizeSearchTerm(searchTerms.reports));
  const deferredCaseSearch = useDeferredValue(normalizeSearchTerm(searchTerms.cases));

  function listTotal(payload: { items?: unknown[]; total?: number }): number {
    if (typeof payload.total === "number") {
      return payload.total;
    }
    return payload.items?.length ?? 0;
  }

  const loadData = useCallback(async () => {
    try {
      const [vData, aData, rData, cData] = await Promise.all([
        getVehicles({ page_size: "5" }),
        getActivities({ page_size: "5" }),
        getReports({ page_size: "5" }),
        getCases({ page_size: "5" }),
      ]);
      setVehicles(vData.items ?? []);
      setActivities(aData.items ?? []);
      setReports(rData.items ?? []);
      setCases(cData.items ?? []);
      setTotals({
        vehicles: listTotal(vData),
        activities: listTotal(aData),
        reports: listTotal(rData),
        cases: listTotal(cData),
      });
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Errore nel caricamento dati");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadAutodocSyncStatus = useCallback(async () => {
    try {
      const payload = await getVehicleAutodocSyncStatus();
      setAutodocSyncJob(payload);
      setAutodocSyncError(null);
    } catch (error) {
      setAutodocSyncError(error instanceof Error ? error.message : "Errore stato sync AUTODOC");
    }
  }, []);

  useEffect(() => {
    void loadAutodocSyncStatus();
  }, [loadAutodocSyncStatus]);

  async function handleAutodocSync(): Promise<void> {
    setAutodocSyncLoading(true);
    try {
      const payload = await queueVehicleAutodocSync({ only_with_autodoc_url: true, force_refresh: true });
      setAutodocSyncJob(payload.job);
      setAutodocSyncError(null);
    } catch (error) {
      setAutodocSyncError(error instanceof Error ? error.message : "Errore accodamento sync AUTODOC");
    } finally {
      setAutodocSyncLoading(false);
    }
  }

  useEffect(() => {
    if (deferredVehicleSearch.length === 0) {
      setVehicleSearch(EMPTY_QUICK_SEARCH_STATE);
      return;
    }
    if (deferredVehicleSearch.length < 3) {
      setVehicleSearch(EMPTY_QUICK_SEARCH_STATE);
      return;
    }
    let cancelled = false;
    setVehicleSearch((current) => ({ ...current, isSearching: true, error: null }));
    void getVehicles({ search: deferredVehicleSearch, page_size: "5" })
      .then((payload) => {
        if (cancelled) {
          return;
        }
        setVehicleSearch({
          items: payload.items ?? [],
          total: listTotal(payload),
          isSearching: false,
          error: null,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setVehicleSearch({
          items: [],
          total: 0,
          isSearching: false,
          error: error instanceof Error ? error.message : "Errore ricerca mezzi",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [deferredVehicleSearch]);

  useEffect(() => {
    if (deferredActivitySearch.length === 0) {
      setActivitySearch(EMPTY_QUICK_SEARCH_STATE);
      return;
    }
    if (deferredActivitySearch.length < 3) {
      setActivitySearch(EMPTY_QUICK_SEARCH_STATE);
      return;
    }
    let cancelled = false;
    setActivitySearch((current) => ({ ...current, isSearching: true, error: null }));
    void getActivities({ search: deferredActivitySearch, page_size: "5" })
      .then((payload) => {
        if (cancelled) {
          return;
        }
        setActivitySearch({
          items: payload.items ?? [],
          total: listTotal(payload),
          isSearching: false,
          error: null,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setActivitySearch({
          items: [],
          total: 0,
          isSearching: false,
          error: error instanceof Error ? error.message : "Errore ricerca attività",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [deferredActivitySearch]);

  useEffect(() => {
    if (deferredReportSearch.length === 0) {
      setReportSearch(EMPTY_QUICK_SEARCH_STATE);
      return;
    }
    if (deferredReportSearch.length < 3) {
      setReportSearch(EMPTY_QUICK_SEARCH_STATE);
      return;
    }
    let cancelled = false;
    setReportSearch((current) => ({ ...current, isSearching: true, error: null }));
    void getReports({ search: deferredReportSearch, page_size: "5" })
      .then((payload) => {
        if (cancelled) {
          return;
        }
        setReportSearch({
          items: payload.items ?? [],
          total: listTotal(payload),
          isSearching: false,
          error: null,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setReportSearch({
          items: [],
          total: 0,
          isSearching: false,
          error: error instanceof Error ? error.message : "Errore ricerca segnalazioni",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [deferredReportSearch]);

  useEffect(() => {
    if (deferredCaseSearch.length === 0) {
      setCaseSearch(EMPTY_QUICK_SEARCH_STATE);
      return;
    }
    if (deferredCaseSearch.length < 3) {
      setCaseSearch(EMPTY_QUICK_SEARCH_STATE);
      return;
    }
    let cancelled = false;
    setCaseSearch((current) => ({ ...current, isSearching: true, error: null }));
    void getCases({ search: deferredCaseSearch, page_size: "5" })
      .then((payload) => {
        if (cancelled) {
          return;
        }
        setCaseSearch({
          items: payload.items ?? [],
          total: listTotal(payload),
          isSearching: false,
          error: null,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setCaseSearch({
          items: [],
          total: 0,
          isSearching: false,
          error: error instanceof Error ? error.message : "Errore ricerca pratiche",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [deferredCaseSearch]);

  return (
    <div className="page-stack">
      <ModuleWorkspaceHero
        badge={
          <>
            <TruckIcon className="h-3.5 w-3.5" />
            Workspace Operazioni
          </>
        }
        title="Console operativa per mezzi, attività sul campo, segnalazioni e pratiche interne."
        description="Qui restano concentrati elenchi recenti, accesso rapido alle mini-app e alle viste elenco complete del modulo."
        actions={
          <>
            {loadError ? (
              <ModuleWorkspaceNoticeCard title="Caricamento non riuscito" description={loadError} tone="danger" />
            ) : (
              <ModuleWorkspaceNoticeCard
                title="Dati di sintesi"
                description="I conteggi riflettono i totali restituiti dalle API; le tabelle sotto mostrano le ultime righe caricate."
              />
            )}
            <ModuleWorkspaceNoticeCard
              title="Sync AUTODOC"
              description={
                autodocSyncError
                  ? autodocSyncError
                  : autodocSyncJob
                    ? `Ultimo job ${autodocSyncJob.status}. Synced ${autodocSyncJob.records_synced ?? 0}, skip ${autodocSyncJob.records_skipped ?? 0}, errori ${autodocSyncJob.records_errors ?? 0}.`
                    : "Nessun job AUTODOC eseguito."
              }
              tone={autodocSyncError ? "danger" : "neutral"}
            />
            <div className="flex flex-wrap gap-2">
              <Link className="btn-secondary" href="/operazioni/attivita">
                <RefreshIcon className="h-4 w-4" />
                Apri attività
              </Link>
              <Link className="btn-primary" href="/operazioni/mezzi">
                <TruckIcon className="h-4 w-4" />
                Apri mezzi
              </Link>
              <SyncButton
                loading={autodocSyncLoading}
                onClick={() => void handleAutodocSync()}
                label="Sincronizza dettagli automezzi"
              />
            </div>
          </>
        }
      >
        <ModuleWorkspaceKpiRow>
          <ModuleWorkspaceKpiTile label="Mezzi" variant="emerald" value={totals.vehicles} hint="registrati nel modulo" />
          <ModuleWorkspaceKpiTile label="Attività" value={totals.activities} hint="workflow operatori" />
          <ModuleWorkspaceKpiTile label="Segnalazioni" value={totals.reports} hint="dal campo" />
          <ModuleWorkspaceKpiTile label="Pratiche" variant="amber" value={totals.cases} hint="case nel modulo" />
        </ModuleWorkspaceKpiRow>
      </ModuleWorkspaceHero>

      <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
        <div className="border-b border-[#edf1eb] bg-[linear-gradient(135deg,_rgba(29,78,53,0.06),_rgba(255,255,255,0.92))] px-6 py-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#e8f2ec] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#1D4E35]">
            <TruckIcon className="h-3.5 w-3.5" />
            Accesso rapido
          </div>
          <p className="mt-3 text-lg font-semibold text-gray-900">Strumenti per il personale sul campo</p>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">
            Mini-app mobile-first, monitoraggio quota storage e sincronizzazione bozze offline.
          </p>
        </div>
        <div className="p-6">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <Link
              href="/operazioni/miniapp"
              className="group rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3 text-left transition hover:border-[#c8d8ce] hover:bg-white"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#1D4E35] shadow-sm ring-1 ring-[#dfe8e2] transition group-hover:bg-[#edf5f0]">
                  <TruckIcon className="h-[18px] w-[18px]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">Mini-app operatori</p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-gray-500">Interfaccia mobile-first per avvio e chiusura attività sul campo.</p>
                </div>
              </div>
            </Link>
            <Link
              href="/operazioni/storage"
              className="group rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3 text-left transition hover:border-[#c8d8ce] hover:bg-white"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#1D4E35] shadow-sm ring-1 ring-[#dfe8e2] transition group-hover:bg-[#edf5f0]">
                  <SearchIcon className="h-[18px] w-[18px]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">Storage allegati</p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-gray-500">Quota, utilizzo e alert sulle soglie di archiviazione.</p>
                </div>
              </div>
            </Link>
            <Link
              href="/operazioni/miniapp/bozze"
              className="group rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3 text-left transition hover:border-[#c8d8ce] hover:bg-white"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#1D4E35] shadow-sm ring-1 ring-[#dfe8e2] transition group-hover:bg-[#edf5f0]">
                  <DocumentIcon className="h-[18px] w-[18px]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">Bozze locali</p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-gray-500">Sincronizzazione con il backend quando torna la connettività.</p>
                </div>
              </div>
            </Link>
          </div>
        </div>
      </article>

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
