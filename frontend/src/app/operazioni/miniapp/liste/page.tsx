"use client";

import Link from "next/link";
import {
  OperazioniBreadcrumb,
  OperazioniDetailHero,
  OperazioniHeroNotice,
  OperazioniMetricStrip,
} from "@/components/operazioni/collection-layout";
import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";
import { MetricCard } from "@/components/ui/metric-card";

import { ListePersonaliToolbar, PersonalListsGrid } from "./liste-personali-sections";
import { useListePersonaliData, usePersonalListFilters } from "./use-liste-personali-data";

const connectionCopy = {
  online: { status: "Online", tone: "bg-emerald-50 text-emerald-700" },
  offline: { status: "Offline", tone: "bg-amber-50 text-amber-700" },
};

function ListePersonaliContent({ currentUserId }: { currentUserId: number }) {
  const data = useListePersonaliData(currentUserId);
  const lists = usePersonalListFilters(data.activities, data.reports, data.cases, data.search);

  const showActivities = data.focus === "" || data.focus === "activities";
  const showReports = data.focus === "" || data.focus === "reports";
  const showCases = data.focus === "" || data.focus === "cases";
  const connection = data.isOnline ? connectionCopy.online : connectionCopy.offline;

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
        <MetricCard
          label="Attività aperte"
          value={lists.filteredActivities.length}
          sub="In corso per operatore"
          variant={lists.filteredActivities.length > 0 ? "warning" : "default"}
        />
        <MetricCard label="Segnalazioni inviate" value={lists.filteredReports.length} sub="Ultime create dall'utente" />
        <MetricCard
          label="Pratiche assegnate"
          value={lists.filteredCases.length}
          sub="Da seguire o chiudere"
          variant={lists.filteredCases.length > 0 ? "danger" : "default"}
        />
      </OperazioniMetricStrip>

      {data.error ? <p className="text-sm text-red-700">{data.error}</p> : null}

      <ListePersonaliToolbar
        search={data.search}
        setSearch={data.setSearch}
        focus={data.focus}
        setFocus={data.setFocus}
        isRefreshing={data.isRefreshing}
        setIsRefreshing={data.setIsRefreshing}
        loadData={data.loadData}
      />

      <PersonalListsGrid
        showActivities={showActivities}
        showReports={showReports}
        showCases={showCases}
        filteredActivities={lists.filteredActivities}
        filteredReports={lists.filteredReports}
        filteredCases={lists.filteredCases}
        isLoading={data.isLoading}
        isFiltered={lists.isFiltered}
      />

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
