import { useCallback, useEffect, type Dispatch, type SetStateAction } from "react";

import { omitRecordKey, storePreviewUrl } from "@/components/elaborazioni/archive-workspace-actions";
import {
  fetchElaborazioneRequestArtifactPreviewBlob,
  getCatastoComuni,
  getElaborazioneBatch,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatastoComune, CatastoDocument, ElaborazioneBatch, ElaborazioneBatchDetail } from "@/types/api";

type Setter<T> = Dispatch<SetStateAction<T>>;

function isArtifactPreviewEligible(request: ElaborazioneBatchDetail["requests"][number]): boolean {
  return (
    Boolean(request.artifact_dir && ["not_found", "failed"].includes(request.status)) ||
    Boolean(request.document_id && request.status === "completed")
  );
}

// Keeps only the entries whose key is in `keys`; returns `current` unchanged when nothing is dropped.
function pickRecordKeys<T>(current: Record<string, T>, keys: Set<string>): Record<string, T> {
  const next = Object.fromEntries(Object.entries(current).filter(([requestId]) => keys.has(requestId)));
  const sameKeys =
    Object.keys(next).length === Object.keys(current).length &&
    Object.keys(next).every((requestId) => current[requestId] === next[requestId]);
  return sameKeys ? current : next;
}


export function useComuniLoader(setComuni: Setter<CatastoComune[]>): void {
  useEffect(() => {
    async function loadComuni(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;

      try {
        const result = await getCatastoComuni(token);
        setComuni(result);
      } catch {
        setComuni([]);
      }
    }

    void loadComuni();
  }, [setComuni]);
}

export function useBatchDetailsLoader({
  batchDetails,
  batches,
  setBatchDetails,
}: {
  batchDetails: Record<string, ElaborazioneBatchDetail>;
  batches: ElaborazioneBatch[];
  setBatchDetails: Setter<Record<string, ElaborazioneBatchDetail>>;
}): void {
  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token || batches.length === 0) {
      return;
    }

    batches.forEach((batch) => {
      if (batchDetails[batch.id]) {
        return;
      }
      void getElaborazioneBatch(token, batch.id)
        .then((detail) => {
          setBatchDetails((current) => ({ ...current, [batch.id]: detail }));
        })
        .catch(() => {
          return;
        });
    });
  }, [batchDetails, batches, setBatchDetails]);
}

export function useArtifactPreviewSync({
  artifactPreviewFailedIds,
  artifactPreviewLoadingIds,
  artifactPreviewUrls,
  batchDetails,
  setArtifactPreviewFailedIds,
  setArtifactPreviewLoadingIds,
  setArtifactPreviewMimeTypes,
  setArtifactPreviewUrls,
}: {
  artifactPreviewFailedIds: Record<string, boolean>;
  artifactPreviewLoadingIds: Record<string, boolean>;
  artifactPreviewUrls: Record<string, string>;
  batchDetails: Record<string, ElaborazioneBatchDetail>;
  setArtifactPreviewFailedIds: Setter<Record<string, boolean>>;
  setArtifactPreviewLoadingIds: Setter<Record<string, boolean>>;
  setArtifactPreviewMimeTypes: Setter<Record<string, string>>;
  setArtifactPreviewUrls: Setter<Record<string, string>>;
}): void {
  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) {
      return;
    }

    const eligibleRequests = Object.values(batchDetails)
      .flatMap((batch) => batch.requests)
      .filter((request) => isArtifactPreviewEligible(request));
    const eligibleRequestIds = new Set(eligibleRequests.map((request) => request.id));

    setArtifactPreviewUrls((current) => {
      let changed = false;
      const next: Record<string, string> = {};
      Object.entries(current).forEach(([requestId, url]) => {
        if (eligibleRequestIds.has(requestId)) {
          next[requestId] = url;
          return;
        }
        URL.revokeObjectURL(url);
        changed = true;
      });
      return changed ? next : current;
    });
    setArtifactPreviewMimeTypes((current) => pickRecordKeys(current, eligibleRequestIds));
    setArtifactPreviewLoadingIds((current) => pickRecordKeys(current, eligibleRequestIds));
    setArtifactPreviewFailedIds((current) => pickRecordKeys(current, eligibleRequestIds));

    eligibleRequests.forEach((request) => {
      if (artifactPreviewUrls[request.id] || artifactPreviewLoadingIds[request.id] || artifactPreviewFailedIds[request.id]) {
        return;
      }

      setArtifactPreviewLoadingIds((current) => ({ ...current, [request.id]: true }));
      void fetchElaborazioneRequestArtifactPreviewBlob(token, request.id)
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          setArtifactPreviewUrls((current) => storePreviewUrl(current, request.id, url));
          setArtifactPreviewMimeTypes((current) => ({ ...current, [request.id]: blob.type || "image/png" }));
          setArtifactPreviewFailedIds((current) => omitRecordKey(current, request.id));
        })
        .catch(() => {
          setArtifactPreviewFailedIds((current) => ({ ...current, [request.id]: true }));
        })
        .finally(() => {
          setArtifactPreviewLoadingIds((current) => omitRecordKey(current, request.id));
        });
    });
  }, [
    artifactPreviewFailedIds,
    artifactPreviewLoadingIds,
    artifactPreviewUrls,
    batchDetails,
    setArtifactPreviewFailedIds,
    setArtifactPreviewLoadingIds,
    setArtifactPreviewMimeTypes,
    setArtifactPreviewUrls,
  ]);
}

export function useDocumentSelection(documents: CatastoDocument[], setSelectedDocumentIds: Setter<string[]>) {
  const toggleDocumentSelection = useCallback((documentId: string): void => {
    setSelectedDocumentIds((current) =>
      current.includes(documentId) ? current.filter((item) => item !== documentId) : [...current, documentId],
    );
  }, [setSelectedDocumentIds]);

  const toggleAllDocumentsSelection = useCallback((): void => {
    setSelectedDocumentIds((current) =>
      current.length === documents.length ? [] : documents.map((documentItem) => documentItem.id),
    );
  }, [documents, setSelectedDocumentIds]);

  return {
    toggleAllDocumentsSelection,
    toggleDocumentSelection,
  };
}
