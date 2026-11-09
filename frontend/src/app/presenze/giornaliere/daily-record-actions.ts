import type { Dispatch, SetStateAction } from "react";

import {
  ApiError,
  refreshPresenzeDailyRecordFromInaz,
  updatePresenzeCollaboratorContractProfile,
  updatePresenzeDailyRecord,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type {
  PresenzeCollaborator,
  PresenzeDailyRecord,
  PresenzeDailyRecordManualUpdateInput,
  PresenzeSyncJob,
} from "@/types/api";
import { defaultContractProfileEditorState } from "./contract-profile-editor-model";
import type { ContractProfileEditorState } from "./contract-profile-editor-model";
import { TERMINAL_SYNC_JOB_STATUSES } from "./inaz-refresh-polling";
import { isFerieRecord } from "./selected-day-detail-model";

export type DailyEditForm = {
  kmValue: string;
  trasfertaMinutes: string;
  trasfertaMontano: boolean;
  reperibilitaGiornaliera: boolean;
  overrideStraordinario: string;
  overrideMpe: string;
  manualNote: string;
  validationNote: string;
};

type DailyRecordMutation = {
  token: string;
  request: () => Promise<PresenzeDailyRecord>;
  success: (updated: PresenzeDailyRecord) => void;
  finish: () => void;
  errorMessage: string;
};

export type DailyRecordMutationDeps = {
  setError: Dispatch<SetStateAction<string | null>>;
  setSuccess: Dispatch<SetStateAction<string | null>>;
  setSavingRecordId: Dispatch<SetStateAction<string | null>>;
  setIsSaving: Dispatch<SetStateAction<boolean>>;
  evictMonthCache: (token: string, workDate: string) => void;
  applyUpdatedRecord: (updated: PresenzeDailyRecord) => void;
};

function parseMinutesInput(value: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;
  const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    return Number(match[1]) * 60 + Number(match[2]);
  }
  const asNumber = Number(normalized);
  if (Number.isFinite(asNumber)) {
    return Math.max(0, Math.round(asNumber));
  }
  return null;
}

function buildDailyRecordEditorUpdate(editor: DailyEditForm, canValidate: boolean): PresenzeDailyRecordManualUpdateInput {
  return {
    km_value: editor.kmValue.trim() ? Number(editor.kmValue) : null,
    trasferta_minutes: parseMinutesInput(editor.trasfertaMinutes),
    trasferta_montano: editor.trasfertaMontano,
    reperibilita_unit: editor.reperibilitaGiornaliera ? "days" : "none",
    reperibilita_quantity: editor.reperibilitaGiornaliera ? 1 : null,
    override_straordinario_minutes: parseMinutesInput(editor.overrideStraordinario),
    override_mpe_minutes: parseMinutesInput(editor.overrideMpe),
    manual_note: editor.manualNote.trim() || null,
    ...(canValidate ? { validation_note: editor.validationNote.trim() || null } : {}),
  };
}

function ignoreInlineDailyRecordSuccess() {}

function createDailyRecordMutationHandler<Arguments extends unknown[]>(
  { setError, evictMonthCache, applyUpdatedRecord }: DailyRecordMutationDeps,
  prepare: (...args: Arguments) => DailyRecordMutation | null,
) {
  return async function executeDailyRecordMutation(...args: Arguments) {
    const mutation = prepare(...args);
    if (!mutation) return;
    try {
      const updated = await mutation.request();
      evictMonthCache(mutation.token, updated.work_date);
      applyUpdatedRecord(updated);
      mutation.success(updated);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : mutation.errorMessage);
    } finally {
      mutation.finish();
    }
  };
}

