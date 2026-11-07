import { useCallback, useEffect, useMemo, useState } from "react";

import {
  createPresenzeRecoveryAdjustment,
  deletePresenzeRecoveryAdjustment,
  getPresenzeCollaboratorCalendar,
  getPresenzeRecoveryDashboard,
  listPresenzeRecoveryAdjustments,
  reviewPresenzeRecoveryAdjustment,
  updatePresenzeRecoveryAdjustment,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type {
  PresenzeDailyRecord,
  PresenzeRecoveryAdjustment,
  PresenzeRecoveryDashboardResponse,
} from "@/types/api";

import { currentYearBounds } from "./recuperi-format";

export type AdjustmentFormState = {
  id: string | null;
  adjustmentDate: string;
  deltaDays: string;
  kind: "credit" | "debit" | "correction";
  reason: string;
  note: string;
};

export const EMPTY_FORM: AdjustmentFormState = {
  id: null,
  adjustmentDate: "",
  deltaDays: "",
  kind: "correction",
  reason: "",
  note: "",
};

export type PresenzeRecuperiState = ReturnType<typeof usePresenzeRecuperiState>;
export type PresenzeRecuperiLoaders = ReturnType<typeof usePresenzeRecuperiLoaders>;
export type PresenzeRecuperiFormActions = ReturnType<typeof createPresenzeRecuperiFormActions>;
export type PresenzeRecuperiAdjustmentActions = ReturnType<typeof createPresenzeRecuperiAdjustmentActions>;

export function usePresenzeRecuperiState() {
  const initialBounds = currentYearBounds();
  const [dashboard, setDashboard] = useState<PresenzeRecoveryDashboardResponse | null>(null);
  const [dateFrom, setDateFrom] = useState(initialBounds.start);
  const [dateTo, setDateTo] = useState(initialBounds.end);
  const [searchTerm, setSearchTerm] = useState("");
  const [negativeOnly, setNegativeOnly] = useState(false);
  const [pendingValidationOnly, setPendingValidationOnly] = useState(false);
  const [pendingAdjustmentsOnly, setPendingAdjustmentsOnly] = useState(false);
  const [manualAdjustmentsOnly, setManualAdjustmentsOnly] = useState(false);
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState<string>("");
  const [records, setRecords] = useState<PresenzeDailyRecord[]>([]);
  const [adjustments, setAdjustments] = useState<PresenzeRecoveryAdjustment[]>([]);
  const [form, setForm] = useState<AdjustmentFormState>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selectedItem = useMemo(
    () => dashboard?.items.find((item) => item.collaborator_id === selectedCollaboratorId) ?? null,
    [dashboard, selectedCollaboratorId],
  );

  return {
    dashboard,
    setDashboard,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    searchTerm,
    setSearchTerm,
    negativeOnly,
    setNegativeOnly,
    pendingValidationOnly,
    setPendingValidationOnly,
    pendingAdjustmentsOnly,
    setPendingAdjustmentsOnly,
    manualAdjustmentsOnly,
    setManualAdjustmentsOnly,
    selectedCollaboratorId,
    setSelectedCollaboratorId,
    records,
    setRecords,
    adjustments,
    setAdjustments,
    form,
    setForm,
    loading,
    setLoading,
    detailLoading,
    setDetailLoading,
    saving,
    setSaving,
    deletingId,
    setDeletingId,
    error,
    setError,
    success,
    setSuccess,
    selectedItem,
  };
}

// I setter arrivano da usePresenzeRecuperiState: sono restituiti da useState e stabili, per questo compaiono
// nelle deps di loadDashboard e loadDetail dopo le deps dell originale.
export function usePresenzeRecuperiLoaders({
  dateFrom,
  dateTo,
  searchTerm,
  negativeOnly,
  pendingValidationOnly,
  pendingAdjustmentsOnly,
  manualAdjustmentsOnly,
  setLoading,
  setDashboard,
  setSelectedCollaboratorId,
  setError,
  setDetailLoading,
  setRecords,
  setAdjustments,
}: PresenzeRecuperiState) {
  const loadDashboard = useCallback(async (preserveSelection = true) => {
    const token = getStoredAccessToken();
    if (!token) return;
    setLoading(true);
    try {
      const nextDashboard = await getPresenzeRecoveryDashboard(token, {
        dateFrom,
        dateTo,
        q: searchTerm.trim() || undefined,
        negativeOnly,
        pendingValidationOnly,
        pendingAdjustmentsOnly,
        manualAdjustmentsOnly,
      });
      setDashboard(nextDashboard);
      setSelectedCollaboratorId((current) => {
        if (preserveSelection && current && nextDashboard.items.some((item) => item.collaborator_id === current)) {
          return current;
        }
        return nextDashboard.items[0]?.collaborator_id ?? "";
      });
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento dashboard recuperi"));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, manualAdjustmentsOnly, negativeOnly, pendingAdjustmentsOnly, pendingValidationOnly, searchTerm, setLoading, setDashboard, setSelectedCollaboratorId, setError]);

  const loadDetail = useCallback(async (collaboratorId: string) => {
    const token = getStoredAccessToken();
    if (!token || !collaboratorId) return;
    setDetailLoading(true);
    try {
      const [calendar, adjustmentRows] = await Promise.all([
        getPresenzeCollaboratorCalendar(token, collaboratorId, dateFrom, dateTo),
        listPresenzeRecoveryAdjustments(token, collaboratorId),
      ]);
      setRecords(calendar.items.filter((item) => item.grants_recovery_day || item.uses_recovery_day));
      setAdjustments(adjustmentRows);
    } catch (detailError) {
      setError(errorMessageOr(detailError, "Errore caricamento dettaglio recuperi"));
    } finally {
      setDetailLoading(false);
    }
  }, [dateFrom, dateTo, setDetailLoading, setRecords, setAdjustments, setError]);

  return {
    loadDashboard,
    loadDetail,
  };
}

// setRecords e setAdjustments arrivano da usePresenzeRecuperiState (stabili): estendono le deps del terzo effect.
export function usePresenzeRecuperiAutoload(
  {
    selectedCollaboratorId,
    setRecords,
    setAdjustments,
  }: PresenzeRecuperiState,
  {
    loadDashboard,
    loadDetail,
  }: PresenzeRecuperiLoaders,
) {
  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void loadDashboard(false);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [loadDashboard]);

  useEffect(() => {
    if (!selectedCollaboratorId) {
      setRecords([]);
      setAdjustments([]);
      return;
    }
    void loadDetail(selectedCollaboratorId);
  }, [loadDetail, selectedCollaboratorId, setRecords, setAdjustments]);
}

export function createPresenzeRecuperiFormActions(
  {
    selectedCollaboratorId,
    form,
    setForm,
    setSaving,
    setError,
    setSuccess,
  }: PresenzeRecuperiState,
  {
    loadDashboard,
    loadDetail,
  }: PresenzeRecuperiLoaders,
) {
  async function runSavingAction(errorFallback: string, action: () => Promise<void>) {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await action();
      await Promise.all([loadDashboard(), loadDetail(selectedCollaboratorId)]);
    } catch (actionError) {
      setError(errorMessageOr(actionError, errorFallback));
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit() {
    const token = getStoredAccessToken();
    if (!token || !selectedCollaboratorId) return;
    const deltaDays = Number(form.deltaDays);
    if (!form.adjustmentDate || !form.reason.trim() || !Number.isInteger(deltaDays) || deltaDays === 0) {
      setError("Compila data, motivo e delta giorni intero diverso da zero.");
      return;
    }
    await runSavingAction("Errore salvataggio rettifica", async () => {
      if (form.id == null) {
        await createPresenzeRecoveryAdjustment(token, {
          collaborator_id: selectedCollaboratorId,
          adjustment_date: form.adjustmentDate,
          delta_days: deltaDays,
          kind: form.kind,
          reason: form.reason.trim(),
          note: form.note.trim() || null,
        });
        setSuccess("Rettifica recupero creata.");
      } else {
        await updatePresenzeRecoveryAdjustment(token, form.id, {
          adjustment_date: form.adjustmentDate,
          delta_days: deltaDays,
          kind: form.kind,
          reason: form.reason.trim(),
          note: form.note.trim() || null,
        });
        setSuccess("Rettifica recupero aggiornata.");
      }
      setForm(EMPTY_FORM);
    });
  }

  return {
    runSavingAction,
    handleSubmit,
  };
}

export function createPresenzeRecuperiAdjustmentActions(
  {
    selectedCollaboratorId,
    form,
    setForm,
    setDeletingId,
    setError,
    setSuccess,
  }: PresenzeRecuperiState,
  {
    loadDashboard,
    loadDetail,
  }: PresenzeRecuperiLoaders,
  {
    runSavingAction,
  }: PresenzeRecuperiFormActions,
) {
  async function handleReview(adjustmentId: string, approvalStatus: "approved" | "rejected") {
    const token = getStoredAccessToken();
    if (!token || !selectedCollaboratorId) return;
    await runSavingAction("Errore revisione rettifica", async () => {
      await reviewPresenzeRecoveryAdjustment(token, adjustmentId, {
        approval_status: approvalStatus,
        approval_note: approvalStatus === "rejected" ? "Da rivedere da HR." : "Verificata da HR.",
      });
      setSuccess(approvalStatus === "approved" ? "Rettifica approvata." : "Rettifica respinta.");
    });
  }

  async function handleDelete(adjustmentId: string) {
    const token = getStoredAccessToken();
    if (!token || !selectedCollaboratorId) return;
    setDeletingId(adjustmentId);
    setError(null);
    setSuccess(null);
    try {
      await deletePresenzeRecoveryAdjustment(token, adjustmentId);
      if (form.id === adjustmentId) {
        setForm(EMPTY_FORM);
      }
      setSuccess("Rettifica eliminata.");
      await Promise.all([loadDashboard(), loadDetail(selectedCollaboratorId)]);
    } catch (deleteError) {
      setError(errorMessageOr(deleteError, "Errore eliminazione rettifica"));
    } finally {
      setDeletingId(null);
    }
  }

  return {
    handleReview,
    handleDelete,
  };
}
