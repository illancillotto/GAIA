"use client";

import { useEffect, useMemo, useState } from "react";

import {
  catastoGetElaborazioneMassivaDistrettoExportJob,
  catastoListElaborazioneMassivaDistrettoExportJobs,
} from "@/lib/api/catasto-distretto-export-jobs";
import {
  catastoListDistretti,
  catastoListComuniExport,
  catastoListElaborazioniMassiveJobs,
} from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatAnagraficaBulkRowResult, CatComuneExportOption, CatDistretto, CatDistrettoExportJob } from "@/types/catasto";

import { BULK_JOB_POLL_INTERVAL_MS, buildSummary } from "./anagraficaBulkPanelModel";
import type { BulkOperationHistoryItem, BulkProgressState } from "./anagraficaBulkPanelModel";

function useBulkJobState() {
  const [inferredKind, setInferredKind] = useState<"CF_PIVA_PARTICELLE" | "COMUNE_FOGLIO_PARTICELLA_INTESTATARI" | null>(
    null,
  );
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [isFileValidated, setIsFileValidated] = useState(false);
  const [results, setResults] = useState<CatAnagraficaBulkRowResult[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportingScope, setExportingScope] = useState<{ kind: "distretti" | "comuni"; format: "csv" | "xlsx" } | null>(null);
  const [error, setError] = useState<string | null>(null);

  return {
    inferredKind,
    setInferredKind,
    sourceFile,
    setSourceFile,
    isFileValidated,
    setIsFileValidated,
    results,
    setResults,
    activeJobId,
    setActiveJobId,
    isProcessing,
    setIsProcessing,
    isExporting,
    setIsExporting,
    exportingScope,
    setExportingScope,
    error,
    setError,
  };
}

function useBulkCollectionsState() {
  const [operationHistory, setOperationHistory] = useState<BulkOperationHistoryItem[]>([]);
  const [distrettoExportJobs, setDistrettoExportJobs] = useState<CatDistrettoExportJob[]>([]);
  const [activeDistrettoExportJob, setActiveDistrettoExportJob] = useState<CatDistrettoExportJob | null>(null);
  const [distretti, setDistretti] = useState<CatDistretto[]>([]);
  const [comuni, setComuni] = useState<CatComuneExportOption[]>([]);
  const [selectedDistretti, setSelectedDistretti] = useState<string[]>([]);
  const [selectedComuni, setSelectedComuni] = useState<string[]>([]);
  const [exportChoice, setExportChoice] = useState<{ comune: string; format: "csv" | "xlsx" } | null>(null);
  const [showDeleteHistoryConfirm, setShowDeleteHistoryConfirm] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<BulkProgressState>({
    open: false,
    processed: 0,
    total: 0,
    currentLabel: "",
    phase: "idle",
  });

  return {
    operationHistory,
    setOperationHistory,
    distrettoExportJobs,
    setDistrettoExportJobs,
    activeDistrettoExportJob,
    setActiveDistrettoExportJob,
    distretti,
    setDistretti,
    comuni,
    setComuni,
    selectedDistretti,
    setSelectedDistretti,
    selectedComuni,
    setSelectedComuni,
    exportChoice,
    setExportChoice,
    showDeleteHistoryConfirm,
    setShowDeleteHistoryConfirm,
    bulkProgress,
    setBulkProgress,
  };
}

export function useBulkPanelState() {
  const jobState = useBulkJobState();
  const collectionsState = useBulkCollectionsState();
  return { ...jobState, ...collectionsState };
}

export type BulkPanelState = ReturnType<typeof useBulkPanelState>;