export function createInlineRecordMutations(
  deps: DailyRecordMutationDeps,
  canEditRecordOperationalData: (record: PresenzeDailyRecord) => boolean,
) {
  const { setError, setSavingRecordId } = deps;

  function finishInlineDailyRecordMutation() {
    setSavingRecordId(null);
  }

  const persistKm = createDailyRecordMutationHandler(deps, (record: PresenzeDailyRecord, rawValue: string) => {
    const token = getStoredAccessToken();
    if (!token) return null;
    const trimmed = rawValue.trim();
    const nextValue = trimmed ? Math.max(0, Math.round(Number(trimmed))) : null;
    if (trimmed && !Number.isFinite(Number(trimmed))) return null;
    if (nextValue === (record.km_value ?? null)) return null;
    setSavingRecordId(record.id);
    setError(null);
    return {
      token,
      request: () => updatePresenzeDailyRecord(token, record.id, { km_value: nextValue }),
      success: ignoreInlineDailyRecordSuccess,
      finish: finishInlineDailyRecordMutation,
      errorMessage: "Errore salvataggio KM",
    };
  });

  const persistReperibilita = createDailyRecordMutationHandler(deps, (record: PresenzeDailyRecord, enabled: boolean) => {
    const token = getStoredAccessToken();
    if (!token || !canEditRecordOperationalData(record) || isFerieRecord(record)) return null;
    const nextUnit = enabled ? "days" : "none";
    const nextQuantity = enabled ? 1 : null;
    setSavingRecordId(record.id);
    setError(null);
    return {
      token,
      request: () => updatePresenzeDailyRecord(token, record.id, {
        reperibilita_unit: nextUnit,
        reperibilita_quantity: nextQuantity,
      }),
      success: ignoreInlineDailyRecordSuccess,
      finish: finishInlineDailyRecordMutation,
      errorMessage: "Errore salvataggio reperibilita",
    };
  });

  return { persistKm, persistReperibilita };
}

export function createEditorRecordMutations(
  deps: DailyRecordMutationDeps,
  selectedRecord: PresenzeDailyRecord | null,
  editor: DailyEditForm | null,
  canValidate: boolean,
) {
  const { setError, setSuccess, setIsSaving } = deps;

  function finishEditorDailyRecordMutation() {
    setIsSaving(false);
  }

  const handleSaveEditor = createDailyRecordMutationHandler(deps, () => {
    const token = getStoredAccessToken();
    if (!token || !selectedRecord || !editor) return null;
    setIsSaving(true);
    setError(null);
    setSuccess(null);
    return {
      token,
      request: () => updatePresenzeDailyRecord(token, selectedRecord.id, buildDailyRecordEditorUpdate(editor, canValidate)),
      success: (updated: PresenzeDailyRecord) => setSuccess(`Giornata ${updated.work_date} aggiornata.`),
      finish: finishEditorDailyRecordMutation,
      errorMessage: "Errore salvataggio giornaliera",
    };
  });

  const handleValidation = createDailyRecordMutationHandler(deps, (status: "pending" | "validated") => {
    const token = getStoredAccessToken();
    if (!token || !selectedRecord || !editor || !canValidate) return null;
    setIsSaving(true);
    setError(null);
    setSuccess(null);
    return {
      token,
      request: () => updatePresenzeDailyRecord(token, selectedRecord.id, {
        validation_status: status,
        validation_note: editor.validationNote.trim() || null,
      }),
      success: (updated: PresenzeDailyRecord) => setSuccess(status === "validated" ? `Giornata ${updated.work_date} validata.` : `Validazione rimossa per ${updated.work_date}.`),
      finish: finishEditorDailyRecordMutation,
      errorMessage: "Errore validazione giornaliera",
    };
  });

  return { handleSaveEditor, handleValidation };
}

type RefreshFromInazDeps = {
  selectedRecord: PresenzeDailyRecord | null;
  selectedCollaborator: PresenzeCollaborator | null;
  setError: Dispatch<SetStateAction<string | null>>;
  setSuccess: Dispatch<SetStateAction<string | null>>;
  setIsRefreshingFromInaz: Dispatch<SetStateAction<boolean>>;
  setRefreshSyncJob: Dispatch<SetStateAction<PresenzeSyncJob | null>>;
  setRefreshModalMessage: Dispatch<SetStateAction<{ tone: "success" | "error" | "info"; text: string } | null>>;
};

