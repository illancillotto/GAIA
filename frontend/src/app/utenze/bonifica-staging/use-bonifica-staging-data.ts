import { useCallback, useEffect, useMemo, useState } from "react";

import { bulkApproveUtenzeBonificaStaging, getUtenzeBonificaStaging } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { BonificaUserStaging } from "@/types/api";

const PAGE_SIZE = 25;

export function useBonificaStagingData(token: string) {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<BonificaUserStaging[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [approving, setApproving] = useState(false);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / PAGE_SIZE)), [total]);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const response = await getUtenzeBonificaStaging(token, { page, page_size: PAGE_SIZE });
      setItems(response.items);
      setTotal(response.total);
      setError(null);
      setSelectedIds([]);
    } catch (err) {
      setError(errorMessageOr(err, "Errore caricamento staging consorziati"));
    } finally {
      setLoading(false);
    }
  }, [page, token]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    page,
    setPage,
    items,
    total,
    loading,
    error,
    setError,
    selectedIds,
    setSelectedIds,
    approving,
    setApproving,
    totalPages,
    load,
  };
}

export type BonificaStagingData = ReturnType<typeof useBonificaStagingData>;

export function createBonificaStagingActions(state: BonificaStagingData, token: string) {
  function toggleRow(id: string): void {
    state.setSelectedIds((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  }

  function toggleAll(): void {
    state.setSelectedIds((current) => (current.length === state.items.length ? [] : state.items.map((item) => item.id)));
  }

  // Reachable only from the import button, which is disabled while selectedIds is empty.
  async function handleBulkApprove(): Promise<void> {
    state.setApproving(true);
    try {
      await bulkApproveUtenzeBonificaStaging(token, state.selectedIds);
      await state.load();
    } catch (err) {
      state.setError(errorMessageOr(err, "Errore approvazione multipla"));
    } finally {
      state.setApproving(false);
    }
  }

  return {
    toggleRow,
    toggleAll,
    handleBulkApprove,
  };
}
