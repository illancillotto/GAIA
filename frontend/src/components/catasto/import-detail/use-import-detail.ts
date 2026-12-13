"use client";

import { useEffect, useMemo, useState } from "react";

import {
  catastoGetDistrettiExcelAnalysis,
  catastoGetImportReport,
  catastoGetImportStatus,
} from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatAnomaliaListResponse, CatDistrettiExcelAnalysisItem, CatImportBatch } from "@/types/catasto";

export type DistrettoCounter = {
  tipo: string;
  label: string;
  description: string;
  count: number;
  analysisTipo?: string;
};

function safeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function safeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
}

function getDistrettiCounterDefinitions(payload: Record<string, unknown>): DistrettoCounter[] {
  return [
    {
      tipo: "DIST-PARTICELLA-NOT-FOUND",
      label: "Particella non trovata",
      description: "Comune, sezione, foglio e particella sono validi nel file ma non esiste una particella corrente corrispondente in archivio.",
      count: safeNumber(payload["righe_senza_match_particella"]),
      analysisTipo: "NOT_FOUND",
    },
    {
      tipo: "DIST-COMUNE-NOT-FOUND",
      label: "Comune non risolto",
      description: "Il valore del comune nel file non e stato ricondotto a un comune canonico del database.",
      count: safeNumber(payload["righe_scartate_comune_non_risolto"]),
      analysisTipo: "COMUNE_NOT_FOUND",
    },
    {
      tipo: "DIST-ROW-MISSING",
      label: "Campi obbligatori mancanti",
      description: "La riga Excel non contiene uno o piu campi necessari per il match della particella.",
      count: safeNumber(payload["righe_scartate_campi_mancanti"]),
      analysisTipo: "INVALID_ROW",
    },
    {
      tipo: "DIST-DUPLICATE-CONFLICT",
      label: "Duplicati in conflitto",
      description: "Nel file ci sono piu righe per la stessa particella logica ma con distretti diversi.",
      count: safeNumber(payload["righe_duplicate_conflitto"]),
      analysisTipo: "DUPLICATE_CONFLICT",
    },
  ].filter((item) => item.count > 0);
}

export function useImportDetailState() {
  const [batch, setBatch] = useState<CatImportBatch | null>(null);
  const [reportTipo, setReportTipo] = useState<string>("");
  const [reportPage, setReportPage] = useState(1);
  const [report, setReport] = useState<CatAnomaliaListResponse | null>(null);
  const [distrettiAnalysisItems, setDistrettiAnalysisItems] = useState<CatDistrettiExcelAnalysisItem[]>([]);
  const [distrettiAnalysisTotal, setDistrettiAnalysisTotal] = useState(0);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<"export" | "gis" | null>(null);
  return {
    batch,
    setBatch,
    reportTipo,
    setReportTipo,
    reportPage,
    setReportPage,
    report,
    setReport,
    distrettiAnalysisItems,
    setDistrettiAnalysisItems,
    distrettiAnalysisTotal,
    setDistrettiAnalysisTotal,
    analysisLoading,
    setAnalysisLoading,
    error,
    setError,
    actionBusy,
    setActionBusy,
  };
}

export type ImportDetailState = ReturnType<typeof useImportDetailState>;

export function useImportDetailCounters(batch: CatImportBatch | null, reportJson: CatImportBatch["report_json"], reportTipo: string) {
  const anomalieCounters = useMemo<DistrettoCounter[]>(() => {
    if (!reportJson || typeof reportJson !== "object") return [];
    if (batch?.tipo === "distretti_excel") {
      const payload = reportJson as Record<string, unknown>;
      return getDistrettiCounterDefinitions(payload);
    }
    const anomalies = (reportJson as Record<string, unknown>)["anomalie"];
    if (!anomalies || typeof anomalies !== "object") return [];
    return Object.entries(anomalies as Record<string, unknown>)
      .map(([tipo, payload]) => {
        const count =
          payload && typeof payload === "object" && "count" in payload ? safeNumber((payload as Record<string, unknown>).count) : 0;
        return { tipo, label: tipo, description: tipo, count, analysisTipo: undefined };
      })
      .sort((a, b) => b.count - a.count);
  }, [batch?.tipo, reportJson]);

  const selectedCounter = useMemo(() => anomalieCounters.find((item) => item.tipo === reportTipo) ?? null, [anomalieCounters, reportTipo]);
  return {
    anomalieCounters,
    selectedCounter,
  };
}

