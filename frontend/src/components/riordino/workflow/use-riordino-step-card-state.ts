import { useMemo, useState } from "react";

import type { RiordinoStep } from "@/types/riordino";

export type StepAction = "advance" | "skip" | "reopen";

const DECISION_OUTCOMES: Record<string, string[]> = {
  F2_VERIFICA: ["conforme", "non_conforme"],
  F1_OSSERVAZIONI: ["ricorsi_presenti", "nessun_ricorso"],
};

export function useRiordinoStepCardState(step: RiordinoStep) {
  const [outcomeCode, setOutcomeCode] = useState(step.outcome_code ?? "");
  const [outcomeNotes, setOutcomeNotes] = useState(step.outcome_notes ?? "");
  const [skipReason, setSkipReason] = useState(step.skip_reason ?? "");
  const [busyAction, setBusyAction] = useState<StepAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<StepAction | null>(null);

  const canAdvance = step.status === "todo" || step.status === "in_progress";
  const canReopen = step.status === "done";
  const outcomeOptions = useMemo(() => DECISION_OUTCOMES[step.code] ?? ["conforme", "non_conforme"], [step.code]);

  return {
    outcomeCode,
    setOutcomeCode,
    outcomeNotes,
    setOutcomeNotes,
    skipReason,
    setSkipReason,
    busyAction,
    setBusyAction,
    actionError,
    setActionError,
    confirmAction,
    setConfirmAction,
    canAdvance,
    canReopen,
    outcomeOptions,
  };
}

export type RiordinoStepCardState = ReturnType<typeof useRiordinoStepCardState>;
