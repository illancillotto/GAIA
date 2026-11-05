import { useCallback, useEffect, useMemo, useState } from "react";

import { getUnmatchedFuelCards } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

export type FuelCardItem = {
  id: string;
  pan: string;
  codice: string | null;
  sigla: string | null;
  cod: string | null;
  driver: string | null;
  is_blocked: boolean;
  expires_at: string | null;
};

export type OperatorItem = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  username: string | null;
};

function operatorLabel(operator: OperatorItem): string {
  const name = `${operator.last_name ?? ""} ${operator.first_name ?? ""}`.trim();
  return name || operator.email || operator.username || "Operatore";
}

function normalizeKey(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[(),.]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[^A-Z0-9 ]+/g, "")
    .replace(/\s+/g, "");
}

function suggestOperatorId(driver: string | null, operators: OperatorItem[]): string | null {
  if (!driver) return null;
  const driverBase = driver.split("(")[0].trim();
  const driverKey = normalizeKey(driverBase.replace(",", " "));
  if (!driverKey) return null;

  let best: { id: string; score: number } | null = null;
  for (const op of operators) {
    const label = operatorLabel(op);
    const key = normalizeKey(label);
    if (!key) continue;
    let score = 0;
    if (driverKey === key) score = 10_000;
    else if (driverKey.includes(key) || key.includes(driverKey)) score = 2_000 + Math.min(driverKey.length, key.length);
    else {
      // token overlap heuristic
      const tokens = label.toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
      const driverTokens = driverBase.toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
      const overlap = tokens.filter((t) => driverTokens.includes(t)).length;
      score = overlap * 100 + Math.min(driverKey.length, key.length);
    }
    if (!best || score > best.score) best = { id: op.id, score };
  }
  if (!best || best.score < 220) return null;
  return best.id;
}

function useOperatorChoices(operatorSearch: string, operators: OperatorItem[], selected: FuelCardItem | null) {
  const operatorOptions = useMemo(() => {
    const normalized = operatorSearch.trim().toLowerCase();
    return [...operators]
      .map((op) => ({ value: op.id, label: operatorLabel(op) }))
      .filter((opt) => opt.label.toLowerCase().includes(normalized))
      .sort((a, b) => a.label.localeCompare(b.label, "it"));
  }, [operatorSearch, operators]);

  const suggestedOperator = useMemo(() => {
    if (!selected) return null;
    const id = suggestOperatorId(selected.driver, operators);
    if (!id) return null;
    // Invariante: suggestOperatorId restituisce solo l'id di un elemento di questo stesso array `operators`.
    return { id, label: operatorLabel(operators.find((op) => op.id === id)!) };
  }, [operators, selected]);

  return {
    operatorOptions,
    suggestedOperator,
  };
}

export function useFuelCardsUnmatchedState(open: boolean, operators: OperatorItem[]) {
  const [items, setItems] = useState<FuelCardItem[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FuelCardItem | null>(null);
  const [selectedOperatorId, setSelectedOperatorId] = useState("");
  const [operatorSearch, setOperatorSearch] = useState("");
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [didUpdate, setDidUpdate] = useState(false);

  const choices = useOperatorChoices(operatorSearch, operators, selected);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const payload = await getUnmatchedFuelCards({ page_size: "50" });
      setItems((payload.items ?? []) as FuelCardItem[]);
      setTotal((payload.total ?? payload.items?.length ?? 0) as number);
    } catch (err) {
      setError(errorMessageOr(err, "Errore caricamento carte non matchate"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadData();
  }, [loadData, open]);

  useEffect(() => {
    if (!open) {
      setItems([]);
      setTotal(0);
      setError(null);
      setSelected(null);
      setSelectedOperatorId("");
      setOperatorSearch("");
      setNote("");
      setIsSaving(false);
      setDidUpdate(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!selected) return;
    setSelectedOperatorId(suggestOperatorId(selected.driver, operators) ?? "");
    setOperatorSearch("");
    setNote("");
  }, [open, operators, selected]);

  return {
    items,
    total,
    isLoading,
    error,
    setError,
    selected,
    setSelected,
    selectedOperatorId,
    setSelectedOperatorId,
    operatorSearch,
    setOperatorSearch,
    note,
    setNote,
    isSaving,
    setIsSaving,
    didUpdate,
    setDidUpdate,
    operatorOptions: choices.operatorOptions,
    suggestedOperator: choices.suggestedOperator,
    loadData,
  };
}

export type FuelCardsUnmatchedState = ReturnType<typeof useFuelCardsUnmatchedState>;
