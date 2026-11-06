import { useCallback, useEffect, useMemo, useState } from "react";

import { errorMessageOr } from "@/lib/presentation";
import { getFuelCards, getOperators } from "@/features/operazioni/api/client";

export type FuelCardItem = {
  id: string;
  codice: string | null;
  driver: string | null;
  sigla: string | null;
  is_blocked: boolean;
  pan: string;
  card_number_emissione: string | null;
  expires_at: string | null;
  prodotti: string | null;
  cod: string | null;
  current_wc_operator_id: string | null;
};

export type OperatorItem = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  username: string | null;
  role: string | null;
  enabled: boolean;
};

function normalizeSearch(value: string): string {
  return value.trim();
}

function operatorLabel(operator: OperatorItem): string {
  const name = `${operator.last_name ?? ""} ${operator.first_name ?? ""}`.trim();
  return name || operator.email || operator.username || "Operatore";
}

export function useCarteCarburanteData() {
  const [cards, setCards] = useState<FuelCardItem[]>([]);
  const [total, setTotal] = useState(0);
  const [operators, setOperators] = useState<OperatorItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [blockedFilter, setBlockedFilter] = useState("");
  const [assignedFilter, setAssignedFilter] = useState("");
  const [operatorFilter, setOperatorFilter] = useState("");
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isUnmatchedWizardOpen, setIsUnmatchedWizardOpen] = useState(false);

  const operatorById = useMemo(() => {
    const map = new Map<string, OperatorItem>();
    operators.forEach((op) => map.set(op.id, op));
    return map;
  }, [operators]);

  const loadData = useCallback(async () => {
    try {
      const params: Record<string, string> = { page_size: "50" };
      const normalized = normalizeSearch(search);
      if (normalized) params.search = normalized;
      if (blockedFilter) params.blocked = blockedFilter;
      if (assignedFilter) params.assigned = assignedFilter;

      const [cardsPayload, operatorsPayload] = await Promise.all([
        getFuelCards(params),
        getOperators({ page_size: "100" }),
      ]);

      const fetchedCards = (cardsPayload.items ?? []) as FuelCardItem[];
      setCards(
        operatorFilter
          ? fetchedCards.filter((card) => card.current_wc_operator_id === operatorFilter)
          : fetchedCards,
      );
      setTotal((cardsPayload.total ?? fetchedCards.length) as number);
      setOperators((operatorsPayload.items ?? []) as OperatorItem[]);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento carte carburante"));
    } finally {
      setIsLoading(false);
    }
  }, [assignedFilter, blockedFilter, operatorFilter, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return {
    cards,
    total,
    operators,
    isLoading,
    setIsLoading,
    loadError,
    search,
    setSearch,
    blockedFilter,
    setBlockedFilter,
    assignedFilter,
    setAssignedFilter,
    operatorFilter,
    setOperatorFilter,
    isImportModalOpen,
    setIsImportModalOpen,
    isUnmatchedWizardOpen,
    setIsUnmatchedWizardOpen,
    operatorById,
    loadData,
  };
}

export type CarteCarburanteData = ReturnType<typeof useCarteCarburanteData>;

export function useFuelCardsSummary(cards: FuelCardItem[], operators: OperatorItem[]) {
  const metrics = useMemo(() => {
    const blocked = cards.filter((c) => c.is_blocked).length;
    const assigned = cards.filter((c) => Boolean(c.current_wc_operator_id)).length;
    const unassigned = cards.length - assigned;
    return { blocked, assigned, unassigned };
  }, [cards]);

  const operatorOptions = useMemo(() => {
    const sorted = [...operators].sort((a, b) => operatorLabel(a).localeCompare(operatorLabel(b), "it"));
    return [
      { value: "", label: "Tutti gli operatori" },
      ...sorted.map((op) => ({ value: op.id, label: operatorLabel(op) })),
    ];
  }, [operators]);

  return {
    metrics,
    operatorOptions,
  };
}

export type FuelCardsSummary = ReturnType<typeof useFuelCardsSummary>;

export function createCarteCarburanteActions(data: CarteCarburanteData) {
  const operatorNameFor = (card: FuelCardItem): string | null => {
    const op = card.current_wc_operator_id ? data.operatorById.get(card.current_wc_operator_id) : undefined;
    return op ? operatorLabel(op) : null;
  };

  const reloadIfChanged = (changed: boolean) => {
    if (changed) {
      data.setIsLoading(true);
      void data.loadData();
    }
  };

  return {
    operatorNameFor,
    reloadIfChanged,
  };
}
