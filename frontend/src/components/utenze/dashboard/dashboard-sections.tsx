"use client";

import Link from "next/link";
import type { Dispatch, SetStateAction } from "react";

import { UtenzeCreateSubjectTrigger } from "@/components/utenze/utenze-create-subject-trigger";
import {
  ModuleWorkspaceHero,
  ModuleWorkspaceKpiRow,
  ModuleWorkspaceKpiTile,
  ModuleWorkspaceMiniStat,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon, FolderIcon, RefreshIcon, SearchIcon, UserIcon } from "@/components/ui/icons";
import { formatDateTime } from "@/lib/presentation";
import type { UtenzeDocumentSummary, UtenzeImportJob, UtenzeStats, UtenzeSubjectListItem } from "@/types/api";

type SelectedSubjectSetter = Dispatch<SetStateAction<UtenzeSubjectListItem | null>>;

function badgeTone(value: string): string {
  switch (value) {
    case "person":
    case "active":
    case "completed":
      return "bg-emerald-50 text-emerald-700";
    case "company":
      return "bg-sky-50 text-sky-700";
    case "inactive":
    case "failed":
      return "bg-rose-50 text-rose-700";
    default:
      return "bg-amber-50 text-amber-700";
  }
}

type SubjectRowButtonProps = {
  subject: UtenzeSubjectListItem;
  paddingClassName: string;
  onSelect: (subject: UtenzeSubjectListItem) => void;
};

function SubjectRowButton({ subject, paddingClassName, onSelect }: SubjectRowButtonProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(subject)}
      className={`flex w-full items-center justify-between rounded-lg border border-gray-100 ${paddingClassName} text-left transition hover:bg-gray-50`}
    >
      <div>
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-gray-900">{subject.display_name}</p>
          <span className={`rounded-full px-2 py-1 text-[11px] font-medium ${badgeTone(subject.subject_type)}`}>
            {subject.subject_type.toUpperCase()}
          </span>
        </div>
        <p className="mt-1 text-xs text-gray-500">
          {subject.codice_fiscale || subject.partita_iva || "Identificativo non disponibile"} · {subject.document_count} documenti · {subject.nas_folder_letter || "?"}
        </p>
      </div>
      <span className={`rounded-full px-2 py-1 text-[11px] font-medium ${subject.requires_review ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-600"}`}>
        {subject.requires_review ? "Review" : "OK"}
      </span>
    </button>
  );
}

