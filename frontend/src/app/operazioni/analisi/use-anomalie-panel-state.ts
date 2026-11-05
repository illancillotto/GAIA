import { useCallback, useEffect, useState } from "react";

import { getAnalyticsAnomalies } from "@/features/operazioni/api/client";

export interface AnomalyItem { id: string; type: string; severity: string; description: string; entity_id: string | null; entity_label: string | null; detected_at: string; details: Record<string, unknown> }
export interface AnomaliesData { items: AnomalyItem[]; total: number; by_type: Record<string, number>; by_severity: Record<string, number> }

// State, loading and type filter of the anomalies panel; the hooks keep the original order and dependencies.
export function useAnomaliePanelState(params: { from_date?: string; to_date?: string }) {
  const [data, setData] = useState<AnomaliesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState("");
  const [operatorModal, setOperatorModal] = useState<{ id: string; name: string | null } | null>(null);
  const { from_date, to_date } = params;

  const load = useCallback((filter: string) => {
    setLoading(true);
    getAnalyticsAnomalies({ from_date, to_date, ...(filter ? { type: filter } : {}) })
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [from_date, to_date]);

  useEffect(() => { load(typeFilter); }, [load, typeFilter]);

  return {
    data,
    loading,
    error,
    typeFilter,
    setTypeFilter,
    operatorModal,
    setOperatorModal,
  };
}
