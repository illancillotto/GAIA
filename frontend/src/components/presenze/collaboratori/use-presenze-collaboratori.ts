import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";

import {
  getCurrentUser,
  listAllApplicationUsers,
  listAllPresenzeCollaborators,
  listPresenzeDailyRecords,
} from "@/lib/api";
import {
  PRESENZE_COLLABORATOR_DETAIL_UPDATED_MESSAGE,
  buildPresenzeCollaboratorMappingSuggestionPlan,
  usersForPresenzeCollaboratorMappingSorted,
} from "@/lib/presenze-collaborator-mapping";
import { getStoredAccessToken } from "@/lib/auth";
import { effectiveExtraMinutes } from "@/lib/presenze-extra-minutes";
import type { ApplicationUser, CurrentUser, PresenzeCollaborator, PresenzeDailyRecord } from "@/types/api";

import {
  INITIAL_MAPPING_ROWS,
  buildSuggestedLabel,
  contractWizardSelectionForCollaborator,
  currentMonthBounds,
  formatContractSummary,
  formatHours,
  formatOperaiGroup,
  isContractProfileIncomplete,
  type CollaboratorRow,
  type ContractWizardSelection,
} from "./collaboratori-format";

export type PresenzeCollaboratoriState = ReturnType<typeof usePresenzeCollaboratoriState>;
export type PresenzeCollaboratoriLoad = ReturnType<typeof usePresenzeCollaboratoriLoad>;
export type CollaboratorMappingSuggestions = ReturnType<typeof useCollaboratorMappingSuggestions>;
export type CollaboratorRows = ReturnType<typeof useCollaboratorRows>;
export type CollaboratorFilteredRows = ReturnType<typeof useCollaboratorFilteredRows>;
export type CollaboratorPanelsView = ReturnType<typeof useCollaboratorPanelsView>;

export function usePresenzeCollaboratoriState() {
  const [collaborators, setCollaborators] = useState<PresenzeCollaborator[]>([]);
  const [records, setRecords] = useState<PresenzeDailyRecord[]>([]);
  const [users, setUsers] = useState<ApplicationUser[]>([]);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [search, setSearch] = useState("");
  const [mappedOnly, setMappedOnly] = useState<"all" | "mapped" | "unmapped">("all");
  const [operaiGroupFilter, setOperaiGroupFilter] = useState<"all" | "agrario" | "catasto_magazzino" | "unset">("all");
  const [selectedMappings, setSelectedMappings] = useState<Record<string, string>>({});
  const [selectedCollaborator, setSelectedCollaborator] = useState<CollaboratorRow | null>(null);
  const [detailModalDirty, setDetailModalDirty] = useState(false);
  const [refreshingList, setRefreshingList] = useState(false);
  const [contractWizardOpen, setContractWizardOpen] = useState(false);
  const [contractWizardSaving, setContractWizardSaving] = useState(false);
  const [contractSelections, setContractSelections] = useState<Record<string, ContractWizardSelection>>({});
  const [error, setError] = useState<string | null>(null);
  const [visibleMappingRowsCount, setVisibleMappingRowsCount] = useState(INITIAL_MAPPING_ROWS);
  const deferredSearch = useDeferredValue(search);

  return {
    collaborators,
    setCollaborators,
    records,
    setRecords,
    users,
    setUsers,
    currentUser,
    setCurrentUser,
    search,
    setSearch,
    mappedOnly,
    setMappedOnly,
    operaiGroupFilter,
    setOperaiGroupFilter,
    selectedMappings,
    setSelectedMappings,
    selectedCollaborator,
    setSelectedCollaborator,
    detailModalDirty,
    setDetailModalDirty,
    refreshingList,
    setRefreshingList,
    contractWizardOpen,
    setContractWizardOpen,
    contractWizardSaving,
    setContractWizardSaving,
    contractSelections,
    setContractSelections,
    error,
    setError,
    visibleMappingRowsCount,
    setVisibleMappingRowsCount,
    deferredSearch,
  };
}

