"use client";

import { MeterReadingAuditHistory } from "@/components/catasto/meter-reading-audit-history";
import { MeterReadingDetailBody, MeterReadingDetailHeader } from "@/components/catasto/meter-reading-detail-sections";
import {
  createMeterReadingDetailDrawerActions,
  useMeterReadingDetailDrawerState,
} from "@/components/catasto/use-meter-reading-detail-drawer";
import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import type { CatMeterReading, CatMeterReadingValidationMessage } from "@/types/catasto";

const VALIDATION_MESSAGE_TONES: Record<CatMeterReadingValidationMessage["level"], string> = {
  error: "bg-rose-50 text-rose-800",
  warning: "bg-amber-50 text-amber-800",
  info: "bg-slate-100 text-slate-700",
};

export function MeterReadingDetailDrawer({
  reading,
  onClose,
  onUpdated,
}: {
  reading: CatMeterReading | null;
  onClose: () => void;
  onUpdated: (reading: CatMeterReading) => void;
}) {
  const state = useMeterReadingDetailDrawerState(reading);

  if (!reading || !state.form) return null;
  const currentReading = reading;
  const currentForm = state.form;
  const actions = createMeterReadingDetailDrawerActions(state, currentReading, currentForm, onUpdated);

  const canValidate = !state.isEditing && currentReading.validation_status === "warning";

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/35">
      <button aria-label="Chiudi dettaglio lettura" className="flex-1" onClick={onClose} type="button" />
      <aside className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl">
        <MeterReadingDetailHeader
          currentReading={currentReading}
          canValidate={canValidate}
          saving={state.saving}
          setShowValidateConfirm={state.setShowValidateConfirm}
          isEditing={state.isEditing}
          setIsEditing={state.setIsEditing}
          onClose={onClose}
        />

        {currentReading.manual_override_updated_at ? (
          <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Correzione manuale presente · ultimo aggiornamento {new Date(currentReading.manual_override_updated_at).toLocaleString("it-IT")}
          </div>
        ) : null}
        {state.saveError ? <div className="mt-4 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800">{state.saveError}</div> : null}

        <MeterReadingDetailBody
          isEditing={state.isEditing}
          currentForm={currentForm}
          setForm={state.setForm}
          saving={state.saving}
          submitEdits={actions.submitEdits}
          currentReading={currentReading}
        />

        {currentReading.validation_messages.length > 0 ? (
          <div className="mt-6">
            <p className="section-title">Validazione</p>
            <div className="mt-3 space-y-2">
              {currentReading.validation_messages.map((message) => (
                <div
                  key={`${message.code}-${message.field ?? "none"}`}
                  className={`rounded-xl px-4 py-3 text-sm ${VALIDATION_MESSAGE_TONES[message.level]}`}
                >
                  <span className="font-semibold">{message.code}</span> · {message.message}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <MeterReadingAuditHistory reading={currentReading} />
      </aside>
      <RiordinoConfirmDialog
        open={state.showValidateConfirm}
        title="Confermare validazione lettura?"
        description="La lettura verrà marcata come valida e i warning correnti saranno chiusi. L'operazione resterà tracciata nello storico correzioni."
        confirmLabel="Valida lettura"
        busy={state.saving}
        onCancel={() => state.setShowValidateConfirm(false)}
        onConfirm={actions.submitValidation}
      />
    </div>
  );
}
