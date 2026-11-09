import {
  catastoCreateElaborazioneMassivaScopeExportJob,
  catastoDownloadElaborazioneMassivaDistrettoExportJob,
  catastoGetElaborazioneMassivaDistrettoExportJob,
} from "@/lib/api/catasto-distretto-export-jobs";
import {
  catastoDeleteElaborazioniMassiveJobs,
  catastoDownloadElaborazioneMassivaJobExport,
  catastoGetElaborazioneMassivaJob,
  catastoDownloadComuneExport,
  catastoUploadElaborazioneMassivaJob,
} from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatDistrettoExportJob } from "@/types/catasto";

import {
  BULK_JOB_POLL_INTERVAL_MS,
  bulkJobExportFilename,
  readFileHeadersOnly,
  triggerDownload,
} from "./anagraficaBulkPanelModel";
import type { BulkOperationHistoryItem, ExportFormat } from "./anagraficaBulkPanelModel";
import type { BulkPanelState } from "./useAnagraficaBulkPanel";

async function deleteOperationHistory(s: BulkPanelState): Promise<void> {
  const token = getStoredAccessToken();
  if (!token) return;
  s.setIsProcessing(true);
  try {
    await catastoDeleteElaborazioniMassiveJobs(token);
    s.setOperationHistory([]);
    s.setActiveJobId(null);
    s.setShowDeleteHistoryConfirm(false);
    s.setError(null);
  } catch (e) {
    s.setError(e instanceof Error ? e.message : "Errore cancellazione storico");
  } finally {
    s.setIsProcessing(false);
  }
}

async function validateSelectedFile(s: BulkPanelState, file: File): Promise<void> {
  s.setError(null);
  s.setIsProcessing(true);
  try {
    const parsed = await readFileHeadersOnly(file);
    s.setInferredKind(parsed.kind);
    s.setIsFileValidated(true);
    s.setResults([]);
    s.setActiveJobId(null);
    s.setBulkProgress((prev) => ({ ...prev, open: false }));
  } catch (e) {
    s.setInferredKind(null);
    s.setIsFileValidated(false);
    s.setResults([]);
    s.setActiveJobId(null);
    s.setBulkProgress((prev) => ({ ...prev, open: false }));
    s.setError(e instanceof Error ? e.message : "Errore parsing file");
  } finally {
    s.setIsProcessing(false);
  }
}

async function runBulkSearch(s: BulkPanelState, file: File): Promise<void> {
  const token = getStoredAccessToken();
  if (!token) return;
  s.setIsProcessing(true);
  s.setResults([]);
  s.setActiveJobId(null);
  s.setBulkProgress({
    open: true,
    processed: 0,
    total: 0,
    currentLabel: "Upload e parsing file in corso...",
    phase: "processing",
  });
  try {
    const job = await catastoUploadElaborazioneMassivaJob(token, file);
    s.setActiveJobId(job.id);
    s.setInferredKind(job.kind);
    s.setOperationHistory((prev) => [job, ...prev].slice(0, 5));
    let currentJob = job;
    while (currentJob.status !== "completed" && currentJob.status !== "failed") {
      s.setBulkProgress({
        open: true,
        processed: currentJob.processed_rows,
        total: currentJob.total_rows,
        currentLabel: currentJob.current_label ?? "Elaborazione in coda...",
        phase: "processing",
      });
      s.setResults(currentJob.results);
      await new Promise((resolve) => window.setTimeout(resolve, BULK_JOB_POLL_INTERVAL_MS));
      currentJob = await catastoGetElaborazioneMassivaJob(token, job.id);
      s.setOperationHistory((prev) => [currentJob, ...prev.filter((item) => item.id !== currentJob.id)].slice(0, 5));
    }

    s.setResults(currentJob.results);
    s.setInferredKind(currentJob.kind);
    s.setOperationHistory((prev) => [currentJob, ...prev.filter((item) => item.id !== currentJob.id)].slice(0, 5));
    s.setBulkProgress({
      open: true,
      processed: currentJob.processed_rows,
      total: currentJob.total_rows,
      currentLabel: currentJob.current_label ?? (currentJob.status === "completed" ? "Elaborazione completata." : currentJob.error_message ?? "Elaborazione fallita."),
      phase: currentJob.status === "completed" ? "completed" : "error",
    });
    if (currentJob.status === "failed") {
      throw new Error(currentJob.error_message ?? "Errore elaborazione massiva");
    }
    s.setError(null);
  } catch (e) {
    const message = errorMessageOr(e, "Errore elaborazione massiva");
    s.setBulkProgress((prev) => ({
      ...prev,
      currentLabel: message,
      phase: "error",
    }));
    s.setError(message);
  } finally {
    s.setIsProcessing(false);
  }
}

async function exportVeloce(s: BulkPanelState, format: "csv" | "xlsx"): Promise<void> {
  const token = getStoredAccessToken();
  if (!token) return;
  s.setIsExporting(true);
  try {
    const blob = await catastoDownloadElaborazioneMassivaJobExport(token, s.activeJobId!, format);
    triggerDownload(blob, bulkJobExportFilename(s.inferredKind, format));
    s.setError(null);
  } finally {
    s.setIsExporting(false);
  }
}

async function reexportJob(s: BulkPanelState, item: BulkOperationHistoryItem, format: ExportFormat): Promise<void> {
  const token = getStoredAccessToken();
  if (!token) return;
  s.setIsExporting(true);
  try {
    const blob = await catastoDownloadElaborazioneMassivaJobExport(token, item.id, format);
    triggerDownload(blob, bulkJobExportFilename(item.kind, format));
  } catch (e) {
    s.setError(e instanceof Error ? e.message : "Errore export job");
  } finally {
    s.setIsExporting(false);
  }
}

