import { useCallback, useEffect, useMemo, useState } from "react";

import { currentYearBounds } from "@/components/presenze/recuperi/recuperi-format";
import {
  createPresenzeBankHoursAdjustment,
  deletePresenzeBankHoursAdjustment,
  getPresenzeBankHoursCollaboratorDetail,
  getPresenzeBankHoursDashboard,
  reviewPresenzeBankHoursAdjustment,
  updatePresenzeBankHoursAdjustment,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type {
  PresenzeBankHoursCollaboratorDetailResponse,
  PresenzeBankHoursDashboardResponse,
} from "@/types/api";

import type { AdjustmentFormState } from "./adjustment-form-fields";
import { buildSuggestedLiquidationReason, parseDeltaMinutes } from "./banca-ore-format";

export const EMPTY_FORM: AdjustmentFormState = {
  id: null,
  adjustmentDate: "",
  kind: "correction",
  deltaHours: "",
  reason: "",
  note: "",
};

export type PresenzeBankHoursState = ReturnType<typeof usePresenzeBankHoursState>;
export type PresenzeBankHoursLoaders = ReturnType<typeof usePresenzeBankHoursLoaders>;
export type PresenzeBankHoursFormActions = ReturnType<typeof createPresenzeBankHoursFormActions>;
export type PresenzeBankHoursAdjustmentActions = ReturnType<typeof createPresenzeBankHoursAdjustmentActions>;

export function usePresenzeBankHoursState() {
  const initialBounds = currentYearBounds();
  const [dashboard, setDashboard] = useState<PresenzeBankHoursDashboardResponse | null>(null);
  const [detail, setDetail] = useState<PresenzeBankHoursCollaboratorDetailResponse | null>(null);
  const [dateFrom, setDateFrom] = useState(initialBounds.start);
  const [dateTo, setDateTo] = useState(initialBounds.end);
  const [searchTerm, setSearchTerm] = useState("");
  const [negativeOnly, setNegativeOnly] = useState(false);
  const [pendingAdjustmentsOnly, setPendingAdjustmentsOnly] = useState(false);
  const [manualAdjustmentsOnly, setManualAdjustmentsOnly] = useState(false);
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState<string>("");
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
    detail,
    setDetail,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    searchTerm,
    setSearchTerm,
    negativeOnly,
    setNegativeOnly,
    pendingAdjustmentsOnly,
    setPendingAdjustmentsOnly,
    manualAdjustmentsOnly,
    setManualAdjustmentsOnly,
    selectedCollaboratorId,
    setSelectedCollaboratorId,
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
  };
}

// I setter arrivano da usePresenzeBankHoursState: sono restituiti da useState e stabili, per questo compaiono
// nelle deps di loadDashboard e loadDetail dopo le deps dell originale.
export function usePresenzeBankHoursLoaders({
  dateFrom,
  dateTo,
  searchTerm,
  negativeOnly,
  pendingAdjustmentsOnly,
  manualAdjustmentsOnly,
  setLoading,
  setDashboard,
  setSelectedCollaboratorId,
  setError,
  setDetailLoading,
  setDetail,
}: PresenzeBankHoursState) {
  const loadDashboard = useCallback(async (preserveSelection = true) => {
    const token = getStoredAccessToken();
    if (!token) return;
    setLoading(true);
    try {
      const nextDashboard = await getPresenzeBankHoursDashboard(token, {
        dateFrom,
        dateTo,
        q: searchTerm.trim() || undefined,
        negativeOnly,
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
      setError(errorMessageOr(loadError, "Errore caricamento dashboard banca ore"));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, manualAdjustmentsOnly, negativeOnly, pendingAdjustmentsOnly, searchTerm, setLoading, setDashboard, setSelectedCollaboratorId, setError]);

  const loadDetail = useCallback(async (collaboratorId: string) => {
    const token = getStoredAccessToken();
    if (!token) return;
    setDetailLoading(true);
    try {
      const response = await getPresenzeBankHoursCollaboratorDetail(token, collaboratorId, { dateFrom, dateTo });
      setDetail(response);
    } catch (detailError) {
      setError(errorMessageOr(detailError, "Errore caricamento dettaglio banca ore"));
    } finally {
      setDetailLoading(false);
    }
  }, [dateFrom, dateTo, setDetailLoading, setDetail, setError]);

  return {
    loadDashboard,
    loadDetail,
  };
}

// setDetail arriva da usePresenzeBankHoursState (stabile): estende le deps del terzo effect.
export function usePresenzeBankHoursAutoload(
  {
    selectedCollaboratorId,
    setDetail,
  }: PresenzeBankHoursState,
  {
    loadDashboard,
    loadDetail,
  }: PresenzeBankHoursLoaders,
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
      setDetail(null);
      return;
    }
    void loadDetail(selectedCollaboratorId);
  }, [loadDetail, selectedCollaboratorId, setDetail]);
}

