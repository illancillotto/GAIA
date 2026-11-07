import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  anomalyBadgeVariant,
  formatMinutesInput,
  MONTHS_TO_SCAN,
  parseMinutesInput,
  type DailyEditForm,
} from "@/components/presenze/anomalie/anomalie-format";
import { Badge } from "@/components/ui/badge";
import {
  getCurrentUser,
  getPresenzeAnomalyMonthSummary,
  getPresenzeDailyRecord,
  listPresenzeAnomalyRecords,
  listPresenzeCollaborators,
  updatePresenzeDailyRecord,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import {
  currentMonthValue,
  monthBounds,
  previousMonthValue,
  shouldAutoLoadPreviousMonth,
  summarizeMonthsWithAnomalies,
  type MonthAnomalySummary,
} from "@/lib/presenze-anomaly-months";
import type { CurrentUser, PresenzeAnomalyListItem, PresenzeCollaborator, PresenzeDailyRecord } from "@/types/api";

export function usePresenzeAnomalieState() {
  const calendarMonth = useMemo(() => currentMonthValue(), []);
  const initialFallbackApplied = useRef(false);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [records, setRecords] = useState<PresenzeAnomalyListItem[]>([]);
  const [collaborators, setCollaborators] = useState<PresenzeCollaborator[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(calendarMonth);
  const [monthsWithAnomalies, setMonthsWithAnomalies] = useState<MonthAnomalySummary[]>([]);
  const [isScanningMonths, setIsScanningMonths] = useState(false);
  const [hasScannedMonths, setHasScannedMonths] = useState(false);
  const [autoFallbackFromMonth, setAutoFallbackFromMonth] = useState<string | null>(null);
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState("");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search.trim());
  const [onlyAnomalies, setOnlyAnomalies] = useState(true);
  const [onlyRequests, setOnlyRequests] = useState(false);
  const [selectedRecordId, setSelectedRecordId] = useState("");
  const [recordDetails, setRecordDetails] = useState<Record<string, PresenzeDailyRecord>>({});
  const [editor, setEditor] = useState<DailyEditForm | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingRows, setIsLoadingRows] = useState(false);
  const [isLoadingRecordDetail, setIsLoadingRecordDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  return {
    calendarMonth,
    initialFallbackApplied,
    currentUser,
    setCurrentUser,
    records,
    setRecords,
    collaborators,
    setCollaborators,
    selectedMonth,
    setSelectedMonth,
    monthsWithAnomalies,
    setMonthsWithAnomalies,
    isScanningMonths,
    setIsScanningMonths,
    hasScannedMonths,
    setHasScannedMonths,
    autoFallbackFromMonth,
    setAutoFallbackFromMonth,
    selectedCollaboratorId,
    setSelectedCollaboratorId,
    search,
    setSearch,
    deferredSearch,
    onlyAnomalies,
    setOnlyAnomalies,
    onlyRequests,
    setOnlyRequests,
    selectedRecordId,
    setSelectedRecordId,
    recordDetails,
    setRecordDetails,
    editor,
    setEditor,
    isSaving,
    setIsSaving,
    isLoadingRows,
    setIsLoadingRows,
    isLoadingRecordDetail,
    setIsLoadingRecordDetail,
    error,
    setError,
    success,
    setSuccess,
  };
}

export type PresenzeAnomalieState = ReturnType<typeof usePresenzeAnomalieState>;

export function usePresenzeAnomalieSessionLoad({ setCurrentUser, setCollaborators, setError }: PresenzeAnomalieState) {
  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    getCurrentUser(token)
      .then(async (sessionUser) => {
        setCurrentUser(sessionUser);
        const collaboratorResponse = await listPresenzeCollaborators(token, { page: 1, pageSize: 200 });
        setCollaborators(collaboratorResponse.items);
      })
      .catch((loadError) => setError(errorMessageOr(loadError, "Errore caricamento anomalie")));
  }, [setCurrentUser, setCollaborators, setError]);
}