export function useBulkPanelView(state: BulkPanelState) {
  const {
    results,
    activeDistrettoExportJob,
    distretti,
    comuni,
    isProcessing,
    isExporting,
  } = state;
  const summary = useMemo(() => buildSummary(results), [results]);
  const isDistrettoExportRunning = activeDistrettoExportJob?.status === "pending" || activeDistrettoExportJob?.status === "processing";
  const activeScopeKind = activeDistrettoExportJob?.scope_kind ?? "distretti";
  const distrettiOptions = useMemo(
    () =>
      distretti.map((distretto) => ({
        value: distretto.num_distretto,
        label: `${distretto.num_distretto}${distretto.nome_distretto ? ` · ${distretto.nome_distretto}` : ""}`,
      })),
    [distretti],
  );
  const comuniOptions = useMemo(
    () => comuni.map((comune) => ({ value: comune.codice, label: `${comune.nome} · ${comune.codice}` })),
    [comuni],
  );
  const busy = isProcessing || isExporting;

  return {
    summary,
    isDistrettoExportRunning,
    activeScopeKind,
    distrettiOptions,
    comuniOptions,
    busy,
  };
}

export type BulkPanelView = ReturnType<typeof useBulkPanelView>;

export function useBulkPanelInitialLoad(state: BulkPanelState) {
  const {
    setOperationHistory,
    setDistretti,
    setError,
    setComuni,
    setDistrettoExportJobs,
    setActiveDistrettoExportJob,
  } = state;

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    void (async () => {
      const [bulkJobsResult, distrettiResult, comuniResult, distrettoExportsResult] = await Promise.allSettled([
        catastoListElaborazioniMassiveJobs(token, { limit: 5 }),
        catastoListDistretti(token),
        catastoListComuniExport(token),
        catastoListElaborazioneMassivaDistrettoExportJobs(token, { limit: 5 }),
      ]);

      if (bulkJobsResult.status === "fulfilled") {
        setOperationHistory(bulkJobsResult.value.items);
      } else {
        setOperationHistory([]);
      }

      if (distrettiResult.status === "fulfilled") {
        setDistretti(distrettiResult.value);
      } else {
        setDistretti([]);
        setError("Errore caricamento distretti.");
      }
      setComuni(comuniResult.status === "fulfilled" ? comuniResult.value : []);

      if (distrettoExportsResult.status === "fulfilled") {
        setDistrettoExportJobs(distrettoExportsResult.value.items);
        setActiveDistrettoExportJob(
          distrettoExportsResult.value.items.find((job) => job.status === "pending" || job.status === "processing") ?? null,
        );
      } else {
        setDistrettoExportJobs([]);
        setActiveDistrettoExportJob(null);
      }
    })();
  }, [setActiveDistrettoExportJob, setComuni, setDistretti, setDistrettoExportJobs, setError, setOperationHistory]);
}

export function useBulkExportPolling(state: BulkPanelState, isDistrettoExportRunning: boolean) {
  const {
    activeDistrettoExportJob,
    setDistrettoExportJobs,
    setActiveDistrettoExportJob,
    setError,
  } = state;

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token || !activeDistrettoExportJob || !isDistrettoExportRunning) return;
    let cancelled = false;
    const jobId = activeDistrettoExportJob.id;

    void (async () => {
      let currentJob = activeDistrettoExportJob;
      while (!cancelled && (currentJob.status === "pending" || currentJob.status === "processing")) {
        await new Promise((resolve) => window.setTimeout(resolve, BULK_JOB_POLL_INTERVAL_MS));
        if (cancelled) return;
        currentJob = await catastoGetElaborazioneMassivaDistrettoExportJob(token, jobId);
        if (cancelled) return;
        setDistrettoExportJobs((current) => [currentJob, ...current.filter((item) => item.id !== currentJob.id)].slice(0, 5));
        setActiveDistrettoExportJob(
          currentJob.status === "pending" || currentJob.status === "processing" ? currentJob : null,
        );
      }
    })().catch((e) => {
      if (!cancelled) {
        setError(e instanceof Error ? e.message : "Errore aggiornamento export distretto");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeDistrettoExportJob?.id, isDistrettoExportRunning, setActiveDistrettoExportJob, setDistrettoExportJobs, setError]);
}
