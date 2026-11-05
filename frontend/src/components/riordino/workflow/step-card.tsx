"use client";

import { ApiError } from "@/lib/api";
import { RiordinoStatusBadge } from "@/components/riordino/shared/status-badge";
import { formatRiordinoDate, formatRiordinoLabel } from "@/components/riordino/shared/format";
import { RiordinoStepActionPanel, RiordinoStepConfirmDialogs } from "@/components/riordino/workflow/step-card-panels";
import {
  type RiordinoStepCardState,
  type StepAction,
  useRiordinoStepCardState,
} from "@/components/riordino/workflow/use-riordino-step-card-state";
import { advanceRiordinoStep, reopenRiordinoStep, skipRiordinoStep } from "@/lib/riordino-api";
import type { RiordinoStep } from "@/types/riordino";

type RiordinoStepCardProps = {
  token: string;
  practiceId: string;
  step: RiordinoStep;
  onUpdated: () => Promise<void>;
};

function createRiordinoStepCardActions(
  state: RiordinoStepCardState,
  { token, practiceId, step, onUpdated }: RiordinoStepCardProps,
) {
  const {
    outcomeCode,
    outcomeNotes,
    skipReason,
    setBusyAction,
    setActionError,
    setConfirmAction,
  } = state;

  function resolveActionError(error: unknown, fallback: string): string {
    if (error instanceof ApiError && error.status === 409) {
      return "Dati modificati da un altro utente. Ricarica la pratica e riprova.";
    }
    return error instanceof Error ? error.message : fallback;
  }

  async function runStepAction(action: StepAction, request: () => Promise<unknown>, fallback: string) {
    setBusyAction(action);
    setActionError(null);
    try {
      await request();
      await onUpdated();
      setConfirmAction(null);
    } catch (error) {
      setActionError(resolveActionError(error, fallback));
    } finally {
      setBusyAction(null);
    }
  }

  function handleAdvance() {
    const payload = {
      outcome_code: step.is_decision ? outcomeCode : undefined,
      outcome_notes: outcomeNotes || undefined,
    };
    return runStepAction("advance", () => advanceRiordinoStep(token, practiceId, step.id, payload), "Impossibile completare lo step");
  }

  function handleSkip() {
    return runStepAction("skip", () => skipRiordinoStep(token, practiceId, step.id, { skip_reason: skipReason }), "Impossibile saltare lo step");
  }

  function handleReopen() {
    return runStepAction("reopen", () => reopenRiordinoStep(token, practiceId, step.id), "Impossibile riaprire lo step");
  }

  return {
    handleAdvance,
    handleSkip,
    handleReopen,
  };
}

export function RiordinoStepCard({ token, practiceId, step, onUpdated }: RiordinoStepCardProps) {
  const state = useRiordinoStepCardState(step);

  const actions = createRiordinoStepCardActions(state, { token, practiceId, step, onUpdated });

  return (
    <article className="rounded-2xl border border-gray-100 bg-white px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-[#EAF3E8] px-2.5 py-1 text-xs font-semibold text-[#1D4E35]">{step.code}</span>
        <RiordinoStatusBadge value={step.status} dueAt={step.due_at} />
        {step.branch ? <span className="text-xs text-gray-500">ramo {formatRiordinoLabel(step.branch)}</span> : null}
        {step.is_required ? <span className="text-xs font-medium text-gray-500">obbligatorio</span> : null}
        {step.requires_document ? <span className="text-xs font-medium text-gray-500">doc richiesto</span> : null}
      </div>
      <div className="mt-3 flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="text-base font-semibold text-gray-900">{step.title}</p>
          <p className="mt-1 text-sm text-gray-500">
            Scadenza {formatRiordinoDate(step.due_at)} • Avvio {formatRiordinoDate(step.started_at, true)} • Chiusura {formatRiordinoDate(step.completed_at, true)}
          </p>
        </div>
        <div className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600">
          {step.documents.length} doc • {step.checklist_items.filter((item) => item.is_checked).length}/{step.checklist_items.length} checklist
        </div>
      </div>

      {step.outcome_code || step.outcome_notes || step.skip_reason ? (
        <div className="mt-3 rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-sm text-gray-600">
          {step.outcome_code ? <p>Esito: <span className="font-medium text-gray-800">{formatRiordinoLabel(step.outcome_code)}</span></p> : null}
          {step.outcome_notes ? <p className="mt-1">Note esito: {step.outcome_notes}</p> : null}
          {step.skip_reason ? <p className="mt-1">Motivo skip: {step.skip_reason}</p> : null}
        </div>
      ) : null}

      {step.checklist_items.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Checklist</p>
          <div className="mt-2 grid gap-2">
            {step.checklist_items.map((item) => (
              <div key={item.id} className="flex items-start gap-2 rounded-xl border border-gray-100 px-3 py-2 text-sm text-gray-600">
                <span className={`mt-0.5 h-2.5 w-2.5 rounded-full ${item.is_checked ? "bg-emerald-500" : item.is_blocking ? "bg-red-400" : "bg-gray-300"}`} />
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <RiordinoStepActionPanel
        step={step}
        canAdvance={state.canAdvance}
        canReopen={state.canReopen}
        outcomeCode={state.outcomeCode}
        setOutcomeCode={state.setOutcomeCode}
        outcomeOptions={state.outcomeOptions}
        outcomeNotes={state.outcomeNotes}
        setOutcomeNotes={state.setOutcomeNotes}
        busyAction={state.busyAction}
        setConfirmAction={state.setConfirmAction}
        skipReason={state.skipReason}
        setSkipReason={state.setSkipReason}
        actionError={state.actionError}
      />

      <RiordinoStepConfirmDialogs
        step={step}
        confirmAction={state.confirmAction}
        setConfirmAction={state.setConfirmAction}
        busyAction={state.busyAction}
        handleAdvance={actions.handleAdvance}
        handleSkip={actions.handleSkip}
        handleReopen={actions.handleReopen}
      />
    </article>
  );
}
