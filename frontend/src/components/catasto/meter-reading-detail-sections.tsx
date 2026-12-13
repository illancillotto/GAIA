"use client";

import type { Dispatch, SetStateAction } from "react";

import type { EditState } from "@/components/catasto/use-meter-reading-detail-drawer";
import type { CatMeterReading } from "@/types/catasto";

function formatRecordType(value: string | null): string {
  const normalized = value?.trim().toUpperCase();
  if (normalized === "CHIUSURA_IDRANTE") return "Chiusura idrante";
  if (normalized === "PREDISPOSIZIONE") return "Predisposizione";
  if (normalized === "CONT_NO_TES") return "Lettura contatore";
  if (normalized === "CONT_TESSER") return "Lettura contatore tessera";
  return value || "—";
}

const EDIT_INPUT_FIELDS: Array<[string, Exclude<keyof EditState, "note" | "change_note">]> = [
  ["Punto consegna", "punto_consegna"],
  ["Matricola", "matricola"],
  ["Tipo record", "record_type"],
  ["Tipologia apparato", "tipologia_idrante"],
  ["Codice fiscale", "codice_fiscale"],
  ["Intervento da eseguire", "intervento_da_eseguire"],
];

export function MeterReadingDetailHeader({
  currentReading,
  canValidate,
  saving,
  setShowValidateConfirm,
  isEditing,
  setIsEditing,
  onClose,
}: {
  currentReading: CatMeterReading;
  canValidate: boolean;
  saving: boolean;
  setShowValidateConfirm: Dispatch<SetStateAction<boolean>>;
  isEditing: boolean;
  setIsEditing: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="section-title">Dettaglio lettura</p>
        <p className="section-copy">
          {currentReading.punto_consegna} · anno {currentReading.anno}
        </p>
      </div>
      <div className="flex gap-2">
        {canValidate ? (
          <button
            className="btn-primary bg-emerald-700 hover:bg-emerald-800 focus-visible:ring-emerald-300"
            disabled={saving}
            onClick={() => setShowValidateConfirm(true)}
            type="button"
          >
            Valida lettura
          </button>
        ) : null}
        <button
          className={isEditing ? "btn-secondary" : "btn-primary bg-emerald-700 hover:bg-emerald-800 focus-visible:ring-emerald-300"}
          onClick={() => setIsEditing((value) => !value)}
          type="button"
        >
          {isEditing ? "Annulla modifica" : "Correggi lettura"}
        </button>
        <button className="btn-secondary" onClick={onClose} type="button">
          Chiudi
        </button>
      </div>
    </div>
  );
}

export function MeterReadingDetailBody({
  isEditing,
  currentForm,
  setForm,
  saving,
  submitEdits,
  currentReading,
}: {
  isEditing: boolean;
  currentForm: EditState;
  setForm: Dispatch<SetStateAction<EditState | null>>;
  saving: boolean;
  submitEdits: () => Promise<void>;
  currentReading: CatMeterReading;
}) {
  return isEditing ? (
    <div className="mt-6 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {EDIT_INPUT_FIELDS.map(([label, field]) => (
          <label key={field} className="block text-sm font-medium text-slate-700">
            {label}
            <input className="form-control mt-1" value={currentForm[field]} onChange={(event) => setForm({ ...currentForm, [field]: event.target.value })} />
          </label>
        ))}
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Note
        <textarea className="form-control mt-1 min-h-24" value={currentForm.note} onChange={(event) => setForm({ ...currentForm, note: event.target.value })} />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Nota operatore
        <textarea
          className="form-control mt-1 min-h-20"
          placeholder="Motivo della correzione"
          value={currentForm.change_note}
          onChange={(event) => setForm({ ...currentForm, change_note: event.target.value })}
        />
      </label>
      <div className="flex justify-end">
        <button className="btn-primary" disabled={saving} onClick={() => void submitEdits()} type="button">
          {saving ? "Salvataggio..." : "Salva correzione"}
        </button>
      </div>
    </div>
  ) : (
    <div className="mt-6 grid gap-3 sm:grid-cols-2">
      {[
        ["Matricola", currentReading.matricola],
        ["Sigillo", currentReading.sigillo],
        ["Tipo record", formatRecordType(currentReading.record_type)],
        ["Classe record", currentReading.record_kind],
        ["Stato operativo", currentReading.operational_state],
        ["Tipologia apparato", currentReading.tipologia_idrante],
        ["Codice fiscale", currentReading.codice_fiscale_normalizzato ?? currentReading.codice_fiscale],
        ["Soggetto", currentReading.subject_display_name],
        ["Lettura iniziale", currentReading.lettura_iniziale],
        ["Lettura finale", currentReading.lettura_finale],
        ["Consumo mc", currentReading.consumo_effettivo_mc ?? currentReading.consumo_mc],
        ["Data lettura", currentReading.data_lettura],
        ["Operatore", currentReading.operatore_lettura],
        ["Coltura", currentReading.coltura],
        ["Tariffa", currentReading.tariffa],
        ["Telefono", currentReading.telefono],
        ["Intervento da eseguire", currentReading.intervento_da_eseguire],
        ["Note", currentReading.note],
      ].map(([label, value]) => (
        <div key={label} className="rounded-xl border border-slate-200 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
          <p className="mt-2 text-sm text-slate-900">{value || "—"}</p>
        </div>
      ))}
    </div>
  );
}
