"use client";

import { useEffect, useState } from "react";

import { catastoPatchMeterReading, catastoValidateMeterReading } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatMeterReading } from "@/types/catasto";

export type EditState = {
  punto_consegna: string;
  matricola: string;
  record_type: string;
  tipologia_idrante: string;
  codice_fiscale: string;
  intervento_da_eseguire: string;
  note: string;
  change_note: string;
};

function buildEditState(reading: CatMeterReading): EditState {
  return {
    punto_consegna: reading.punto_consegna ?? "",
    matricola: reading.matricola ?? "",
    record_type: reading.record_type ?? "",
    tipologia_idrante: reading.tipologia_idrante ?? "",
    codice_fiscale: reading.codice_fiscale ?? "",
    intervento_da_eseguire: reading.intervento_da_eseguire ?? "",
    note: reading.note ?? "",
    change_note: "",
  };
}

export function useMeterReadingDetailDrawerState(reading: CatMeterReading | null) {
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [form, setForm] = useState<EditState | null>(null);
  const [showValidateConfirm, setShowValidateConfirm] = useState(false);

  useEffect(() => {
    if (!reading) {
      setIsEditing(false);
      setForm(null);
      setSaveError(null);
      setShowValidateConfirm(false);
      return;
    }
    setForm(buildEditState(reading));
    setSaveError(null);
  }, [reading]);

  return {
    isEditing,
    setIsEditing,
    saving,
    setSaving,
    saveError,
    setSaveError,
    form,
    setForm,
    showValidateConfirm,
    setShowValidateConfirm,
  };
}

export type MeterReadingDetailDrawerState = ReturnType<typeof useMeterReadingDetailDrawerState>;

export function createMeterReadingDetailDrawerActions(
  state: MeterReadingDetailDrawerState,
  currentReading: CatMeterReading,
  currentForm: EditState,
  onUpdated: (reading: CatMeterReading) => void,
) {
  async function runMutation(
    request: (token: string) => Promise<CatMeterReading>,
    closeMode: () => void,
    fallbackMessage: string,
  ) {
    const token = getStoredAccessToken();
    if (!token) return;
    try {
      state.setSaving(true);
      state.setSaveError(null);
      const updated = await request(token);
      closeMode();
      state.setForm(buildEditState(updated));
      onUpdated(updated);
    } catch (error) {
      state.setSaveError(error instanceof Error ? error.message : fallbackMessage);
    } finally {
      state.setSaving(false);
    }
  }

  function submitEdits() {
    return runMutation(
      (token) =>
        catastoPatchMeterReading(token, currentReading.id, {
          punto_consegna: currentForm.punto_consegna,
          matricola: currentForm.matricola,
          record_type: currentForm.record_type,
          tipologia_idrante: currentForm.tipologia_idrante,
          codice_fiscale: currentForm.codice_fiscale,
          intervento_da_eseguire: currentForm.intervento_da_eseguire,
          note: currentForm.note,
          change_note: currentForm.change_note || null,
        }),
      () => state.setIsEditing(false),
      "Salvataggio correzione fallito",
    );
  }

  function submitValidation() {
    return runMutation(
      (token) => catastoValidateMeterReading(token, currentReading.id),
      () => state.setShowValidateConfirm(false),
      "Validazione lettura fallita",
    );
  }

  return {
    submitEdits,
    submitValidation,
  };
}