async function exportScope(s: BulkPanelState, kind: "distretti" | "comuni", values: string[], format: "csv" | "xlsx"): Promise<void> {
  const token = getStoredAccessToken();
  if (!token || values.length === 0) return;
  s.setIsExporting(true);
  s.setExportingScope({ kind, format });
  try {
    let job = await catastoCreateElaborazioneMassivaScopeExportJob(token, kind, values, format);
    s.setActiveDistrettoExportJob(job);
    s.setDistrettoExportJobs((current) => [job, ...current.filter((item) => item.id !== job.id)].slice(0, 5));
    while (job.status === "pending" || job.status === "processing") {
      await new Promise((resolve) => window.setTimeout(resolve, BULK_JOB_POLL_INTERVAL_MS));
      job = await catastoGetElaborazioneMassivaDistrettoExportJob(token, job.id);
      s.setActiveDistrettoExportJob(job);
      s.setDistrettoExportJobs((current) => [job, ...current.filter((item) => item.id !== job.id)].slice(0, 5));
    }
    if (job.status === "failed") {
      throw new Error(job.error_message ?? "Export fallito");
    }
    const blob = await catastoDownloadElaborazioneMassivaDistrettoExportJob(token, job.id);
    triggerDownload(blob, job.output_filename ?? `catasto-intestatari-${kind}.${format}`);
    s.setActiveDistrettoExportJob(null);
    s.setError(null);
  } catch (e) {
    s.setError(e instanceof Error ? e.message : "Errore export");
  } finally {
    s.setExportingScope(null);
    s.setIsExporting(false);
  }
}

function exportComuni(s: BulkPanelState, format: "csv" | "xlsx"): void {
  if (s.selectedComuni.length === 1) {
    s.setExportChoice({ comune: s.selectedComuni[0], format });
    return;
  }
  void exportScope(s, "comuni", s.selectedComuni, format);
}

async function exportComune(s: BulkPanelState, choice: NonNullable<BulkPanelState["exportChoice"]>, source: "gaia" | "live"): Promise<void> {
  const token = getStoredAccessToken();
  if (!token) return;
  s.setIsExporting(true);
  try {
    const blob = await catastoDownloadComuneExport(token, choice.comune, choice.format, source);
    const label = s.comuni.find((item) => item.codice === choice.comune)?.nome ?? choice.comune;
    triggerDownload(blob, `catasto-intestatari-comune-${label.toLowerCase().replace(/\s+/g, "-")}-${source}.${choice.format}`);
    s.setExportChoice(null);
    s.setError(null);
  } catch (e) {
    s.setError(e instanceof Error ? e.message : "Errore export comune");
  } finally {
    s.setIsExporting(false);
  }
}

function resetSourceSelection(s: BulkPanelState): void {
  s.setSourceFile(null);
  s.setIsFileValidated(false);
  s.setResults([]);
  s.setActiveJobId(null);
  s.setBulkProgress((prev) => ({ ...prev, open: false }));
  s.setError(null);
  s.setInferredKind(null);
}

function downloadExportJob(s: BulkPanelState, job: CatDistrettoExportJob): void {
  const token = getStoredAccessToken();
  if (!token) return;
  void (async () => {
    s.setIsExporting(true);
    try {
      const blob = await catastoDownloadElaborazioneMassivaDistrettoExportJob(token, job.id);
      triggerDownload(blob, job.output_filename ?? `catasto-intestatari-${job.scope_kind ?? "distretti"}.${job.format}`);
      s.setError(null);
    } catch (e) {
      s.setError(e instanceof Error ? e.message : "Errore download export");
    } finally {
      s.setIsExporting(false);
    }
  })();
}

function reloadJobResults(s: BulkPanelState, item: BulkOperationHistoryItem): void {
  const token = getStoredAccessToken();
  if (!token) return;
  void (async () => {
    try {
      const job = await catastoGetElaborazioneMassivaJob(token, item.id);
      s.setInferredKind(job.kind);
      s.setResults(job.results);
      s.setActiveJobId(job.id);
      s.setError(null);
    } catch (e) {
      s.setError(e instanceof Error ? e.message : "Errore caricamento job");
    }
  })();
}

export function createBulkPanelActions(s: BulkPanelState) {
  return {
    deleteOperationHistory: () => deleteOperationHistory(s),
    validateSelectedFile: (file: File) => validateSelectedFile(s, file),
    runBulkSearch: (file: File) => runBulkSearch(s, file),
    exportVeloce: (format: "csv" | "xlsx") => exportVeloce(s, format),
    reexportJob: (item: BulkOperationHistoryItem, format: ExportFormat) => reexportJob(s, item, format),
    exportScope: (kind: "distretti" | "comuni", values: string[], format: "csv" | "xlsx") => exportScope(s, kind, values, format),
    exportComuni: (format: "csv" | "xlsx") => exportComuni(s, format),
    exportComune: (choice: NonNullable<BulkPanelState["exportChoice"]>, source: "gaia" | "live") => exportComune(s, choice, source),
    resetSourceSelection: () => resetSourceSelection(s),
    downloadExportJob: (job: CatDistrettoExportJob) => downloadExportJob(s, job),
    reloadJobResults: (item: BulkOperationHistoryItem) => reloadJobResults(s, item),
  };
}

export type BulkPanelActions = ReturnType<typeof createBulkPanelActions>;
