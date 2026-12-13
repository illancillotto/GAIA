"use client";

import { RiordinoPracticePhaseCard, RiordinoPracticeSummaryCard } from "@/components/riordino/practice-detail/practice-detail-cards";
import {
  RiordinoPracticePhaseConfirmDialogs,
  RiordinoPracticeWorkspaceTabs,
} from "@/components/riordino/practice-detail/practice-detail-workspace";
import {
  createRiordinoPracticeDetailActions,
  useRiordinoPracticeDetailState,
} from "@/components/riordino/practice-detail/use-practice-detail";
import { RiordinoStepCard } from "@/components/riordino/workflow/step-card";
import { RiordinoWorkflowStepper } from "@/components/riordino/workflow/workflow-stepper";

export function RiordinoPracticeDetailView({ token, practiceId }: { token: string; practiceId: string }) {
  const detail = useRiordinoPracticeDetailState(token, practiceId);
  const actions = createRiordinoPracticeDetailActions(detail, token, practiceId);

  if (detail.loadError && !detail.practice) {
    return <p className="text-sm text-red-600">{detail.loadError}</p>;
  }

  if (!detail.practice || !detail.currentPhase) {
    return <p className="text-sm text-gray-500">Caricamento pratica...</p>;
  }

  return (
    <div className="page-stack">
      {detail.workspaceNotice ? (
        <article className="panel-card border border-amber-200 bg-amber-50/80">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <p className="text-sm font-medium text-amber-900">{detail.workspaceNotice}</p>
            <button className="btn-secondary" onClick={() => void detail.refreshWorkspace()} type="button">
              Ricarica pratica
            </button>
          </div>
        </article>
      ) : null}

      <RiordinoPracticeSummaryCard practice={detail.practice} />

      <RiordinoPracticePhaseCard
        phase={detail.currentPhase}
        exportBusy={detail.exportBusy}
        exportError={detail.exportError}
        phaseBusy={detail.phaseBusy}
        phaseError={detail.phaseError}
        onExport={actions.handleExport}
        onConfirmRequest={detail.setConfirmAction}
      />

      <RiordinoWorkflowStepper phase={detail.currentPhase} />

      <article className="panel-card">
        <p className="section-title">Step della fase</p>
        <div className="mt-4 space-y-4">
          {detail.currentPhase.steps.map((step) => (
            <RiordinoStepCard key={step.id} token={token} practiceId={practiceId} step={step} onUpdated={detail.refreshWorkspace} />
          ))}
        </div>
      </article>

      <RiordinoPracticeWorkspaceTabs
        token={token}
        practiceId={practiceId}
        practice={detail.practice}
        documents={detail.documents}
        issues={detail.issues}
        appeals={detail.appeals}
        gisLinks={detail.gisLinks}
        parcels={detail.parcels}
        events={detail.events}
        activeTab={detail.activeTab}
        setActiveTab={detail.setActiveTab}
        refreshWorkspace={detail.refreshWorkspace}
      />

      {detail.loadError ? (
        <article className="panel-card border border-red-100 bg-red-50/60">
          <p className="text-sm font-medium text-red-700">Ultimo errore di refresh</p>
          <p className="mt-1 text-sm text-red-600">{detail.loadError}</p>
        </article>
      ) : null}

      <RiordinoPracticePhaseConfirmDialogs
        currentPhase={detail.currentPhase}
        confirmAction={detail.confirmAction}
        setConfirmAction={detail.setConfirmAction}
        phaseBusy={detail.phaseBusy}
        handlePhaseAction={actions.handlePhaseAction}
      />
    </div>
  );
}