// I setter arrivano da usePresenzeCollaboratoriState: sono restituiti da useState e stabili, per questo compaiono
// nelle deps di applyCollaboratorsPageData, reloadCollaboratorsPageData e dell effect dopo le deps dell originale.
export function usePresenzeCollaboratoriLoad({
  setCollaborators,
  setRecords,
  setUsers,
  setCurrentUser,
  setSelectedMappings,
  setContractSelections,
  setError,
}: PresenzeCollaboratoriState) {
  const applyCollaboratorsPageData = useCallback(
    (collaboratorItems: PresenzeCollaborator[], recordItems: PresenzeDailyRecord[], userItems: ApplicationUser[]) => {
      setCollaborators(collaboratorItems);
      setRecords(recordItems);
      setUsers(userItems);
      setSelectedMappings((current) => {
        const next = { ...current };
        for (const collaborator of collaboratorItems) {
          if (collaborator.application_user_id != null) {
            next[collaborator.id] = String(collaborator.application_user_id);
          }
        }
        return next;
      });
      setContractSelections((current) => {
        const next = { ...current };
        for (const collaborator of collaboratorItems) {
          next[collaborator.id] = contractWizardSelectionForCollaborator(collaborator);
        }
        return next;
      });
    },
    [setCollaborators, setRecords, setUsers, setSelectedMappings, setContractSelections],
  );

  const reloadCollaboratorsPageData = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) return;

    const { start, end } = currentMonthBounds();
    const sessionUser = await getCurrentUser(token);
    setCurrentUser(sessionUser);
    const [collaboratorItems, recordResponse, userItems] = await Promise.all([
      listAllPresenzeCollaborators(token),
      listPresenzeDailyRecords(token, { dateFrom: start, dateTo: end, page: 1, pageSize: 200 }),
      sessionUser.role === "admin" || sessionUser.role === "super_admin"
        ? listAllApplicationUsers(token)
        : Promise.resolve([] as ApplicationUser[]),
    ]);
    applyCollaboratorsPageData(collaboratorItems, recordResponse.items, userItems);
  }, [applyCollaboratorsPageData, setCurrentUser]);

  useEffect(() => {
    void reloadCollaboratorsPageData()
      .catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Errore caricamento collaboratori"));
  }, [reloadCollaboratorsPageData, setError]);

  return {
    reloadCollaboratorsPageData,
  };
}

// Setter stabili da usePresenzeCollaboratoriState accodati alle deps originali dei due effect.
export function usePresenzeCollaboratoriListSync(
  {
    deferredSearch,
    mappedOnly,
    operaiGroupFilter,
    selectedCollaborator,
    setDetailModalDirty,
    setRefreshingList,
    setError,
    setVisibleMappingRowsCount,
  }: PresenzeCollaboratoriState,
  {
    reloadCollaboratorsPageData,
  }: PresenzeCollaboratoriLoad,
) {
  useEffect(() => {
    if (!selectedCollaborator) return;

    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== PRESENZE_COLLABORATOR_DETAIL_UPDATED_MESSAGE) return;
      setDetailModalDirty(true);
      setRefreshingList(true);
      void reloadCollaboratorsPageData()
        .then(() => {
          setDetailModalDirty(false);
          setError(null);
        })
        .catch((loadError) => {
          setError(loadError instanceof Error ? loadError.message : "Errore aggiornamento elenco collaboratori");
        })
        .finally(() => {
          setRefreshingList(false);
        });
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [reloadCollaboratorsPageData, selectedCollaborator, setDetailModalDirty, setRefreshingList, setError]);

  useEffect(() => {
    setVisibleMappingRowsCount(INITIAL_MAPPING_ROWS);
  }, [deferredSearch, mappedOnly, operaiGroupFilter, setVisibleMappingRowsCount]);
}

