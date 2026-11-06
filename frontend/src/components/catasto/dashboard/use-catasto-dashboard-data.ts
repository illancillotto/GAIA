"use client";

import { useEffect, useMemo, useState } from "react";

import { catastoGetDashboardSummary } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatDashboardDistrettoSummary, CatDashboardSummary } from "@/types/catasto";

function currentYear(): number {
  return new Date().getFullYear();
}

export function useCatastoDashboardData() {
  const [anno, setAnno] = useState<number | null>(null);
  const [summary, setSummary] = useState<CatDashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedDistretto, setSelectedDistretto] = useState<CatDashboardDistrettoSummary | null>(null);
  const [alignmentPopupDismissed, setAlignmentPopupDismissed] = useState(false);

  useEffect(() => {
    async function load(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;

      setIsLoading(true);
      try {
        const payload = await catastoGetDashboardSummary(token, { anno: anno ?? undefined });
        setSummary(payload);
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Errore caricamento dashboard Catasto");
      } finally {
        setIsLoading(false);
      }
    }

    void load();
  }, [anno]);

  return {
    anno,
    setAnno,
    summary,
    isLoading,
    loadError,
    selectedDistretto,
    setSelectedDistretto,
    alignmentPopupDismissed,
    setAlignmentPopupDismissed,
  };
}

export function useCatastoDashboardLists(summary: CatDashboardSummary | null) {
  const yearOptions = useMemo(() => {
    const values = [summary?.imports.latest_imported_anno, summary?.anno, currentYear(), currentYear() - 1, currentYear() - 2]
      .filter((value): value is number => typeof value === "number")
      .sort((a, b) => b - a);
    return Array.from(new Set(values));
  }, [summary]);

  const sortedDistretti = useMemo(() => {
    return [...(summary?.distretti ?? [])].sort((a, b) => {
      const scoreA = a.anomalie_error * 1000 + a.totale_anomalie_aperte * 10 + a.totale_particelle;
      const scoreB = b.anomalie_error * 1000 + b.totale_anomalie_aperte * 10 + b.totale_particelle;
      return scoreB - scoreA;
    });
  }, [summary]);

  return {
    yearOptions,
    sortedDistretti,
  };
}
