"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { RiordinoWorkspaceTab } from "@/components/riordino/practice-detail/practice-detail-workspace";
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

const exportTargets = {
  summary: { download: downloadRiordinoPracticeSummary, suffix: "summary.csv", fallback: "Impossibile esportare il riepilogo CSV" },
  dossier: { download: downloadRiordinoPracticeDossier, suffix: "dossier.zip", fallback: "Impossibile esportare il dossier ZIP" },
} as const;

const phaseActions = {
  start: { run: (token: string, practiceId: string, phaseId: string) => startRiordinoPhase(token, practiceId, phaseId), fallback: "Impossibile avviare la fase" },
  complete: { run: (token: string, practiceId: string, phaseId: string) => completeRiordinoPhase(token, practiceId, phaseId, {}), fallback: "Impossibile completare la fase" },
} as const;

export function useRiordinoPracticeDetailState(token: string, practiceId: string) {
  const [practice, setPractice] = useState<RiordinoPracticeDetail | null>(null);
  const [appeals, setAppeals] = useState<RiordinoAppeal[]>([]);
  const [issues, setIssues] = useState<RiordinoIssue[]>([]);
  const [documents, setDocuments] = useState<RiordinoDocument[]>([]);
  const [events, setEvents] = useState<RiordinoEvent[]>([]);
  const [gisLinks, setGisLinks] = useState<RiordinoGisLink[]>([]);
  const [parcels, setParcels] = useState<RiordinoParcelLink[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RiordinoWorkspaceTab>("documents");
  const [phaseBusy, setPhaseBusy] = useState<keyof typeof phaseActions | null>(null);
  const [phaseError, setPhaseError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<keyof typeof exportTargets | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"start-phase" | "complete-phase" | null>(null);

  const currentPhase = useMemo(() => {
    if (!practice) {
      return null;
    }
    return practice.phases.find((phase) => phase.phase_code === practice.current_phase) ?? practice.phases[0] ?? null;
  }, [practice]);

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

  return {
    practice,
    appeals,
    issues,
    documents,
    events,
    gisLinks,
    parcels,
    loadError,
    activeTab,
    setActiveTab,
    phaseBusy,
    setPhaseBusy,
    phaseError,
    setPhaseError,
    exportBusy,
    setExportBusy,
    exportError,
    setExportError,
    workspaceNotice,
    setWorkspaceNotice,
    confirmAction,
    setConfirmAction,
    currentPhase,
    refreshWorkspace,
  };
}

export type RiordinoPracticeDetailState = ReturnType<typeof useRiordinoPracticeDetailState>;

export function createRiordinoPracticeDetailActions(state: RiordinoPracticeDetailState, token: string, practiceId: string) {
  function triggerDownload(blob: Blob, filename: string): void {
    const url = window.URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  }

  const exportBasename = state.practice?.code.toLowerCase() ?? "riordino-practice";

  function resolveActionError(error: unknown, fallback: string): string {
    if (error instanceof ApiError && error.status === 409) {
      state.setWorkspaceNotice("Dati modificati da un altro utente. Ricarica la pratica per riallineare il workspace.");
      return "Dati modificati da un altro utente. Ricarica la pratica e riprova.";
    }

    return errorMessageOr(error, fallback);
  }

  // The confirm dialogs render only after the `!practice || !currentPhase` guard of the view, so currentPhase is set here.
  async function handlePhaseAction(kind: keyof typeof phaseActions) {
    const action = phaseActions[kind];
    state.setPhaseBusy(kind);
    state.setPhaseError(null);
    try {
      await action.run(token, practiceId, state.currentPhase!.id);
      await state.refreshWorkspace();
      state.setConfirmAction(null);
    } catch (error) {
      state.setPhaseError(resolveActionError(error, action.fallback));
    } finally {
      state.setPhaseBusy(null);
    }
  }

  async function handleExport(kind: keyof typeof exportTargets) {
    const target = exportTargets[kind];
    state.setExportBusy(kind);
    state.setExportError(null);
    try {
      const blob = await target.download(token, practiceId);
      triggerDownload(blob, `${exportBasename}-${target.suffix}`);
    } catch (error) {
      state.setExportError(errorMessageOr(error, target.fallback));
    } finally {
      state.setExportBusy(null);
    }
  }

  return {
    handlePhaseAction,
    handleExport,
  };
}
