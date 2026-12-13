import type { Dispatch, SetStateAction } from "react";

import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import { formatRiordinoLabel } from "@/components/riordino/shared/format";
import type { StepAction } from "@/components/riordino/workflow/use-riordino-step-card-state";
import type { RiordinoStep } from "@/types/riordino";

type RiordinoStepActionPanelProps = {
  step: RiordinoStep;
  canAdvance: boolean;
  canReopen: boolean;
  outcomeCode: string;
  setOutcomeCode: Dispatch<SetStateAction<string>>;
  outcomeOptions: string[];
  outcomeNotes: string;
  setOutcomeNotes: Dispatch<SetStateAction<string>>;
  busyAction: StepAction | null;
  setConfirmAction: Dispatch<SetStateAction<StepAction | null>>;
  skipReason: string;
  setSkipReason: Dispatch<SetStateAction<string>>;
  actionError: string | null;
};

export function RiordinoStepActionPanel({
  step,
  canAdvance,
  canReopen,
  outcomeCode,
  setOutcomeCode,
  outcomeOptions,
  outcomeNotes,
  setOutcomeNotes,
  busyAction,
  setConfirmAction,
  skipReason,
  setSkipReason,
  actionError,
}: RiordinoStepActionPanelProps) {
  return canAdvance || canReopen ? (
    <div className="mt-4 rounded-2xl border border-gray-100 bg-gray-50 px-4 py-4">
      {step.is_decision && canAdvance ? (
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm text-gray-600">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-widest text-gray-400">Esito decisione</span>
            <select className="form-control" value={outcomeCode} onChange={(event) => setOutcomeCode(event.target.value)}>
              <option value="">Seleziona esito</option>
              {outcomeOptions.map((option) => (
                <option key={option} value={option}>{formatRiordinoLabel(option)}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-gray-600 md:col-span-2">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-widest text-gray-400">Note esito</span>
            <textarea className="form-control min-h-24" value={outcomeNotes} onChange={(event) => setOutcomeNotes(event.target.value)} />
          </label>
        </div>
      ) : null}

      {canAdvance ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary" disabled={busyAction !== null} onClick={() => setConfirmAction("advance")} type="button">
            {busyAction === "advance" ? "Completamento..." : "Completa step"}
          </button>
          <input
            className="form-control min-w-[240px] flex-1"
            placeholder="Motivo skip manuale"
            value={skipReason}
            onChange={(event) => setSkipReason(event.target.value)}
          />
          <button className="btn-secondary" disabled={busyAction !== null || !skipReason.trim()} onClick={() => setConfirmAction("skip")} type="button">
            {busyAction === "skip" ? "Skip..." : "Salta step"}
          </button>
        </div>
      ) : null}

      {canReopen ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-secondary" disabled={busyAction !== null} onClick={() => setConfirmAction("reopen")} type="button">
            {busyAction === "reopen" ? "Riapertura..." : "Riapri step"}
          </button>
        </div>
      ) : null}

      {actionError ? <p className="mt-3 text-sm text-red-600">{actionError}</p> : null}
    </div>
  ) : null;
}

type RiordinoStepConfirmDialogsProps = {
  step: RiordinoStep;
  confirmAction: StepAction | null;
  setConfirmAction: Dispatch<SetStateAction<StepAction | null>>;
  busyAction: StepAction | null;
  handleAdvance: () => Promise<void>;
  handleSkip: () => Promise<void>;
  handleReopen: () => Promise<void>;
};

export function RiordinoStepConfirmDialogs({
  step,
  confirmAction,
  setConfirmAction,
  busyAction,
  handleAdvance,
  handleSkip,
  handleReopen,
}: RiordinoStepConfirmDialogsProps) {
  return (
    <>
      <RiordinoConfirmDialog
        open={confirmAction === "advance"}
        title={`Completare lo step ${step.code}?`}
        description="L'azione registra l'esito operativo dello step e aggiorna il workflow della pratica."
        confirmLabel="Completa step"
        busy={busyAction === "advance"}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleAdvance}
      />
      <RiordinoConfirmDialog
        open={confirmAction === "skip"}
        title={`Saltare lo step ${step.code}?`}
        description="Lo step verrà marcato come saltato. Assicurati che il motivo inserito sia corretto e auditabile."
        confirmLabel="Conferma skip"
        busy={busyAction === "skip"}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleSkip}
      />
      <RiordinoConfirmDialog
        open={confirmAction === "reopen"}
        title={`Riaprire lo step ${step.code}?`}
        description="Lo step tornerà in lavorazione e l'esito corrente verrà annullato."
        confirmLabel="Riapri step"
        busy={busyAction === "reopen"}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleReopen}
      />
    </>
  );
}
