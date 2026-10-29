"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  OperazioniBreadcrumb,
  OperazioniDetailHero,
  OperazioniHeroNotice,
  OperazioniMetricStrip,
  OperazioniToolbar,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { AlertTriangleIcon, DocumentIcon, RefreshIcon } from "@/components/ui/icons";
import { MetricCard } from "@/components/ui/metric-card";
import { getActivities, getCases, getReports } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

import {
  type ActivityItem,
  type CaseItem,
  type ReportItem,
  renderActivityLink,
  renderCaseLink,
  renderReportLink,
} from "./personal-list-links";
import { PersonalListPanel } from "./personal-list-panel";

const connectionCopy = {
  online: { status: "Online", tone: "bg-emerald-50 text-emerald-700" },
  offline: { status: "Offline", tone: "bg-amber-50 text-amber-700" },
};

function itemsOf<T>(payload: unknown): T[] {
  const items = (payload as { items?: T[] }).items;
  return Array.isArray(items) ? items : [];
}

function filterBySearch<T>(items: T[], normalizedSearch: string, fields: (keyof T)[]): T[] {
  if (!normalizedSearch) {
    return items;
  }
  return items.filter((item) =>
    fields
      .map((field) => item[field])
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedSearch)),
  );
}

function ListePersonaliContent({ currentUserId }: { currentUserId: number }) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [focus, setFocus] = useState("");

  useEffect(() => {
    const syncStatus = () => setIsOnline(window.navigator.onLine);
    syncStatus();
    window.addEventListener("online", syncStatus);
    window.addEventListener("offline", syncStatus);
    return () => {
      window.removeEventListener("online", syncStatus);
      window.removeEventListener("offline", syncStatus);
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [activitiesData, reportsData, casesData] = await Promise.all([
        getActivities({ page_size: "6", operator_user_id: String(currentUserId), status: "in_progress" }),
        getReports({ page_size: "6", reporter_user_id: String(currentUserId) }),
        getCases({ page_size: "6", assigned_to_user_id: String(currentUserId) }),
      ]);
      setActivities(itemsOf<ActivityItem>(activitiesData));
      setReports(itemsOf<ReportItem>(reportsData));
      setCases(itemsOf<CaseItem>(casesData));
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento liste personali"));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const normalizedSearch = search.trim().toLowerCase();
  const isFiltered = normalizedSearch !== "";

  const filteredActivities = useMemo(() => filterBySearch(activities, normalizedSearch, ["id", "status", "started_at"]), [activities, normalizedSearch]);
  const filteredReports = useMemo(() => filterBySearch(reports, normalizedSearch, ["id", "title", "report_number", "status"]), [reports, normalizedSearch]);
  const filteredCases = useMemo(() => filterBySearch(cases, normalizedSearch, ["id", "title", "case_number", "status"]), [cases, normalizedSearch]);

  const showActivities = focus === "" || focus === "activities";
  const showReports = focus === "" || focus === "reports";
  const showCases = focus === "" || focus === "cases";
  const connection = isOnline ? connectionCopy.online : connectionCopy.offline;

  return (
    <div className="page-stack">
      <OperazioniBreadcrumb
        items={[
          { label: "Operazioni", href: "/operazioni" },
          { label: "Mini-app", href: "/operazioni/miniapp" },
          { label: "Liste personali" },
        ]}
      />

      <OperazioniDetailHero
        eyebrow="My workset"
        title="Attività, segnalazioni e pratiche direttamente legate all'operatore corrente."
        description="Vista compatta per leggere subito cosa è in corso, cosa è stato segnalato e quali pratiche risultano assegnate."
        status={connection.status}
        statusTone={connection.tone}
      >
        <OperazioniHeroNotice
          title="Perimetro dati"
          description="Le liste usano solo filtri utente già esposti dal backend: attività dell'operatore, segnalazioni inviate e pratiche assegnate."
          tone="default"
        />
      </OperazioniDetailHero>

      <OperazioniMetricStrip>
        <MetricCard label="Attività aperte" value={filteredActivities.length} sub="In corso per operatore" variant={filteredActivities.length > 0 ? "warning" : "default"} />
        <MetricCard label="Segnalazioni inviate" value={filteredReports.length} sub="Ultime create dall'utente" />
        <MetricCard label="Pratiche assegnate" value={filteredCases.length} sub="Da seguire o chiudere" variant={filteredCases.length > 0 ? "danger" : "default"} />
      </OperazioniMetricStrip>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}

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

      <div className="flex flex-wrap gap-3">
        <Link href="/operazioni/miniapp" className="btn-secondary">
          Torna alla Mini-App
        </Link>
        <Link href="/operazioni" className="btn-secondary">
          Dashboard Operazioni
        </Link>
      </div>
    </div>
  );
}

export default function MiniAppListePersonaliPage() {
  return (
    <OperazioniModulePage
      title="Liste personali"
      description="Vista personale di attività, segnalazioni e pratiche per operatore."
      breadcrumb="Mini-app"
    >
      {({ currentUser }) => <ListePersonaliContent currentUserId={currentUser.id} />}
    </OperazioniModulePage>
  );
}