export function createPresenzeBankHoursFormActions(
  {
    detail,
    dateTo,
    selectedCollaboratorId,
    form,
    setForm,
    setSaving,
    setError,
    setSuccess,
  }: PresenzeBankHoursState,
  {
    loadDashboard,
    loadDetail,
  }: PresenzeBankHoursLoaders,
) {
  async function handleSubmit() {
    const token = getStoredAccessToken();
    if (!token || !selectedCollaboratorId) return;
    const deltaMinutes = parseDeltaMinutes(form.kind, form.deltaHours);
    if (!form.adjustmentDate || !form.reason.trim() || deltaMinutes == null) {
      setError("Compila data, tipo, delta ore e motivo.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        adjustment_date: form.adjustmentDate,
        delta_minutes: deltaMinutes,
        kind: form.kind,
        reason: form.reason.trim(),
        note: form.note.trim() || null,
      };
      if (form.id == null) {
        await createPresenzeBankHoursAdjustment(token, { collaborator_id: selectedCollaboratorId, ...payload });
        setSuccess("Rettifica banca ore creata.");
      } else {
        await updatePresenzeBankHoursAdjustment(token, form.id, payload);
        setSuccess("Rettifica banca ore aggiornata.");
      }
      setForm(EMPTY_FORM);
      await Promise.all([loadDashboard(), loadDetail(selectedCollaboratorId)]);
    } catch (submitError) {
      setError(errorMessageOr(submitError, "Errore salvataggio rettifica banca ore"));
    } finally {
      setSaving(false);
    }
  }

  function applyLiquidationGuidance() {
    // Invariante: "Proponi liquidazione" e renderizzato solo quando detail non e nullo.
    const suggestedMinutes = detail!.liquidation_guidance.suggested_minutes;
    if (suggestedMinutes <= 0) {
      setError("Nel periodo selezionato non risultano minuti liquidabili da precompilare.");
      return;
    }
    setError(null);
    setSuccess("Liquidazione guidata caricata nel form.");
    setForm((current) => ({
      ...current,
      id: null,
      adjustmentDate: dateTo,
      kind: "liquidation",
      deltaHours: String(suggestedMinutes / 60),
      reason: buildSuggestedLiquidationReason(detail!),
      note: detail!.liquidation_guidance.notes.join(" "),
    }));
  }

  return {
    handleSubmit,
    applyLiquidationGuidance,
  };
}

export function createPresenzeBankHoursAdjustmentActions(
  {
    selectedCollaboratorId,
    form,
    setForm,
    setSaving,
    setDeletingId,
    setError,
    setSuccess,
  }: PresenzeBankHoursState,
  {
    loadDashboard,
    loadDetail,
  }: PresenzeBankHoursLoaders,
) {
  async function handleReview(adjustmentId: string, approvalStatus: "approved" | "rejected") {
    const token = getStoredAccessToken();
    if (!token || !selectedCollaboratorId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await reviewPresenzeBankHoursAdjustment(token, adjustmentId, {
        approval_status: approvalStatus,
        approval_note: approvalStatus === "approved" ? "Verificata da HR." : "Da rivedere da HR.",
      });
      setSuccess(approvalStatus === "approved" ? "Rettifica approvata." : "Rettifica respinta.");
      await Promise.all([loadDashboard(), loadDetail(selectedCollaboratorId)]);
    } catch (reviewError) {
      setError(errorMessageOr(reviewError, "Errore revisione rettifica banca ore"));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(adjustmentId: string) {
    const token = getStoredAccessToken();
    if (!token || !selectedCollaboratorId) return;
    setDeletingId(adjustmentId);
    setError(null);
    setSuccess(null);
    try {
      await deletePresenzeBankHoursAdjustment(token, adjustmentId);
      if (form.id === adjustmentId) {
        setForm(EMPTY_FORM);
      }
      setSuccess("Rettifica eliminata.");
      await Promise.all([loadDashboard(), loadDetail(selectedCollaboratorId)]);
    } catch (deleteError) {
      setError(errorMessageOr(deleteError, "Errore eliminazione rettifica banca ore"));
    } finally {
      setDeletingId(null);
    }
  }

  return {
    handleReview,
    handleDelete,
  };
}
