"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { RiordinoAppealPanel } from "@/components/riordino/appeals/appeal-panel";
import { RiordinoDocumentPanel } from "@/components/riordino/documents/document-panel";
import { RiordinoGisPanel } from "@/components/riordino/gis/gis-panel";
import { RiordinoIssuePanel } from "@/components/riordino/issues/issue-panel";
import { RiordinoPracticePhaseCard, RiordinoPracticeSummaryCard } from "@/components/riordino/practice-detail/practice-detail-cards";
import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import { formatRiordinoLabel } from "@/components/riordino/shared/format";
import { RiordinoTimelinePanel } from "@/components/riordino/timeline/timeline-panel";
import { RiordinoStepCard } from "@/components/riordino/workflow/step-card";
import { RiordinoWorkflowStepper } from "@/components/riordino/workflow/workflow-stepper";
import {
  completeRiordinoPhase,
  downloadRiordinoPracticeDossier,
  downloadRiordinoPracticeSummary,
  getRiordinoPractice,
  listRiordinoAppeals,
  listRiordinoDocuments,
  listRiordinoEvents,
  listRiordinoGisLinks,
  listRiordinoIssues,
  listRiordinoParcels,
  startRiordinoPhase,
} from "@/lib/riordino-api";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { errorMessageOr } from "@/lib/presentation";
import type {
  RiordinoAppeal,
  RiordinoDocument,
  RiordinoEvent,
  RiordinoGisLink,
  RiordinoIssue,
  RiordinoParcelLink,
  RiordinoPracticeDetail,
} from "@/types/riordino";

type WorkspaceTab = "documents" | "issues" | "appeals" | "gis" | "timeline";

const tabs: { id: WorkspaceTab; label: string }[] = [
  { id: "documents", label: "Documenti" },
  { id: "issues", label: "Issue" },
  { id: "appeals", label: "Ricorsi" },
  { id: "gis", label: "GIS" },
  { id: "timeline", label: "Timeline" },
];

const exportTargets = {
  summary: { download: downloadRiordinoPracticeSummary, suffix: "summary.csv", fallback: "Impossibile esportare il riepilogo CSV" },
  dossier: { download: downloadRiordinoPracticeDossier, suffix: "dossier.zip", fallback: "Impossibile esportare il dossier ZIP" },
} as const;

const phaseActions = {
  start: { run: (token: string, practiceId: string, phaseId: string) => startRiordinoPhase(token, practiceId, phaseId), fallback: "Impossibile avviare la fase" },
  complete: { run: (token: string, practiceId: string, phaseId: string) => completeRiordinoPhase(token, practiceId, phaseId, {}), fallback: "Impossibile completare la fase" },
} as const;

