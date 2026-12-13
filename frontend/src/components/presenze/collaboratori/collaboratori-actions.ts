import { mapPresenzeCollaboratorApplicationUser, updatePresenzeCollaboratorContractProfile } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";

import { MAPPING_ROWS_INCREMENT, payloadFromContractWizardSelection, type CollaboratorRow } from "./collaboratori-format";
import type {
  CollaboratorFilteredRows,
  CollaboratorPanelsView,
  PresenzeCollaboratoriLoad,
  PresenzeCollaboratoriState,
} from "./use-presenze-collaboratori";

export type CollaboratorDetailActions = ReturnType<typeof createCollaboratorDetailActions>;
export type ContractWizardActions = ReturnType<typeof createContractWizardActions>;

export function createCollaboratorDetailActions(
  {
    detailModalDirty,
    setSelectedCollaborator,
    setDetailModalDirty,
    setRefreshingList,
    setError,
  }: PresenzeCollaboratoriState,
  {
    reloadCollaboratorsPageData,
  }: PresenzeCollaboratoriLoad,
) {
  async function closeDetailModal() {
    if (detailModalDirty) {
      setRefreshingList(true);
      try {
        await reloadCollaboratorsPageData();
        setError(null);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Errore aggiornamento elenco collaboratori");
      } finally {
        setRefreshingList(false);
      }
    }
    setSelectedCollaborator(null);
    setDetailModalDirty(false);
  }

  function openDetailModal(row: CollaboratorRow) {
    setDetailModalDirty(false);
    setSelectedCollaborator(row);
  }

  return {
    closeDetailModal,
    openDetailModal,
  };
}

export function createCollaboratorMappingActions({
  collaborators,
  setCollaborators,
  selectedMappings,
  setSelectedMappings,
  setError,
  setVisibleMappingRowsCount,
}: PresenzeCollaboratoriState) {
  function handleMappingChange(rowId: string, value: string) {
    setSelectedMappings((current) => ({ ...current, [rowId]: value }));
  }

  function handleShowMoreMappingRows() {
    setVisibleMappingRowsCount((current) => current + MAPPING_ROWS_INCREMENT);
  }

  async function handleMap(collaboratorId: string) {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione scaduta. Effettua di nuovo l'accesso.");
      return;
    }
    const selectedValue = selectedMappings[collaboratorId]?.trim() ?? "";
    const nextUserId = selectedValue === "" ? null : Number(selectedValue);
    if (selectedValue !== "" && !Number.isFinite(nextUserId)) {
      setError("Seleziona un utente GAIA valido.");
      return;
    }
    const collaborator = collaborators.find((item) => item.id === collaboratorId);
    const currentValue = collaborator?.application_user_id == null ? "" : String(collaborator.application_user_id);
    if (selectedValue === currentValue) {
      setError(null);
      return;
    }
    try {
      const mapped = await mapPresenzeCollaboratorApplicationUser(token, collaboratorId, nextUserId);
      setCollaborators((current) => current.map((item) => (item.id === collaboratorId ? mapped : item)));
      setError(null);
    } catch (mapError) {
      setError(mapError instanceof Error ? mapError.message : "Errore mapping collaboratore");
    }
  }

  return {
    handleMappingChange,
    handleShowMoreMappingRows,
    handleMap,
  };
}

export function createSuggestedMappingActions(
  {
    setCollaborators,
    setError,
  }: PresenzeCollaboratoriState,
  {
    filteredRows,
  }: CollaboratorFilteredRows,
) {
  async function handleApplySuggestedMappings() {
    const token = getStoredAccessToken();
    if (!token) return;
    try {
      const pending = filteredRows.filter(
        (row) => !row.mapped && row.suggestedUserId != null && row.suggestionConfidence === "high",
      );
      for (const row of pending) {
        const mapped = await mapPresenzeCollaboratorApplicationUser(token, row.id, row.suggestedUserId);
        setCollaborators((current) => current.map((item) => (item.id === row.id ? mapped : item)));
      }
    } catch (mapError) {
      setError(mapError instanceof Error ? mapError.message : "Errore applicazione mapping suggeriti");
    }
  }

  return {
    handleApplySuggestedMappings,
  };
}

export function createContractWizardActions(
  {
    setCollaborators,
    setContractWizardOpen,
    setContractWizardSaving,
    contractSelections,
    setError,
  }: PresenzeCollaboratoriState,
  {
    collaboratorsNeedingContractReview,
  }: CollaboratorPanelsView,
) {
  async function handleSaveContractWizard() {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione scaduta. Effettua di nuovo l'accesso.");
      return;
    }
    setContractWizardSaving(true);
    try {
      for (const collaborator of collaboratorsNeedingContractReview) {
        const selection = contractSelections[collaborator.id]!;
        const payload = payloadFromContractWizardSelection(selection, collaborator);
        const sameContract = (collaborator.contract_kind ?? null) === payload.contract_kind;
        const sameGroup = (collaborator.operai_group ?? null) === payload.operai_group;
        const sameMinutes = (collaborator.standard_daily_minutes ?? null) === (payload.standard_daily_minutes ?? null);
        if (sameContract && sameGroup && sameMinutes) {
          continue;
        }
        const updated = await updatePresenzeCollaboratorContractProfile(token, collaborator.id, payload);
        setCollaborators((current) => current.map((item) => (item.id === collaborator.id ? updated : item)));
      }
      setError(null);
      setContractWizardOpen(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Errore salvataggio profili contrattuali");
    } finally {
      setContractWizardSaving(false);
    }
  }

  return {
    handleSaveContractWizard,
  };
}
