import { useEffect, useMemo, useState } from "react";

import { catastoGetIndiciRuoloEsclusi, catastoListDistretti } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatDistretto, CatIndiceRuoloExcludedParticella } from "@/types/catasto";

export type AnomalieRuoloData = ReturnType<typeof useAnomalieRuoloData>;

export function useAnomalieRuoloData(anno: number | undefined) {
  const [rows, setRows] = useState<CatIndiceRuoloExcludedParticella[]>([]);
  const [distretti, setDistretti] = useState<CatDistretto[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [reasonFilter, setReasonFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [distrettoId, setDistrettoId] = useState("");
  const [note, setNote] = useState("Correzione distretto da gestione anomalie ruolo escluse");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadData(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione non disponibile: effettua nuovamente l'accesso.");
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [excludedPayload, distrettiPayload] = await Promise.all([
        catastoGetIndiciRuoloEsclusi(token, anno),
        catastoListDistretti(token),
      ]);
      setRows(excludedPayload.items);
      setDistretti(distrettiPayload.filter((item) => item.attivo));
      setSelectedKey((current) => current ?? excludedPayload.items[0]?.key ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Errore caricamento anomalie ruolo.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [anno]);

  return {
    rows,
    distretti,
    selectedKey,
    setSelectedKey,
    reasonFilter,
    setReasonFilter,
    query,
    setQuery,
    distrettoId,
    setDistrettoId,
    note,
    setNote,
    isLoading,
    isSaving,
    setIsSaving,
    message,
    setMessage,
    error,
    setError,
    loadData,
  };
}

export function useFilteredRows(query: string, reasonFilter: string, rows: CatIndiceRuoloExcludedParticella[]) {
  const filteredRows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (reasonFilter !== "all" && row.reason_key !== reasonFilter) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return [
        row.comune_nome,
        row.foglio,
        row.particella,
        row.subalterno,
        row.reason_label,
        ...row.avvisi,
        ...row.nominativi,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [query, reasonFilter, rows]);

  return filteredRows;
}
