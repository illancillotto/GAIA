import type { PresenzeDailyRecord } from "@/types/api";

import { DailyRecordRecoveryNotes } from "./daily-record-overview";

/** Valori editabili delle rettifiche operative di una giornaliera. */
export type DailyOverrideForm = {
  km_value: string;
  trasferta_minutes: string;
  trasferta_montano: boolean;
  reperibilita_giornaliera: boolean;
  override_straordinario_minutes: string;
  override_mpe_minutes: string;
  manual_note: string;
};

type DailyOverrideFieldChange = <K extends keyof DailyOverrideForm>(
  recordId: string,
  field: K,
  value: DailyOverrideForm[K],
) => void;

type DailyOverrideTextField =
  | "km_value"
  | "override_straordinario_minutes"
  | "override_mpe_minutes"
  | "manual_note";

type DailyOverrideEditorProps = {
  record: PresenzeDailyRecord;
  form: DailyOverrideForm;
  onFieldChange: DailyOverrideFieldChange;
  onSave: (recordId: string) => Promise<void>;
};

type DailyOverrideTextInputProps = DailyOverrideEditorProps & {
  label: string;
  field: DailyOverrideTextField;
};

/** Campo testuale etichettato di una rettifica (KM, override, note). */
function DailyOverrideTextInput({
  record,
  form,
  onFieldChange,
  label,
  field,
}: DailyOverrideTextInputProps) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      {label}
      <input
        className="form-control mt-1"
        value={form[field]}
        onChange={(event) =>
          onFieldChange(record.id, field, event.target.value)
        }
      />
    </label>
  );
}

/** Minuti di trasferta con il flag del comune montano. */
function DailyOverrideTrasfertaField({
  record,
  form,
  onFieldChange,
}: DailyOverrideEditorProps) {
  return (
    <div className="block text-sm font-medium text-gray-700">
      Trasferta
      <input
        className="form-control mt-1"
        value={form.trasferta_minutes}
        onChange={(event) =>
          onFieldChange(record.id, "trasferta_minutes", event.target.value)
        }
        placeholder="Minuti"
      />
      <label className="mt-2 flex items-center gap-2 text-sm font-medium text-gray-700">
        <input
          type="checkbox"
          checked={form.trasferta_montano}
          onChange={(event) =>
            onFieldChange(record.id, "trasferta_montano", event.target.checked)
          }
        />
        <span>Comune montano</span>
      </label>
    </div>
  );
}

/** Flag di reperibilita per l'intera giornata. */
function DailyOverrideReperibilitaField({
  record,
  form,
  onFieldChange,
}: DailyOverrideEditorProps) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      Reperibilita giornaliera
      <label className="mt-2 flex items-center gap-2 text-sm font-medium text-gray-700">
        <input
          type="checkbox"
          checked={form.reperibilita_giornaliera}
          onChange={(event) =>
            onFieldChange(
              record.id,
              "reperibilita_giornaliera",
              event.target.checked,
            )
          }
        />
        <span>Segna reperibilita per l&apos;intera giornata</span>
      </label>
    </label>
  );
}

/**
 * Pannello "Rettifiche operative" di una giornaliera nel cartellino del
 * collaboratore: lo stato del form resta nella pagina, qui solo il rendering.
 */
export function DailyOverrideEditor(props: DailyOverrideEditorProps) {
  const { record, onSave } = props;
  return (
    <div className="mt-3 rounded-xl border border-gray-100 bg-white px-3 py-3">
      <p className="mb-3 font-medium text-gray-900">Rettifiche operative</p>
      <div className="grid gap-3 lg:grid-cols-5">
        <DailyOverrideTextInput {...props} label="KM" field="km_value" />
        <DailyOverrideTrasfertaField {...props} />
        <DailyOverrideReperibilitaField {...props} />
        <DailyOverrideTextInput
          {...props}
          label="Straordinario override"
          field="override_straordinario_minutes"
        />
        <DailyOverrideTextInput
          {...props}
          label="MPE override"
          field="override_mpe_minutes"
        />
        <DailyOverrideTextInput {...props} label="Note" field="manual_note" />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <DailyRecordRecoveryNotes record={record} />
        <button
          className="btn-primary"
          type="button"
          onClick={() => void onSave(record.id)}
        >
          Salva rettifiche
        </button>
      </div>
    </div>
  );
}
