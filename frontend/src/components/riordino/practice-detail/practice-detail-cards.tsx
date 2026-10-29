import { formatRiordinoDate, formatRiordinoLabel } from "@/components/riordino/shared/format";
import { RiordinoStatusBadge } from "@/components/riordino/shared/status-badge";
import type { RiordinoPhase, RiordinoPracticeDetail, RiordinoStep } from "@/types/riordino";

export type RiordinoExportKind = "summary" | "dossier";

const exportButtons: { kind: RiordinoExportKind; label: string; busyLabel: string }[] = [
  { kind: "summary", label: "Esporta riepilogo CSV", busyLabel: "Export CSV..." },
  { kind: "dossier", label: "Esporta dossier ZIP", busyLabel: "Export ZIP..." },
];

function isStepDueSoon(step: RiordinoStep): boolean {
  if (!step.due_at || step.status === "done" || step.status === "skipped") {
    return false;
  }

  const dueAt = new Date(step.due_at).getTime();
  return !Number.isNaN(dueAt) && dueAt - Date.now() <= 7 * 24 * 60 * 60 * 1000;
}

export function RiordinoPracticeSummaryCard({ practice }: { practice: RiordinoPracticeDetail }) {
  return (
    <article className="panel-card">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="page-heading">{practice.code}</h3>
            <RiordinoStatusBadge value={practice.status} />
            <RiordinoStatusBadge value={practice.current_phase} />
          </div>
          <p className="mt-2 text-base text-gray-700">{practice.title}</p>
          {practice.description ? <p className="mt-1 text-sm text-gray-500">{practice.description}</p> : null}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:min-w-[360px]">
          <div className="rounded-2xl bg-[#F4F7F5] px-4 py-3">
            <p className="text-xs uppercase tracking-widest text-gray-400">Comune / Lotto</p>
            <p className="mt-1 text-sm font-medium text-gray-900">{practice.municipality} • {practice.grid_code}/{practice.lot_code}</p>
          </div>
          <div className="rounded-2xl bg-[#F4F7F5] px-4 py-3">
            <p className="text-xs uppercase tracking-widest text-gray-400">Conteggi</p>
            <p className="mt-1 text-sm font-medium text-gray-900">
              {practice.documents_count} doc • {practice.issues_count} issue • {practice.appeals_count} ricorsi
            </p>
          </div>
          <div className="rounded-2xl bg-[#F4F7F5] px-4 py-3">
            <p className="text-xs uppercase tracking-widest text-gray-400">Apertura</p>
            <p className="mt-1 text-sm font-medium text-gray-900">{formatRiordinoDate(practice.opened_at, true)}</p>
          </div>
          <div className="rounded-2xl bg-[#F4F7F5] px-4 py-3">
            <p className="text-xs uppercase tracking-widest text-gray-400">Responsabile</p>
            <p className="mt-1 text-sm font-medium text-gray-900">Utente #{practice.owner_user_id}</p>
          </div>
        </div>
      </div>
    </article>
  );
}

type RiordinoPracticePhaseCardProps = {
  phase: RiordinoPhase;
  exportBusy: RiordinoExportKind | null;
  exportError: string | null;
  phaseBusy: "start" | "complete" | null;
  phaseError: string | null;
  onExport: (kind: RiordinoExportKind) => Promise<void>;
  onConfirmRequest: (action: "start-phase" | "complete-phase") => void;
};

export function RiordinoPracticePhaseCard({
  phase,
  exportBusy,
  exportError,
  phaseBusy,
  phaseError,
  onExport,
  onConfirmRequest,
}: RiordinoPracticePhaseCardProps) {
  return (
    <article className="panel-card">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="section-title">Fase corrente: {formatRiordinoLabel(phase.phase_code)}</p>
            <RiordinoStatusBadge value={phase.status} />
            {phase.steps.some(isStepDueSoon) ? <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">Scadenza imminente</span> : null}
          </div>
          <p className="mt-1 text-sm text-gray-500">
            Avvio {formatRiordinoDate(phase.started_at, true)} • Chiusura {formatRiordinoDate(phase.completed_at, true)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {exportButtons.map((button) => (
            <button key={button.kind} className="btn-secondary" disabled={exportBusy !== null} onClick={() => void onExport(button.kind)} type="button">
              {exportBusy === button.kind ? button.busyLabel : button.label}
            </button>
          ))}
          {phase.status === "not_started" ? (
            <button className="btn-secondary" disabled={phaseBusy !== null} onClick={() => onConfirmRequest("start-phase")} type="button">
              {phaseBusy === "start" ? "Avvio..." : "Avvia fase"}
            </button>
          ) : null}
          {phase.status !== "completed" ? (
            <button className="btn-primary" disabled={phaseBusy !== null} onClick={() => onConfirmRequest("complete-phase")} type="button">
              {phaseBusy === "complete" ? "Chiusura..." : "Completa fase"}
            </button>
          ) : null}
        </div>
      </div>
      {phaseError ? <p className="mt-3 text-sm text-red-600">{phaseError}</p> : null}
      {exportError ? <p className="mt-3 text-sm text-red-600">{exportError}</p> : null}
    </article>
  );
}