export function RiordinoPracticeDetailView({ token, practiceId }: { token: string; practiceId: string }) {
  const [practice, setPractice] = useState<RiordinoPracticeDetail | null>(null);
  const [appeals, setAppeals] = useState<RiordinoAppeal[]>([]);
  const [issues, setIssues] = useState<RiordinoIssue[]>([]);
  const [documents, setDocuments] = useState<RiordinoDocument[]>([]);
  const [events, setEvents] = useState<RiordinoEvent[]>([]);
  const [gisLinks, setGisLinks] = useState<RiordinoGisLink[]>([]);
  const [parcels, setParcels] = useState<RiordinoParcelLink[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("documents");
  const [phaseBusy, setPhaseBusy] = useState<keyof typeof phaseActions | null>(null);
  const [phaseError, setPhaseError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<keyof typeof exportTargets | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"start-phase" | "complete-phase" | null>(null);

  function triggerDownload(blob: Blob, filename: string): void {
    const url = window.URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  }

  const currentPhase = useMemo(() => {
    if (!practice) {
      return null;
    }
    return practice.phases.find((phase) => phase.phase_code === practice.current_phase) ?? practice.phases[0] ?? null;
  }, [practice]);
  const exportBasename = practice?.code.toLowerCase() ?? "riordino-practice";

  function resolveActionError(error: unknown, fallback: string): string {
    if (error instanceof ApiError && error.status === 409) {
      setWorkspaceNotice("Dati modificati da un altro utente. Ricarica la pratica per riallineare il workspace.");
      return "Dati modificati da un altro utente. Ricarica la pratica e riprova.";
    }

    return errorMessageOr(error, fallback);
  }

  const refreshWorkspace = useCallback(async () => {
    try {
      const [practiceResponse, appealsResponse, issuesResponse, documentsResponse, eventsResponse, gisResponse, parcelsResponse] = await Promise.all([
        getRiordinoPractice(token, practiceId),
        listRiordinoAppeals(token, practiceId),
        listRiordinoIssues(token, practiceId),
        listRiordinoDocuments(token, practiceId),
        listRiordinoEvents(token, practiceId),
        listRiordinoGisLinks(token, practiceId),
        listRiordinoParcels(token, practiceId),
      ]);
      setPractice(practiceResponse);
      setAppeals(appealsResponse);
      setIssues(issuesResponse);
      setDocuments(documentsResponse.items);
      setEvents(eventsResponse);
      setGisLinks(gisResponse);
      setParcels(parcelsResponse);
      setLoadError(null);
      setWorkspaceNotice(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento pratica"));
    }
  }, [practiceId, token]);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  // The confirm dialogs render only after the `!practice || !currentPhase` guard below, so currentPhase is set here.
  async function handlePhaseAction(kind: keyof typeof phaseActions) {
    const action = phaseActions[kind];
    setPhaseBusy(kind);
    setPhaseError(null);
    try {
      await action.run(token, practiceId, currentPhase!.id);
      await refreshWorkspace();
      setConfirmAction(null);
    } catch (error) {
      setPhaseError(resolveActionError(error, action.fallback));
    } finally {
      setPhaseBusy(null);
    }
  }

  async function handleExport(kind: keyof typeof exportTargets) {
    const target = exportTargets[kind];
    setExportBusy(kind);
    setExportError(null);
    try {
      const blob = await target.download(token, practiceId);
      triggerDownload(blob, `${exportBasename}-${target.suffix}`);
    } catch (error) {
      setExportError(errorMessageOr(error, target.fallback));
    } finally {
      setExportBusy(null);
    }
  }

  if (loadError && !practice) {
    return <p className="text-sm text-red-600">{loadError}</p>;
  }

  if (!practice || !currentPhase) {
    return <p className="text-sm text-gray-500">Caricamento pratica...</p>;
  }

  return (
    <div className="page-stack">
      {workspaceNotice ? (
        <article className="panel-card border border-amber-200 bg-amber-50/80">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <p className="text-sm font-medium text-amber-900">{workspaceNotice}</p>
            <button className="btn-secondary" onClick={() => void refreshWorkspace()} type="button">
              Ricarica pratica
            </button>
          </div>
        </article>
      ) : null}

      <RiordinoPracticeSummaryCard practice={practice} />

      <RiordinoPracticePhaseCard
        phase={currentPhase}
        exportBusy={exportBusy}
        exportError={exportError}
        phaseBusy={phaseBusy}
        phaseError={phaseError}
        onExport={handleExport}
        onConfirmRequest={setConfirmAction}
      />

      <RiordinoWorkflowStepper phase={currentPhase} />

      <article className="panel-card">
        <p className="section-title">Step della fase</p>
        <div className="mt-4 space-y-4">
          {currentPhase.steps.map((step) => (
            <RiordinoStepCard key={step.id} token={token} practiceId={practiceId} step={step} onUpdated={refreshWorkspace} />
          ))}
        </div>
      </article>

      <article className="panel-card">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={cn(activeTab === tab.id ? "btn-primary" : "btn-secondary")}
              onClick={() => setActiveTab(tab.id)}
              type="button"
            >
              {tab.label}
            </button>
          ))}
        </div>
      </article>

      {activeTab === "documents" ? (
        <RiordinoDocumentPanel token={token} practiceId={practiceId} phases={practice.phases} documents={documents} onUpdated={refreshWorkspace} />
      ) : null}
      {activeTab === "issues" ? (
        <RiordinoIssuePanel token={token} practiceId={practiceId} phases={practice.phases} issues={issues} onUpdated={refreshWorkspace} />
      ) : null}
      {activeTab === "appeals" ? (
        <RiordinoAppealPanel token={token} practiceId={practiceId} appeals={appeals} onUpdated={refreshWorkspace} />
      ) : null}
      {activeTab === "gis" ? (
              <RiordinoGisPanel token={token} practiceId={practiceId} links={gisLinks} parcels={parcels} onUpdated={refreshWorkspace} />
      ) : null}
      {activeTab === "timeline" ? <RiordinoTimelinePanel events={events} /> : null}

      {loadError ? (
        <article className="panel-card border border-red-100 bg-red-50/60">
          <p className="text-sm font-medium text-red-700">Ultimo errore di refresh</p>
          <p className="mt-1 text-sm text-red-600">{loadError}</p>
        </article>
      ) : null}

      <RiordinoConfirmDialog
        open={confirmAction === "start-phase"}
        title={`Avviare ${formatRiordinoLabel(currentPhase.phase_code)}?`}
        description="L'avvio della fase apre ufficialmente il blocco operativo corrente e viene registrato nella timeline della pratica."
        confirmLabel="Avvia fase"
        busy={phaseBusy === "start"}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => handlePhaseAction("start")}
      />
      <RiordinoConfirmDialog
        open={confirmAction === "complete-phase"}
        title={`Completare ${formatRiordinoLabel(currentPhase.phase_code)}?`}
        description="La chiusura verifica i vincoli di workflow, ricorsi e issue bloccanti prima di avanzare la pratica."
        confirmLabel="Completa fase"
        busy={phaseBusy === "complete"}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => handlePhaseAction("complete")}
      />
    </div>
  );
}