export function usePresenzeAnomalieRowsLoad({
  calendarMonth,
  initialFallbackApplied,
  setRecords,
  selectedMonth,
  setSelectedMonth,
  setMonthsWithAnomalies,
  setAutoFallbackFromMonth,
  selectedCollaboratorId,
  deferredSearch,
  onlyAnomalies,
  onlyRequests,
  setSelectedRecordId,
  setRecordDetails,
  setIsLoadingRows,
  setError,
}: PresenzeAnomalieState) {
  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    const { start, end } = monthBounds(selectedMonth);
    setIsLoadingRows(true);
    setError(null);
    listPresenzeAnomalyRecords(token, {
      dateFrom: start,
      dateTo: end,
      collaboratorId: selectedCollaboratorId || undefined,
      q: deferredSearch || undefined,
      onlyAnomalies,
      onlyRequests,
      page: 1,
      pageSize: 5000,
    })
      .then((response) => {
        const anomalyCount = response.items.filter((item) => item.has_anomalies).length;
        if (
          shouldAutoLoadPreviousMonth({
            selectedMonth,
            calendarMonth,
            anomalyCount,
            alreadyApplied: initialFallbackApplied.current,
          })
        ) {
          initialFallbackApplied.current = true;
          const previousMonth = previousMonthValue(calendarMonth);
          setAutoFallbackFromMonth(calendarMonth);
          setSelectedMonth(previousMonth);
          return;
        }
        initialFallbackApplied.current = true;
        setRecords(response.items);
        setRecordDetails({});
        setSelectedRecordId("");
        setMonthsWithAnomalies((current) =>
          summarizeMonthsWithAnomalies([
            ...current.filter((entry) => entry.month !== selectedMonth),
            { month: selectedMonth, count: anomalyCount },
          ]),
        );
      })
      .catch((loadError) => setError(errorMessageOr(loadError, "Errore caricamento anomalie")))
      .finally(() => setIsLoadingRows(false));
  }, [
    calendarMonth, deferredSearch, onlyAnomalies, onlyRequests, selectedCollaboratorId, selectedMonth,
    initialFallbackApplied, setRecords, setSelectedMonth, setMonthsWithAnomalies, setAutoFallbackFromMonth,
    setSelectedRecordId, setRecordDetails, setIsLoadingRows, setError,
  ]);
}

export function usePresenzeAnomalieSelection({
  records,
  collaborators,
  selectedRecordId,
  recordDetails,
  setRecordDetails,
  setEditor,
  setIsLoadingRecordDetail,
  setError,
}: PresenzeAnomalieState) {
  const collaboratorMap = useMemo(() => new Map(collaborators.map((item) => [item.id, item])), [collaborators]);

  const selectedRecord = useMemo(
    () => (selectedRecordId ? (recordDetails[selectedRecordId] ?? null) : null),
    [recordDetails, selectedRecordId],
  );

  const selectedRow = useMemo(
    () => (selectedRecordId ? records.find((record) => record.id === selectedRecordId) ?? null : null),
    [records, selectedRecordId],
  );

  useEffect(() => {
    if (!selectedRecord) {
      setEditor(null);
      return;
    }
    setEditor({
      kmValue: selectedRecord.km_value != null ? String(selectedRecord.km_value) : "",
      trasfertaMinutes: formatMinutesInput(selectedRecord.trasferta_minutes),
      trasfertaMontano: selectedRecord.trasferta_montano,
      reperibilitaGiornaliera: selectedRecord.reperibilita_unit !== "none" && (selectedRecord.reperibilita_quantity ?? 0) > 0,
      overrideStraordinario: formatMinutesInput(selectedRecord.override_straordinario_minutes),
      overrideMpe: formatMinutesInput(selectedRecord.override_mpe_minutes),
      manualNote: selectedRecord.manual_note ?? "",
    });
  }, [selectedRecord, setEditor]);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token || !selectedRecordId || recordDetails[selectedRecordId]) return;
    setIsLoadingRecordDetail(true);
    getPresenzeDailyRecord(token, selectedRecordId)
      .then((detail) => {
        setRecordDetails((current) => ({ ...current, [detail.id]: detail }));
      })
      .catch((loadError) => setError(errorMessageOr(loadError, "Errore caricamento dettaglio giornaliera")))
      .finally(() => setIsLoadingRecordDetail(false));
  }, [recordDetails, selectedRecordId, setRecordDetails, setIsLoadingRecordDetail, setError]);

  return {
    collaboratorMap,
    selectedRecord,
    selectedRow,
  };
}

export type PresenzeAnomalieSelection = ReturnType<typeof usePresenzeAnomalieSelection>;

export function usePresenzeAnomalieView({
  currentUser,
  records,
  selectedMonth,
  monthsWithAnomalies,
  isScanningMonths,
  hasScannedMonths,
  autoFallbackFromMonth,
}: PresenzeAnomalieState) {
  const canEdit = Boolean(currentUser);
  const otherMonthsWithAnomalies = useMemo(
    () => monthsWithAnomalies.filter((entry) => entry.month !== selectedMonth),
    [monthsWithAnomalies, selectedMonth],
  );
  const showMonthNavigation = Boolean(autoFallbackFromMonth) || otherMonthsWithAnomalies.length > 0 || isScanningMonths || hasScannedMonths;
  const totalAnomalyRows = useMemo(() => records.filter((row) => row.has_anomalies).length, [records]);
  const totalRequestRows = useMemo(() => records.filter((row) => row.has_requests).length, [records]);
  const totalSpecialRows = useMemo(() => records.filter((row) => row.special_day).length, [records]);

  return {
    canEdit,
    otherMonthsWithAnomalies,
    showMonthNavigation,
    totalAnomalyRows,
    totalRequestRows,
    totalSpecialRows,
  };
}