export function useImportDetailSummary(reportJson: CatImportBatch["report_json"]) {
  const reportSummary = useMemo(() => {
    if (!reportJson || typeof reportJson !== "object") return null;
    const payload = reportJson as Record<string, unknown>;
    return {
      annoCampagna: safeNumber(payload["anno_campagna"]) || null,
      righeTotali: safeNumber(payload["righe_totali"]),
      righeImportate: safeNumber(payload["righe_importate"]),
      righeConAnomalie: safeNumber(payload["righe_con_anomalie"]),
      distrettiRilevati: safeStringArray(payload["distretti_rilevati"]).length
        ? safeStringArray(payload["distretti_rilevati"])
        : Array.isArray(payload["distretti_rilevati"])
          ? (payload["distretti_rilevati"] as unknown[]).map((item) => String(item))
          : [],
      comuniRilevati: safeStringArray(payload["comuni_rilevati"]),
    };
  }, [reportJson]);
  return {
    reportSummary,
  };
}

export function useImportDetailBatchLoader(state: ImportDetailState, batchId: string) {
  const {
    setBatch,
    setReportTipo,
    setReportPage,
    setReport,
    setDistrettiAnalysisItems,
    setDistrettiAnalysisTotal,
    setAnalysisLoading,
    setError,
  } = state;

  useEffect(() => {
    setReportTipo("");
    setReportPage(1);
    setReport(null);
    setDistrettiAnalysisItems([]);
    setDistrettiAnalysisTotal(0);
    setAnalysisLoading(false);
    setError(null);
  }, [
    batchId,
    setReportTipo,
    setReportPage,
    setReport,
    setDistrettiAnalysisItems,
    setDistrettiAnalysisTotal,
    setAnalysisLoading,
    setError,
  ]);

  useEffect(() => {
    async function loadBatch(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;
      try {
        const payload = await catastoGetImportStatus(token, batchId);
        setBatch(payload);
        setError(null);
      } catch (e) {
        setError(errorMessageOr(e, "Errore caricamento batch"));
      }
    }

    void loadBatch();
  }, [batchId, setBatch, setError]);
}

export function useImportDetailAnalysisLoader(state: ImportDetailState, anomalieCounters: DistrettoCounter[], batchId: string) {
  const {
    batch,
    reportPage,
    reportTipo,
    setReport,
    setDistrettiAnalysisItems,
    setDistrettiAnalysisTotal,
    setAnalysisLoading,
    setError,
  } = state;

  useEffect(() => {
    if (!batch) {
      return;
    }

    if (batch?.tipo === "distretti_excel") {
      async function loadDistrettiAnalysis(): Promise<void> {
        const token = getStoredAccessToken();
        if (!token) return;
        setAnalysisLoading(true);
        setDistrettiAnalysisItems([]);
        setDistrettiAnalysisTotal(0);
        try {
          const analysisTipo = anomalieCounters.find((item) => item.tipo === reportTipo)?.analysisTipo;
          const payload = await catastoGetDistrettiExcelAnalysis(token, batchId, {
            tipo: analysisTipo,
            page: reportPage,
            pageSize: 50,
          });
          setDistrettiAnalysisItems(payload.items);
          setDistrettiAnalysisTotal(payload.total);
          setReport(null);
        } catch (e) {
          setError(errorMessageOr(e, "Errore caricamento analisi distretti Excel"));
        } finally {
          setAnalysisLoading(false);
        }
      }

      void loadDistrettiAnalysis();
      return;
    }

    async function loadReport(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;
      setAnalysisLoading(true);
      setReport(null);
      try {
        const payload = await catastoGetImportReport(token, batchId, {
          tipo: reportTipo || undefined,
          page: reportPage,
          pageSize: 50,
        });
        setReport(payload);
        setDistrettiAnalysisItems([]);
        setDistrettiAnalysisTotal(0);
      } catch (e) {
        setError(errorMessageOr(e, "Errore caricamento report batch"));
      } finally {
        setAnalysisLoading(false);
      }
    }

    void loadReport();
  }, [
    anomalieCounters,
    batch,
    batchId,
    reportPage,
    reportTipo,
    setReport,
    setDistrettiAnalysisItems,
    setDistrettiAnalysisTotal,
    setAnalysisLoading,
    setError,
  ]);
}
