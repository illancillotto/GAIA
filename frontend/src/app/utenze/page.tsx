"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { UtenzeModulePage } from "@/components/utenze/utenze-module-page";
import {
  DocumentSummaryModal,
  RecentJobsPanel,
  RecentSubjectsPanel,
  SubjectSearchPanel,
  UtenzeDashboardHero,
} from "@/components/utenze/dashboard/dashboard-sections";
import {
  createUtenzeDashboardActions,
  useUtenzeDashboardLoad,
  useUtenzeDashboardState,
  useUtenzeSubjectSearch,
} from "@/components/utenze/dashboard/use-utenze-dashboard-data";

function DashboardContent({ token }: { token: string }) {
  const searchParams = useSearchParams();
  const state = useUtenzeDashboardState(searchParams);
  const load = useUtenzeDashboardLoad(token, state);
  useUtenzeSubjectSearch(token, state);
  const actions = createUtenzeDashboardActions(state, token);

  return (
    <div className="page-stack">
      {state.selectedSubject ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 px-3 py-5 backdrop-blur-sm xl:px-5">
          <div className="flex h-full max-h-[95vh] w-full max-w-[min(1600px,98vw)] flex-col overflow-hidden rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
            <div className="flex items-center justify-between gap-4 border-b border-gray-100 bg-white px-6 py-4">
              <div className="min-w-0">
                <p className="section-title">Dettaglio soggetto</p>
                <p className="mt-1 truncate text-sm text-gray-500">{state.selectedSubject.display_name}</p>
              </div>
              <div className="flex items-center gap-3">
                <Link className="btn-secondary" href={`/utenze/${state.selectedSubject.id}`} target="_blank">
                  Apri pagina
                </Link>
                <button className="btn-secondary" type="button" onClick={() => state.setSelectedSubject(null)}>
                  Chiudi
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-hidden bg-[#f4f7f5] p-4 xl:px-5 xl:py-5">
              <iframe
                key={state.selectedSubject.id}
                src={`/utenze/${state.selectedSubject.id}?embedded=1`}
                title={`Dettaglio ${state.selectedSubject.display_name}`}
                className="h-full w-full rounded-2xl border border-gray-200 bg-white shadow-sm"
              />
            </div>
          </div>
        </div>
      ) : null}

      {state.isDocumentSummaryOpen ? (
        <DocumentSummaryModal
          isLoadingDocumentSummary={state.isLoadingDocumentSummary}
          documentSummaryError={state.documentSummaryError}
          documentSummary={state.documentSummary}
          setIsDocumentSummaryOpen={state.setIsDocumentSummaryOpen}
          setSelectedSubject={state.setSelectedSubject}
        />
      ) : null}

      <UtenzeDashboardHero
        stats={state.stats}
        jobs={state.jobs}
        loadError={state.loadError}
        token={token}
        loadDashboardData={load.loadDashboardData}
        handleOpenDocumentSummary={actions.handleOpenDocumentSummary}
      />

      <SubjectSearchPanel
        searchTerm={state.searchTerm}
        setSearchTerm={state.setSearchTerm}
        searchError={state.searchError}
        normalizedSearchTerm={state.normalizedSearchTerm}
        canSearch={state.canSearch}
        isSearching={state.isSearching}
        searchResults={state.searchResults}
        searchTotal={state.searchTotal}
        setSelectedSubject={state.setSelectedSubject}
      />

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.9fr]">
        <RecentSubjectsPanel isLoading={state.isLoading} subjects={state.subjects} setSelectedSubject={state.setSelectedSubject} />

        <RecentJobsPanel isLoading={state.isLoading} jobs={state.jobs} />
      </div>
    </div>
  );
}

export default function AnagraficaPage() {
  return (
    <UtenzeModulePage
      title="Dashboard"
      description="Vista sintetica del registro soggetti, dello stato import archivio e della qualità del dato Utenze."
    >
      {({ token }) => <DashboardContent token={token} />}
    </UtenzeModulePage>
  );
}