// Le tre card del riepilogo erano identiche salvo etichetta, valore e colore del valore.
function SummaryCountCard({ label, value, valueClassName }: { label: string; value: number; valueClassName: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
      <p className="text-xs uppercase tracking-widest text-gray-400">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${valueClassName}`}>{value}</p>
    </div>
  );
}

type UnclassifiedDocument = UtenzeDocumentSummary["recent_unclassified"][number];

// Funzione pura senza decisioni: stesso oggetto (stesse chiavi nello stesso ordine) costruito prima inline nel click.
function subjectFromUnclassifiedDocument(item: UnclassifiedDocument): UtenzeSubjectListItem {
  return {
    id: item.subject_id,
    subject_type: "unknown",
    status: "active",
    source_system: "gaia",
    source_external_id: null,
    source_name_raw: item.subject_display_name,
    display_name: item.subject_display_name,
    codice_fiscale: null,
    partita_iva: null,
    nas_folder_path: null,
    nas_folder_letter: null,
    requires_review: true,
    imported_at: null,
    document_count: 0,
    created_at: item.created_at,
    updated_at: item.created_at,
  };
}

type DocumentSummaryModalProps = {
  isLoadingDocumentSummary: boolean;
  documentSummaryError: string | null;
  documentSummary: UtenzeDocumentSummary | null;
  setIsDocumentSummaryOpen: Dispatch<SetStateAction<boolean>>;
  setSelectedSubject: SelectedSubjectSetter;
};

export function DocumentSummaryModal({
  isLoadingDocumentSummary,
  documentSummaryError,
  documentSummary,
  setIsDocumentSummaryOpen,
  setSelectedSubject,
}: DocumentSummaryModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6">
      <div className="flex h-full max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-6 py-4">
          <div>
            <p className="section-title">Riepilogo documenti</p>
            <p className="mt-1 text-sm text-gray-500">Dettaglio classificazione e ultimi documenti non classificati.</p>
          </div>
          <div className="flex items-center gap-3">
            <Link className="btn-secondary" href="/utenze/import#utenze-soggetti" target="_blank">
              Apri pagina
            </Link>
            <button className="btn-secondary" type="button" onClick={() => setIsDocumentSummaryOpen(false)}>
              Chiudi
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          {isLoadingDocumentSummary ? <p className="text-sm text-gray-500">Caricamento riepilogo documenti...</p> : null}
          {documentSummaryError ? <p className="text-sm text-red-600">{documentSummaryError}</p> : null}
          {!isLoadingDocumentSummary && !documentSummaryError && documentSummary ? (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-3">
                <SummaryCountCard label="Totale documenti" value={documentSummary.total_documents} valueClassName="text-gray-900" />
                <SummaryCountCard label="Classificati" value={documentSummary.classified_documents} valueClassName="text-emerald-700" />
                <SummaryCountCard label="Non classificati" value={documentSummary.documents_unclassified} valueClassName="text-amber-600" />
              </div>

              <div>
                <p className="section-title">Classificazione per categoria</p>
                <div className="mt-4 space-y-3">
                  {documentSummary.by_doc_type.map((bucket) => (
                    <div key={bucket.doc_type} className="flex items-center justify-between rounded-lg border border-gray-100 px-4 py-3">
                      <span className="text-sm font-medium text-gray-900">{bucket.doc_type}</span>
                      <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">{bucket.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="section-title">Ultimi non classificati</p>
                {documentSummary.recent_unclassified.length === 0 ? (
                  <p className="mt-4 text-sm text-gray-500">Nessun documento non classificato.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {documentSummary.recent_unclassified.map((item) => (
                      <button
                        key={item.document_id}
                        type="button"
                        onClick={() => {
                          setIsDocumentSummaryOpen(false);
                          setSelectedSubject(subjectFromUnclassifiedDocument(item));
                        }}
                        className="flex w-full items-center justify-between rounded-lg border border-gray-100 px-4 py-3 text-left transition hover:bg-gray-50"
                      >
                        <div>
                          <p className="text-sm font-medium text-gray-900">{item.filename}</p>
                          <p className="mt-1 text-xs text-gray-500">{item.subject_display_name}</p>
                        </div>
                        <span className="text-xs text-gray-400">{formatDateTime(item.created_at)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// I tre contatori decessi erano identici salvo etichette e valore; il tono dipendeva sempre dal valore mostrato.
function DeceasedMiniStat({ eyebrow, value, description }: { eyebrow: string; value: number; description: string }) {
  return (
    <ModuleWorkspaceMiniStat
      eyebrow={eyebrow}
      value={value}
      description={description}
      tone={value > 0 ? "warning" : "default"}
      compact
    />
  );
}

type UtenzeDashboardHeroActionsProps = {
  loadError: string | null;
  token: string;
  loadDashboardData: () => Promise<void>;
  handleOpenDocumentSummary: () => Promise<void>;
};

function UtenzeDashboardHeroActions({ loadError, token, loadDashboardData, handleOpenDocumentSummary }: UtenzeDashboardHeroActionsProps) {
  return (
    <>
      {loadError ? (
        <ModuleWorkspaceNoticeCard compact title="Caricamento non riuscito" description={loadError} tone="danger" />
      ) : (
        <ModuleWorkspaceNoticeCard
          compact
          title="Panoramica documenti"
          description="Apri il pannello dedicato per classificati, non classificati e ultimi file senza tipo."
        />
      )}
      <div className="flex flex-wrap gap-2">
        <UtenzeCreateSubjectTrigger
          token={token}
          buttonClassName="inline-flex items-center gap-2"
          buttonContent={
            <>
              <UserIcon className="h-4 w-4" />
              Crea nuovo utente
            </>
          }
          onCreated={async () => {
            await loadDashboardData();
          }}
        />
        <Link className="btn-primary" href="/utenze/import">
          <RefreshIcon className="h-4 w-4" />
          Crea snapshot
        </Link>
        <button className="btn-primary" type="button" onClick={() => void handleOpenDocumentSummary()}>
          <DocumentIcon className="h-4 w-4" />
          Riepilogo documenti
        </button>
      </div>
    </>
  );
}

type UtenzeDashboardHeroProps = UtenzeDashboardHeroActionsProps & {
  stats: UtenzeStats;
  jobs: UtenzeImportJob[];
};

export function UtenzeDashboardHero({
  stats,
  jobs,
  loadError,
  token,
  loadDashboardData,
  handleOpenDocumentSummary,
}: UtenzeDashboardHeroProps) {
  return (
    <ModuleWorkspaceHero
      compact
      badge={
        <>
          <UserIcon className="h-3.5 w-3.5" />
          Workspace Utenze
        </>
      }
      title="Registro soggetti, documenti classificati e snapshot dell’archivio NAS."
      description="Ricerca rapida, indicatori di qualità dati e accesso alle liste complete per operare su PF, PG e allegati."
      actions={
        <UtenzeDashboardHeroActions
          loadError={loadError}
          token={token}
          loadDashboardData={loadDashboardData}
          handleOpenDocumentSummary={handleOpenDocumentSummary}
        />
      }
    >
      <ModuleWorkspaceKpiRow compact>
        <ModuleWorkspaceKpiTile
          label="Soggetti"
          variant="emerald"
          value={stats.total_subjects}
          hint={`${stats.total_persons} PF · ${stats.total_companies} PG`}
          compact
        />
        <ModuleWorkspaceKpiTile
          label="Documenti"
          value={stats.total_documents}
          hint={`${stats.documents_unclassified} non classificati`}
          compact
        />
        <ModuleWorkspaceKpiTile
          label="Da revisionare"
          variant={stats.requires_review > 0 ? "amber" : "default"}
          value={stats.requires_review}
          hint="warning / classificazione incerta"
          compact
        />
        <ModuleWorkspaceKpiTile
          label="Import recenti"
          value={jobs.length}
          hint={`${jobs.filter((job) => job.status === "completed").length} completi`}
          compact
        />
      </ModuleWorkspaceKpiRow>
      <div className="mt-3 grid gap-3 lg:grid-cols-4">
        <ModuleWorkspaceNoticeCard
          title="Monitor decessi ANPR"
          description="Conteggi aggiornati dal job schedulato sui soli soggetti a ruolo dell'anno operativo."
          tone={stats.deceased_updates_last_24h > 0 ? "warning" : "neutral"}
          compact
        />
        <DeceasedMiniStat eyebrow="Ultime 24h" value={stats.deceased_updates_last_24h} description="Deceduti rilevati nelle ultime 24 ore" />
        <DeceasedMiniStat eyebrow="Mese corrente" value={stats.deceased_updates_current_month} description="Deceduti rilevati nel mese corrente" />
        <DeceasedMiniStat eyebrow="Anno corrente" value={stats.deceased_updates_current_year} description="Deceduti rilevati dall'inizio dell'anno" />
      </div>
    </ModuleWorkspaceHero>
  );
}

type SubjectSearchPanelProps = {
  searchTerm: string;
  setSearchTerm: Dispatch<SetStateAction<string>>;
  searchError: string | null;
  normalizedSearchTerm: string;
  canSearch: boolean;
  isSearching: boolean;
  searchResults: UtenzeSubjectListItem[];
  searchTotal: number;
  setSelectedSubject: SelectedSubjectSetter;
};

export function SubjectSearchPanel({
  searchTerm,
  setSearchTerm,
  searchError,
  normalizedSearchTerm,
  canSearch,
  isSearching,
  searchResults,
  searchTotal,
  setSelectedSubject,
}: SubjectSearchPanelProps) {
  return (
    <article className="panel-card">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="section-title">Ricerca soggetti</p>
          <p className="section-copy">Inserisci almeno 3 lettere del nome, cognome o ragione sociale per trovare subito i record.</p>
        </div>
        <Link href="/utenze/import#utenze-soggetti" className="text-sm font-medium text-[#1D4E35]">
          Ricerca avanzata
        </Link>
      </div>

      <label className="block">
        <span className="sr-only">Cerca soggetto</span>
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <SearchIcon className="h-5 w-5 text-gray-400" />
          <input
            type="search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Es. ROS, BIA, IMM..."
            className="w-full border-0 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
          />
        </div>
      </label>

      <div className="mt-4">
        {searchError ? (
          <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{searchError}</div>
        ) : normalizedSearchTerm.length === 0 ? (
          <EmptyState icon={SearchIcon} title="Ricerca pronta" description="Digita le prime 3 lettere per vedere i soggetti corrispondenti." />
        ) : !canSearch ? (
          <EmptyState icon={SearchIcon} title="Inserisci almeno 3 lettere" description="Appena raggiungi 3 caratteri il sistema lancia la ricerca." />
        ) : isSearching ? (
          <p className="text-sm text-gray-500">Ricerca in corso per “{normalizedSearchTerm}”.</p>
        ) : searchResults.length === 0 ? (
          <EmptyState icon={SearchIcon} title="Nessun risultato" description={`Nessun soggetto trovato per “${normalizedSearchTerm}”.`} />
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-gray-500">
                {searchTotal} risultati per <span className="font-medium text-gray-800">“{normalizedSearchTerm}”</span>
              </p>
              {searchTotal > searchResults.length ? (
                <p className="text-xs text-gray-400">Mostrati i primi {searchResults.length}</p>
              ) : null}
            </div>

            {searchResults.map((subject) => (
              <SubjectRowButton key={subject.id} subject={subject} paddingClassName="px-4 py-3" onSelect={setSelectedSubject} />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

// Le testate dei due pannelli recenti erano identiche salvo titolo, descrizione e link.
function RecentPanelHeading({ title, copy, href, linkLabel }: { title: string; copy: string; href: string; linkLabel: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div>
        <p className="section-title">{title}</p>
        <p className="section-copy">{copy}</p>
      </div>
      <Link href={href} className="text-sm font-medium text-[#1D4E35]">
        {linkLabel}
      </Link>
    </div>
  );
}

type RecentSubjectsPanelProps = {
  isLoading: boolean;
  subjects: UtenzeSubjectListItem[];
  setSelectedSubject: SelectedSubjectSetter;
};

export function RecentSubjectsPanel({ isLoading, subjects, setSelectedSubject }: RecentSubjectsPanelProps) {
  return (
    <article className="panel-card p-5">
      <RecentPanelHeading
        title="Soggetti recenti"
        copy="Ultimi record creati o aggiornati nel dominio Utenze."
        href="/utenze/import#utenze-soggetti"
        linkLabel="Lista completa"
      />

      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento soggetti in corso.</p>
      ) : subjects.length === 0 ? (
        <EmptyState icon={UserIcon} title="Nessun soggetto disponibile" description="Crea uno snapshot dell’archivio NAS o inserisci una scheda manuale per iniziare." />
      ) : (
        <div className="space-y-3">
          {subjects.map((subject) => (
            <SubjectRowButton key={subject.id} subject={subject} paddingClassName="px-3 py-2.5" onSelect={setSelectedSubject} />
          ))}
        </div>
      )}
    </article>
  );
}

export function RecentJobsPanel({ isLoading, jobs }: { isLoading: boolean; jobs: UtenzeImportJob[] }) {
  return (
    <article className="panel-card p-5">
      <RecentPanelHeading
        title="Snapshot recenti"
        copy="Storico breve delle acquisizioni di staging archivio."
        href="/utenze/import"
        linkLabel="Apri wizard"
      />

      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento import in corso.</p>
      ) : jobs.length === 0 ? (
        <EmptyState icon={FolderIcon} title="Nessuno snapshot disponibile" description="Le acquisizioni di staging compariranno qui dopo il primo salvataggio." />
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <div key={job.job_id} className="rounded-lg border border-gray-100 px-3 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-gray-900">{job.letter === "ALL" ? "Archivio completo" : `Lettera ${job.letter || "?"}`}</p>
                <span className={`rounded-full px-2 py-1 text-[11px] font-medium ${badgeTone(job.status)}`}>
                  {job.status}
                </span>
              </div>
              <p className="mt-2 text-xs text-gray-500">
                {job.imported_ok} importati · {job.imported_errors} errori · {job.warning_count} warning
              </p>
              <p className="mt-1 text-xs text-gray-400">{formatDateTime(job.completed_at || job.created_at)}</p>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
