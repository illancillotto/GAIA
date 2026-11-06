"use client";

import { useEffect, useState } from "react";

import {
  catastoGetDistretto,
  catastoGetDistrettoKpi,
  catastoGetImportHistory,
  catastoListAnomalie,
  catastoListParticelle,
} from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatAnomalia, CatDistretto, CatDistrettoKpi, CatImportBatch, CatParticella } from "@/types/catasto";

export function currentYear(): number {
  return new Date().getFullYear();
}

export function getLatestImportedAnno(history: CatImportBatch[]): number | null {
  const candidates = history
    .filter((b) => b.status === "completed" && typeof b.anno_campagna === "number")
    .map((b) => b.anno_campagna as number);
  if (candidates.length === 0) return null;
  return Math.max(...candidates);
}

export type TabKey = "particelle" | "anomalie";

export function useDistrettoDetailState(distrettoId: string) {
  const [anno, setAnno] = useState<number>(currentYear());
  const [tab, setTab] = useState<TabKey>("particelle");
  const [distretto, setDistretto] = useState<CatDistretto | null>(null);
  const [kpi, setKpi] = useState<CatDistrettoKpi | null>(null);
  const [particelle, setParticelle] = useState<CatParticella[]>([]);
  const [anomalie, setAnomalie] = useState<CatAnomalia[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [annoNotice, setAnnoNotice] = useState<string | null>(null);

  useEffect(() => {
    async function load(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;

      setIsLoading(true);
      try {
        const importHistory = await catastoGetImportHistory(token);
        const latestImportedAnno = getLatestImportedAnno(importHistory);
        const nowYear = currentYear();
        const notice = latestImportedAnno != null && latestImportedAnno < nowYear
          ? `L'anno corrente (${nowYear}) non risulta ancora caricato. Mostro i dati dell'anno ${latestImportedAnno}.`
          : null;
        if (latestImportedAnno != null && latestImportedAnno !== anno) {
          setAnno(latestImportedAnno);
          setAnnoNotice(notice);
          return;
        }
        setAnnoNotice(notice);

        const [d, k] = await Promise.all([
          catastoGetDistretto(token, distrettoId),
          catastoGetDistrettoKpi(token, distrettoId, anno),
        ]);
        setDistretto(d);
        setKpi(k);
        setLoadError(null);

        if (tab === "particelle") {
          const parts = await catastoListParticelle(token, { distretto: d.num_distretto, limit: 200 });
          setParticelle(parts);
        } else {
          const anoms = await catastoListAnomalie(token, {
            distretto: d.num_distretto,
            anno,
            status: "aperta",
            page: 1,
            pageSize: 200,
          });
          setAnomalie(anoms.items);
        }
      } catch (error) {
        setLoadError(errorMessageOr(error, "Errore caricamento distretto"));
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, [anno, distrettoId, tab]);
  return {
    anno,
    setAnno,
    tab,
    setTab,
    distretto,
    kpi,
    particelle,
    anomalie,
    isLoading,
    loadError,
    exportError,
    setExportError,
    annoNotice,
  };
}

export type DistrettoDetailState = ReturnType<typeof useDistrettoDetailState>;
