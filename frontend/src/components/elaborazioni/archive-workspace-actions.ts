import type { Dispatch, SetStateAction } from "react";

import {
  cancelElaborazioneBatch,
  downloadCatastoDocumentBlob,
  downloadElaborazioneRequestArtifactsBlob,
  downloadSelectedCatastoDocumentsZipBlob,
  retryFailedElaborazioneBatch,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { ElaborazioneBatchDetail } from "@/types/api";

type Setter<T> = Dispatch<SetStateAction<T>>;

export type PreviewModalRequest = { requestId: string; label: string; reference: string };

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderRequestLabel(request: ElaborazioneBatchDetail["requests"][number]): string {
  if (request.search_mode === "soggetto") {
    const primary = `${request.subject_kind ?? "SOGGETTO"} ${request.subject_id ?? ""}`.trim();
    const suffix = request.request_type ? ` · ${request.request_type}` : "";
    return `${primary}${suffix}`;
  }
  return request.comune ?? "—";
}

function renderRequestReference(request: ElaborazioneBatchDetail["requests"][number]): string {
  if (request.search_mode === "soggetto") {
    return request.intestazione ?? "Ricerca soggetto";
  }
  return `Fg.${request.foglio ?? "-"} Part.${request.particella ?? "-"}${request.subalterno ? ` Sub.${request.subalterno}` : ""}`;
}

export function omitRecordKey<T>(current: Record<string, T>, key: string): Record<string, T> {
  if (!current[key]) return current;
  const next = { ...current };
  delete next[key];
  return next;
}

// Keeps an already stored preview URL and revokes the new duplicate one.
export function storePreviewUrl(current: Record<string, string>, key: string, url: string): Record<string, string> {
  if (current[key]) {
    URL.revokeObjectURL(url);
    return current;
  }
  return { ...current, [key]: url };
}

type BatchActionsState = {
  artifactPreviewUrls: Record<string, string>;
  refreshBatches: () => Promise<void>;
  setArtifactBusyRequestId: Setter<string | null>;
  setArtifactPreviewFailedIds: Setter<Record<string, boolean>>;
  setArtifactPreviewLoadingIds: Setter<Record<string, boolean>>;
  setArtifactPreviewMimeTypes: Setter<Record<string, string>>;
  setArtifactPreviewUrls: Setter<Record<string, string>>;
  setBatchError: Setter<string | null>;
  setCancelBusyId: Setter<string | null>;
  setPreviewModalRequest: Setter<PreviewModalRequest | null>;
  setRetryBusyId: Setter<string | null>;
};

export function createBatchActions(s: BatchActionsState) {
  // Shared flow of the two batch-level commands: only busy setter, API call and error text differ.
  async function runBatchCommand(
    batchId: string,
    setBusyId: Setter<string | null>,
    command: (token: string, batchId: string) => Promise<unknown>,
    errorFallback: string,
  ): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    setBusyId(batchId);
    try {
      await command(token, batchId);
      await s.refreshBatches();
      s.setBatchError(null);
    } catch (commandError) {
      s.setBatchError(errorMessageOr(commandError, errorFallback));
    } finally {
      setBusyId(null);
    }
  }

  function handleCancelBatch(batchId: string): Promise<void> {
    return runBatchCommand(batchId, s.setCancelBusyId, cancelElaborazioneBatch, "Errore annullamento batch");
  }

  function handleRetryFailedBatch(batchId: string): Promise<void> {
    return runBatchCommand(batchId, s.setRetryBusyId, retryFailedElaborazioneBatch, "Errore retry batch");
  }

  async function handleDownloadRequestArtifacts(requestId: string): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    s.setArtifactBusyRequestId(requestId);
    try {
      const blob = await downloadElaborazioneRequestArtifactsBlob(token, requestId);
      triggerDownload(blob, `request-${requestId}-artifacts.zip`);
      s.setBatchError(null);
    } catch (downloadError) {
      s.setBatchError(errorMessageOr(downloadError, "Errore download artifact richiesta"));
    } finally {
      s.setArtifactBusyRequestId(null);
    }
  }

  async function handleOpenPreviewModal(request: ElaborazioneBatchDetail["requests"][number]): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    if (!s.artifactPreviewUrls[request.id]) {
      s.setArtifactPreviewLoadingIds((current) => ({ ...current, [request.id]: true }));
      try {
        // Reached only from the "Preview PDF" button rendered for completed requests with a document_id.
        const blob = await downloadCatastoDocumentBlob(token, request.document_id!);
        const url = URL.createObjectURL(blob);
        s.setArtifactPreviewUrls((current) => storePreviewUrl(current, request.id, url));
        s.setArtifactPreviewMimeTypes((current) => ({ ...current, [request.id]: blob.type || "application/pdf" }));
        s.setArtifactPreviewFailedIds((current) => omitRecordKey(current, request.id));
      } catch (previewError) {
        s.setBatchError(errorMessageOr(previewError, "Errore caricamento preview PDF"));
        s.setArtifactPreviewFailedIds((current) => ({ ...current, [request.id]: true }));
        return;
      } finally {
        s.setArtifactPreviewLoadingIds((current) => omitRecordKey(current, request.id));
      }
    }

    s.setPreviewModalRequest({
      requestId: request.id,
      label: renderRequestLabel(request),
      reference: renderRequestReference(request),
    });
  }

  return {
    handleCancelBatch,
    handleDownloadRequestArtifacts,
    handleOpenPreviewModal,
    handleRetryFailedBatch,
  };
}

type DocumentActionsState = {
  selectedDocumentIds: string[];
  setDocumentsError: Setter<string | null>;
  setZipBusy: Setter<boolean>;
};

export function createDocumentActions(s: DocumentActionsState) {
  async function handleDownloadSelected(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token || s.selectedDocumentIds.length === 0) return;

    s.setZipBusy(true);
    try {
      const blob = await downloadSelectedCatastoDocumentsZipBlob(token, s.selectedDocumentIds);
      triggerDownload(blob, "catasto-documents-selection.zip");
      s.setDocumentsError(null);
    } catch (downloadError) {
      s.setDocumentsError(errorMessageOr(downloadError, "Errore download ZIP selezione"));
    } finally {
      s.setZipBusy(false);
    }
  }

  return {
    handleDownloadSelected,
  };
}