// setSelectedMappings (stabile) accodato alle deps originali dell effect di preselezione.
export function useCollaboratorMappingSuggestions({
  collaborators,
  users,
  setSelectedMappings,
}: PresenzeCollaboratoriState) {
  const collaboratorMap = useMemo(() => new Map(collaborators.map((item) => [item.id, item])), [collaborators]);
  const userMap = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const suggestionsByCollaborator = useMemo(() => {
    return buildPresenzeCollaboratorMappingSuggestionPlan(collaborators, users);
  }, [collaborators, users]);

  useEffect(() => {
    if (users.length === 0 || collaborators.length === 0) return;
    setSelectedMappings((current) => {
      const next = { ...current };
      let changed = false;
      for (const collaborator of collaborators) {
        if (collaborator.application_user_id != null || next[collaborator.id]) {
          continue;
        }
        const suggestion = suggestionsByCollaborator.get(collaborator.id);
        if (suggestion?.userId != null && suggestion.confidence !== "conflict") {
          next[collaborator.id] = String(suggestion.userId);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [collaborators, users, suggestionsByCollaborator, setSelectedMappings]);

  return {
    collaboratorMap,
    userMap,
    suggestionsByCollaborator,
  };
}

export function useCollaboratorRows(
  {
    collaborators,
    records,
  }: PresenzeCollaboratoriState,
  {
    userMap,
    suggestionsByCollaborator,
  }: CollaboratorMappingSuggestions,
) {
  const recordsByCollaborator = useMemo(() => {
    const grouped = new Map<string, PresenzeDailyRecord[]>();
    for (const record of records) {
      const current = grouped.get(record.collaborator_id) ?? [];
      current.push(record);
      grouped.set(record.collaborator_id, current);
    }
    return grouped;
  }, [records]);

  const rows = useMemo<CollaboratorRow[]>(
    () =>
      collaborators.map((item) => {
        const collaboratorRecords = recordsByCollaborator.get(item.id) ?? [];
        const ordinaryMinutes = collaboratorRecords.reduce((sum, record) => sum + (record.ordinary_minutes ?? 0), 0);
        const extraMinutes = collaboratorRecords.reduce((sum, record) => sum + effectiveExtraMinutes(record), 0);
        const suggestion = suggestionsByCollaborator.get(item.id)!;
        return {
          id: item.id,
          employeeCode: item.employee_code,
          internalCode: item.kint ?? item.kkint ?? "—",
          name: item.name,
          birthDate: item.birth_date ?? "—",
          contractKind: item.contract_kind,
          contractSummary: formatContractSummary(item.contract_kind, item.operai_group),
          operaiGroupCode: item.operai_group,
          operaiGroup: formatOperaiGroup(item.operai_group),
          lastSeen: item.last_seen_at ?? "—",
          active: item.is_active,
          dailyRows: collaboratorRecords.length,
          ordinaryHours: formatHours(ordinaryMinutes),
          extraHours: formatHours(extraMinutes),
          mapped: item.application_user_id != null,
          mappedUser: item.application_user_id != null ? userMap.get(item.application_user_id)?.username ?? `#${item.application_user_id}` : "—",
          suggestedUserId: suggestion.userId,
          suggestedUserLabel: buildSuggestedLabel(userMap.get(suggestion.userId ?? -1)),
          suggestionConfidence: suggestion.confidence,
        };
      }),
    [collaborators, userMap, recordsByCollaborator, suggestionsByCollaborator],
  );

  return {
    rows,
  };
}

export function useCollaboratorFilteredRows(
  {
    deferredSearch,
    mappedOnly,
    operaiGroupFilter,
    visibleMappingRowsCount,
  }: PresenzeCollaboratoriState,
  {
    rows,
  }: CollaboratorRows,
) {
  const filteredRows = useMemo(() => {
    const normalizedSearch = deferredSearch.trim().toLowerCase();
    return rows.filter((row) => {
      let mappingFilter = mappedOnly === "all";
      if (mappedOnly === "mapped") mappingFilter = row.mapped;
      if (mappedOnly === "unmapped") mappingFilter = !row.mapped;
      const operaiGroupMatches =
        operaiGroupFilter === "all" ||
        (operaiGroupFilter === "unset" && row.operaiGroupCode == null) ||
        row.operaiGroupCode === operaiGroupFilter;
      const searchFilter =
        !normalizedSearch ||
        [row.employeeCode, row.internalCode, row.name, row.birthDate, row.contractSummary, row.operaiGroup, row.mappedUser, row.lastSeen].some((value) =>
          value.toLowerCase().includes(normalizedSearch),
        );
      return mappingFilter && operaiGroupMatches && searchFilter;
    });
  }, [rows, deferredSearch, mappedOnly, operaiGroupFilter]);

  const mappingRows = useMemo(
    () => filteredRows.slice(0, visibleMappingRowsCount),
    [filteredRows, visibleMappingRowsCount],
  );

  return {
    filteredRows,
    mappingRows,
  };
}

export function useCollaboratorPanelsView(
  {
    collaborators,
    users,
  }: PresenzeCollaboratoriState,
  {
    collaboratorMap,
  }: CollaboratorMappingSuggestions,
  {
    filteredRows,
    mappingRows,
  }: CollaboratorFilteredRows,
) {
  const mappingSuggestionCounts = useMemo(
    () => ({
      high: filteredRows.filter((row) => !row.mapped && row.suggestionConfidence === "high").length,
      review: filteredRows.filter((row) => !row.mapped && (row.suggestionConfidence === "medium" || row.suggestionConfidence === "low")).length,
      conflict: filteredRows.filter((row) => !row.mapped && row.suggestionConfidence === "conflict").length,
      none: filteredRows.filter((row) => !row.mapped && row.suggestionConfidence === "none").length,
    }),
    [filteredRows],
  );
  const sortedMappingUsersByCollaborator = useMemo(() => {
    const sortedUsers = new Map<string, ApplicationUser[]>();
    for (const row of mappingRows) {
      const collaborator = collaboratorMap.get(row.id)!;
      sortedUsers.set(
        row.id,
        usersForPresenzeCollaboratorMappingSorted(collaborator, users, collaborators, row.id),
      );
    }
    return sortedUsers;
  }, [collaboratorMap, collaborators, mappingRows, users]);

  const collaboratorsNeedingContractReview = useMemo(
    () => collaborators.filter((item) => isContractProfileIncomplete(item)),
    [collaborators],
  );

  return {
    mappingSuggestionCounts,
    sortedMappingUsersByCollaborator,
    collaboratorsNeedingContractReview,
  };
}