export function createRefreshFromInazHandler({
  selectedRecord,
  selectedCollaborator,
  setError,
  setSuccess,
  setIsRefreshingFromInaz,
  setRefreshSyncJob,
  setRefreshModalMessage,
}: RefreshFromInazDeps) {
  return async function handleRefreshFromInaz() {
    const token = getStoredAccessToken();
    if (!token || !selectedRecord || !selectedCollaborator?.employee_code) return;
    setIsRefreshingFromInaz(true);
    setRefreshSyncJob(null);
    setError(null);
    setSuccess(null);
    setRefreshModalMessage(null);
    try {
      const job = await refreshPresenzeDailyRecordFromInaz(token, selectedRecord.id);
      setRefreshSyncJob(job);
      setRefreshModalMessage({
        tone: "info",
        text: `Recupero dati INAZ accodato per ${selectedCollaborator.name} · ${selectedRecord.work_date}.`,
      });
      if (TERMINAL_SYNC_JOB_STATUSES.has(job.status)) {
        setIsRefreshingFromInaz(false);
      }
    } catch (refreshError) {
      setIsRefreshingFromInaz(false);
      if (refreshError instanceof ApiError && refreshError.status === 409) {
        setRefreshModalMessage({
          tone: "error",
          text: "Recupero INAZ non avviato: c'e gia una sincronizzazione Presenze in corso o in coda. Attendi la fine oppure annulla il job dalla pagina Sync Presenze.",
        });
        return;
      }
      setRefreshModalMessage({
        tone: "error",
        text: refreshError instanceof Error ? refreshError.message : "Errore avvio recupero dati da INAZ",
      });
    }
  }
}

export function createSaveContractProfileHandler({
  canManageContractProfile,
  contractProfileEditor,
  setError,
  setSuccess,
  setSavingContractProfile,
  setCollaborators,
  setContractProfileEditor,
}: {
  canManageContractProfile: boolean;
  contractProfileEditor: ContractProfileEditorState | null;
  setError: Dispatch<SetStateAction<string | null>>;
  setSuccess: Dispatch<SetStateAction<string | null>>;
  setSavingContractProfile: Dispatch<SetStateAction<boolean>>;
  setCollaborators: Dispatch<SetStateAction<PresenzeCollaborator[]>>;
  setContractProfileEditor: Dispatch<SetStateAction<ContractProfileEditorState | null>>;
}) {
  return async function handleSaveCollaboratorContractProfile(collaborator: PresenzeCollaborator) {
    const token = getStoredAccessToken();
    if (!token || !canManageContractProfile || !contractProfileEditor) return;
    setSavingContractProfile(true);
    setError(null);
    setSuccess(null);
    try {
      if (contractProfileEditor.contractKind === "operaio" && !contractProfileEditor.operaiGroup) {
        setError("Per il profilo operaio devi indicare il gruppo operaio.");
        return;
      }
      const updated = await updatePresenzeCollaboratorContractProfile(token, collaborator.id, {
        contract_kind: contractProfileEditor.contractKind || null,
        operai_group: contractProfileEditor.contractKind === "operaio" ? contractProfileEditor.operaiGroup as NonNullable<PresenzeCollaborator["operai_group"]> : null,
        standard_daily_minutes: contractProfileEditor.standardDailyMinutes.trim()
          ? Number(contractProfileEditor.standardDailyMinutes)
          : null,
      });
      setCollaborators((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setContractProfileEditor(defaultContractProfileEditorState(updated));
      setSuccess(`Profilo contrattuale aggiornato per ${updated.name}.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Errore salvataggio profilo contrattuale");
    } finally {
      setSavingContractProfile(false);
    }
  }
}
