"use client";

import { FuelCardsAssignmentPanel, FuelCardsUnmatchedList } from "@/components/operazioni/fuel-cards-unmatched-panels";
import {
  type FuelCardsUnmatchedState,
  type OperatorItem,
  useFuelCardsUnmatchedState,
} from "@/components/operazioni/use-fuel-cards-unmatched-state";
import { assignFuelCard, ignoreFuelCardDriver } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

type FuelCardsUnmatchedWizardProps = {
  open: boolean;
  onClose: (didUpdate: boolean) => void;
  operators: OperatorItem[];
};

function createFuelCardsUnmatchedActions(state: FuelCardsUnmatchedState) {
  // Invariante: handleAssign/handleIgnore sono invocati solo dai bottoni del ramo `selected ? (...)` dello stesso render.
  const trimmedNote = state.note.trim() ? state.note.trim() : null;

  async function runCardAction(action: () => Promise<void>, failureMessage: string): Promise<void> {
    state.setIsSaving(true);
    state.setError(null);
    try {
      await action();
      state.setDidUpdate(true);
      state.setSelected(null);
      state.setSelectedOperatorId("");
      state.setNote("");
      await state.loadData();
    } catch (err) {
      state.setError(errorMessageOr(err, failureMessage));
    } finally {
      state.setIsSaving(false);
    }
  }

  async function handleAssign(): Promise<void> {
    if (!state.selectedOperatorId) {
      state.setError("Seleziona un operatore per completare l'assegnazione.");
      return;
    }
    await runCardAction(async () => {
      await assignFuelCard(state.selected!.id, {
        wc_operator_id: state.selectedOperatorId,
        driver_raw: state.selected!.driver,
        note: trimmedNote,
      });
    }, "Assegnazione non riuscita");
  }

  async function handleIgnore(): Promise<void> {
    await runCardAction(async () => {
      await ignoreFuelCardDriver(state.selected!.id, trimmedNote);
      state.setOperatorSearch("");
    }, "Operazione non riuscita");
  }

  return {
    handleAssign,
    handleIgnore,
  };
}

export function FuelCardsUnmatchedWizard({ open, onClose, operators }: FuelCardsUnmatchedWizardProps) {
  const state = useFuelCardsUnmatchedState(open, operators);

  if (!open) return null;

  const actions = createFuelCardsUnmatchedActions(state);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm">
      <div className="w-full max-w-4xl rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
        <div className="border-b border-gray-100 px-6 py-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Wizard match driver</p>
          <h2 className="mt-2 text-2xl font-semibold text-gray-900">Carte con Driver non matchato</h2>
          <p className="mt-1 text-sm text-gray-500">
            Qui gestisci i casi in cui la colonna Driver dell&apos;Excel non corrisponde automaticamente a un operatore esistente.
          </p>
        </div>

        <div className="grid gap-6 px-6 py-6 lg:grid-cols-[1.2fr,0.8fr]">
          <FuelCardsUnmatchedList
            total={state.total}
            loadData={state.loadData}
            isLoading={state.isLoading}
            error={state.error}
            items={state.items}
            selected={state.selected}
            setSelected={state.setSelected}
          />

          <FuelCardsAssignmentPanel
            selected={state.selected}
            operatorSearch={state.operatorSearch}
            setOperatorSearch={state.setOperatorSearch}
            selectedOperatorId={state.selectedOperatorId}
            setSelectedOperatorId={state.setSelectedOperatorId}
            operatorOptions={state.operatorOptions}
            suggestedOperator={state.suggestedOperator}
            note={state.note}
            setNote={state.setNote}
            handleAssign={actions.handleAssign}
            handleIgnore={actions.handleIgnore}
            isSaving={state.isSaving}
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-gray-100 px-6 py-5">
          <button className="btn-secondary" type="button" onClick={() => onClose(state.didUpdate)} disabled={state.isSaving}>
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