export type PresenzeAnomalieView = ReturnType<typeof usePresenzeAnomalieView>;

export function usePresenzeAnomalieColumns() {
  return useMemo<ColumnDef<PresenzeAnomalyListItem>[]>(
    () => [
      { header: "Data", accessorKey: "work_date" },
      {
        header: "Collaboratore",
        accessorKey: "collaborator_name",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-gray-900">{row.original.collaborator_name}</p>
            <p className="text-xs text-gray-500">
              {row.original.collaborator_code} · {row.original.company}
            </p>
          </div>
        ),
      },
      {
        header: "Stato",
        accessorKey: "status",
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={anomalyBadgeVariant(row.original.has_anomalies, row.original.special_day)}>
              {row.original.status ?? "—"}
            </Badge>
            {row.original.has_requests ? <Badge variant="neutral">richieste</Badge> : null}
            {row.original.special_day ? <Badge variant="warning">speciale</Badge> : null}
          </div>
        ),
      },
      { header: "Orario", accessorKey: "programmed_schedule" },
      {
        header: "Evidenze",
        accessorKey: "evidenze",
        cell: ({ row }) => <span className="text-sm text-gray-600">{row.original.evidenze ?? "—"}</span>,
      },
    ],
    [],
  );
}

export function createAnomalieMonthActions(state: PresenzeAnomalieState) {
  async function handleScanMonths() {
    const token = getStoredAccessToken();
    if (!token) return;
    state.setIsScanningMonths(true);
    state.setError(null);
    try {
      const response = await getPresenzeAnomalyMonthSummary(token, {
        months: MONTHS_TO_SCAN,
        anchorMonth: state.calendarMonth,
        collaboratorId: state.selectedCollaboratorId || undefined,
      });
      state.setMonthsWithAnomalies(summarizeMonthsWithAnomalies(response.items));
      state.setHasScannedMonths(true);
    } catch (loadError) {
      state.setError(errorMessageOr(loadError, "Errore scansione mesi con anomalie"));
    } finally {
      state.setIsScanningMonths(false);
    }
  }

  function selectMonth(month: string) {
    state.setAutoFallbackFromMonth(null);
    state.setSelectedMonth(month);
  }

  return {
    handleScanMonths,
    selectMonth,
  };
}

export type AnomalieMonthActions = ReturnType<typeof createAnomalieMonthActions>;

export function createAnomalieEditorActions(state: PresenzeAnomalieState, selection: PresenzeAnomalieSelection) {
  function updateEditor(patch: Partial<DailyEditForm>) {
    // The editor fields are rendered only while `editor` is set, and it is reset to null only by the
    // selection effect after a commit that already removed them: the updater never sees a null form.
    state.setEditor((current) => ({ ...(current as DailyEditForm), ...patch }));
  }

  async function handleSave() {
    const token = getStoredAccessToken();
    if (!token || !selection.selectedRecord || !state.editor) return;
    state.setIsSaving(true);
    state.setError(null);
    state.setSuccess(null);
    try {
      const updated = await updatePresenzeDailyRecord(token, selection.selectedRecord.id, {
        km_value: state.editor.kmValue.trim() ? Number(state.editor.kmValue) : null,
        trasferta_minutes: parseMinutesInput(state.editor.trasfertaMinutes),
        trasferta_montano: state.editor.trasfertaMontano,
        reperibilita_unit: state.editor.reperibilitaGiornaliera ? "days" : "none",
        reperibilita_quantity: state.editor.reperibilitaGiornaliera ? 1 : null,
        override_straordinario_minutes: parseMinutesInput(state.editor.overrideStraordinario),
        override_mpe_minutes: parseMinutesInput(state.editor.overrideMpe),
        manual_note: state.editor.manualNote.trim() || null,
      });
      state.setRecords((current) =>
        current.map((item) =>
          item.id === updated.id
            ? {
                ...item,
                km_value: updated.km_value,
              }
            : item,
        ),
      );
      state.setRecordDetails((current) => ({ ...current, [updated.id]: updated }));
      state.setSuccess(`Giornata ${updated.work_date} aggiornata.`);
    } catch (saveError) {
      state.setError(errorMessageOr(saveError, "Errore salvataggio giornaliera"));
    } finally {
      state.setIsSaving(false);
    }
  }

  return {
    updateEditor,
    handleSave,
  };
}

export type AnomalieEditorActions = ReturnType<typeof createAnomalieEditorActions>;
