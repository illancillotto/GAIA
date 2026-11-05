"use client";

import { RiordinoAppealPanel } from "@/components/riordino/appeals/appeal-panel";
import { RiordinoDocumentPanel } from "@/components/riordino/documents/document-panel";
import { RiordinoGisPanel } from "@/components/riordino/gis/gis-panel";
import { RiordinoIssuePanel } from "@/components/riordino/issues/issue-panel";
import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import { formatRiordinoLabel } from "@/components/riordino/shared/format";
import { RiordinoTimelinePanel } from "@/components/riordino/timeline/timeline-panel";
import { cn } from "@/lib/cn";
import type {
  RiordinoAppeal,
  RiordinoDocument,
  RiordinoEvent,
  RiordinoGisLink,
  RiordinoIssue,
  RiordinoParcelLink,
  RiordinoPhase,
  RiordinoPracticeDetail,
} from "@/types/riordino";

export type RiordinoWorkspaceTab = "documents" | "issues" | "appeals" | "gis" | "timeline";

const tabs: { id: RiordinoWorkspaceTab; label: string }[] = [
  { id: "documents", label: "Documenti" },
  { id: "issues", label: "Issue" },
  { id: "appeals", label: "Ricorsi" },
  { id: "gis", label: "GIS" },
  { id: "timeline", label: "Timeline" },
];

type RiordinoPracticeWorkspaceTabsProps = {
  token: string;
  practiceId: string;
  practice: RiordinoPracticeDetail;
  documents: RiordinoDocument[];
  issues: RiordinoIssue[];
  appeals: RiordinoAppeal[];
  gisLinks: RiordinoGisLink[];
  parcels: RiordinoParcelLink[];
  events: RiordinoEvent[];
  activeTab: RiordinoWorkspaceTab;
  setActiveTab: (tab: RiordinoWorkspaceTab) => void;
  refreshWorkspace: () => Promise<void>;
};

export function RiordinoPracticeWorkspaceTabs({
  token,
  practiceId,
  practice,
  documents,
  issues,
  appeals,
  gisLinks,
  parcels,
  events,
  activeTab,
  setActiveTab,
  refreshWorkspace,
}: RiordinoPracticeWorkspaceTabsProps) {
  return (
    <>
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
    </>
  );
}

const phaseConfirmDialogs = [
  {
    confirm: "start-phase",
    kind: "start",
    verb: "Avviare",
    description: "L'avvio della fase apre ufficialmente il blocco operativo corrente e viene registrato nella timeline della pratica.",
    confirmLabel: "Avvia fase",
  },
  {
    confirm: "complete-phase",
    kind: "complete",
    verb: "Completare",
    description: "La chiusura verifica i vincoli di workflow, ricorsi e issue bloccanti prima di avanzare la pratica.",
    confirmLabel: "Completa fase",
  },
] as const;

type RiordinoPracticePhaseConfirmDialogsProps = {
  currentPhase: RiordinoPhase;
  confirmAction: "start-phase" | "complete-phase" | null;
  setConfirmAction: (action: "start-phase" | "complete-phase" | null) => void;
  phaseBusy: "start" | "complete" | null;
  handlePhaseAction: (kind: "start" | "complete") => Promise<void>;
};

export function RiordinoPracticePhaseConfirmDialogs({
  currentPhase,
  confirmAction,
  setConfirmAction,
  phaseBusy,
  handlePhaseAction,
}: RiordinoPracticePhaseConfirmDialogsProps) {
  return (
    <>
      {phaseConfirmDialogs.map((dialog) => (
        <RiordinoConfirmDialog
          key={dialog.kind}
          open={confirmAction === dialog.confirm}
          title={`${dialog.verb} ${formatRiordinoLabel(currentPhase.phase_code)}?`}
          description={dialog.description}
          confirmLabel={dialog.confirmLabel}
          busy={phaseBusy === dialog.kind}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => handlePhaseAction(dialog.kind)}
        />
      ))}
    </>
  );
}
