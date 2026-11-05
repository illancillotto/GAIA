import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  bootstrapPresenzeHolidays,
  createPresenzeHoliday,
  deletePresenzeHoliday,
  listPresenzeHolidays,
  updatePresenzeHoliday,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { PresenzeHoliday } from "@/types/api";

import type { HolidayFormState } from "./holiday-editor-card";

type HolidayAction<T> = {
  setBusy: (value: T) => void;
  busy: T;
  idle: T;
  invalidMessage: string | null;
  errorFallback: string;
  run: (token: string) => Promise<void>;
};

const EMPTY_FORM: HolidayFormState = {
  holidayDate: "",
  label: "",
  companyCode: "",
  holidayKind: "ordinary",
};

const HOLIDAY_SAVE_SUCCESS: Record<HolidayFormState["holidayKind"], { created: string; updated: string }> = {
  ordinary: { created: "Giornata festiva aggiunta.", updated: "Giornata festiva aggiornata." },
  suppressed: { created: "Festivita soppressa aggiunta.", updated: "Festivita soppressa aggiornata." },
  working_override: { created: "Override lavorativo aggiunto.", updated: "Override lavorativo aggiornato." },
};

function currentYearValue(): string {
  return String(new Date().getFullYear());
}

function normalizeYear(rawValue: string): number {
  const parsed = Number(rawValue);
  return Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : new Date().getFullYear();
}

function holidayFormFromItem(item: PresenzeHoliday): HolidayFormState {
  return {
    holidayDate: item.holiday_date.slice(0, 10),
    label: item.label,
    companyCode: item.company_code ?? "",
    holidayKind: item.holiday_kind,
  };
}

export function useHolidaysPageState() {
  const formCardRef = useRef<HTMLElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [year, setYear] = useState(currentYearValue());
  const [holidays, setHolidays] = useState<PresenzeHoliday[]>([]);
  const [form, setForm] = useState<HolidayFormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [busyDeleteId, setBusyDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadHolidays = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) return;
    setLoading(true);
    try {
      const items = await listPresenzeHolidays(token, normalizeYear(year));
      setHolidays(items);
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento festivita giornaliere"));
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    void loadHolidays();
  }, [loadHolidays]);

  const festiveDays = useMemo(() => holidays.filter((item) => item.holiday_kind === "ordinary"), [holidays]);
  const suppressedDays = useMemo(() => holidays.filter((item) => item.holiday_kind === "suppressed"), [holidays]);
  const workingOverrideDays = useMemo(
    () => holidays.filter((item) => item.holiday_kind === "working_override"),
    [holidays],
  );

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
  }

  function startEdit(item: PresenzeHoliday) {
    setEditingId(item.id);
    setForm(holidayFormFromItem(item));
    setError(null);
    setSuccess(null);
    formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    dateInputRef.current?.focus();
  }

  return {
    formCardRef,
    dateInputRef,
    year,
    setYear,
    form,
    setForm,
    editingId,
    loading,
    saving,
    setSaving,
    bootstrapping,
    setBootstrapping,
    busyDeleteId,
    setBusyDeleteId,
    error,
    setError,
    success,
    setSuccess,
    loadHolidays,
    festiveDays,
    suppressedDays,
    workingOverrideDays,
    resetForm,
    startEdit,
  };
}

export type HolidaysPageState = ReturnType<typeof useHolidaysPageState>;

async function runHolidayAction<T>(state: HolidaysPageState, action: HolidayAction<T>) {
  const token = getStoredAccessToken();
  if (!token) return;
  if (action.invalidMessage) {
    state.setError(action.invalidMessage);
    return;
  }
  action.setBusy(action.busy);
  state.setError(null);
  state.setSuccess(null);
  try {
    await action.run(token);
    await state.loadHolidays();
  } catch (actionError) {
    state.setError(errorMessageOr(actionError, action.errorFallback));
  } finally {
    action.setBusy(action.idle);
  }
}

export function createHolidayActions(state: HolidaysPageState) {
  function handleSubmit() {
    return runHolidayAction(state, {
      setBusy: state.setSaving,
      busy: true,
      idle: false,
      invalidMessage: state.form.holidayDate && state.form.label.trim() ? null : "Compila almeno data ed etichetta.",
      errorFallback: "Errore salvataggio festivita",
      run: async (token) => {
        const payload = {
          holiday_date: state.form.holidayDate,
          label: state.form.label.trim(),
          company_code: state.form.companyCode.trim() || null,
          holiday_kind: state.form.holidayKind,
        };

        if (state.editingId == null) {
          await createPresenzeHoliday(token, payload);
          state.setSuccess(HOLIDAY_SAVE_SUCCESS[state.form.holidayKind].created);
        } else {
          await updatePresenzeHoliday(token, state.editingId, payload);
          state.setSuccess(HOLIDAY_SAVE_SUCCESS[state.form.holidayKind].updated);
        }

        state.resetForm();
      },
    });
  }

  function handleBootstrap() {
    return runHolidayAction(state, {
      setBusy: state.setBootstrapping,
      busy: true,
      idle: false,
      invalidMessage: null,
      errorFallback: "Errore bootstrap festivita",
      run: async (token) => {
        const result = await bootstrapPresenzeHolidays(token, normalizeYear(state.year));
        state.setSuccess(`Bootstrap completato: ${result.created} voci inserite o recuperate.`);
      },
    });
  }

  function handleDelete(holidayId: number) {
    return runHolidayAction(state, {
      setBusy: state.setBusyDeleteId,
      busy: holidayId,
      idle: null,
      invalidMessage: null,
      errorFallback: "Errore eliminazione festivita",
      run: async (token) => {
        await deletePresenzeHoliday(token, holidayId);
        if (state.editingId === holidayId) {
          state.resetForm();
        }
        state.setSuccess("Voce eliminata.");
      },
    });
  }

  return {
    handleSubmit,
    handleBootstrap,
    handleDelete,
  };
}
