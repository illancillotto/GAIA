import {
  downloadWikiRequestArtifact,
  getWikiRequestDuplicates,
  getWikiRequestEvents,
  getWikiRequestFamily,
  getWikiRequestLinkedDuplicates,
  makeWikiRequestCanonical,
  markWikiRequestDuplicate,
  unlinkWikiRequestDuplicate,
  updateWikiRequest,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { WikiRequest, WikiRequestArtifact } from "@/types/api";

import type { WikiRequestsPageState } from "./useWikiRequestsPageState";

export type WikiRequestSaveActions = ReturnType<typeof createWikiRequestSaveActions>;
export type WikiRequestDuplicateActions = ReturnType<typeof createWikiRequestDuplicateActions>;
export type WikiRequestCanonicalActions = ReturnType<typeof createWikiRequestCanonicalActions>;
export type WikiRequestExportActions = ReturnType<typeof createWikiRequestExportActions>;

function replaceUpdatedRequest(updated: WikiRequest) {
  return function replaceCurrentRequests(current: WikiRequest[]): WikiRequest[] {
    return current.map((item) => (item.id === updated.id ? updated : item));
  };
}

function downloadRequestBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function createWikiRequestSaveActions(s: WikiRequestsPageState) {
  async function handleSave() {
    if (!s.selectedRequest) {
      return;
    }
    const token = getStoredAccessToken();
    if (!token) {
      s.setError("Sessione non disponibile.");
      return;
    }

    s.setSaving(true);
    s.setSuccessMessage(null);
    try {
      const updated = await updateWikiRequest(token, s.selectedRequest.id, {
        status: s.draftStatus,
        priority: s.draftPriority as "low" | "medium" | "high" | "urgent",
        severity: s.draftSeverity as "low" | "medium" | "high" | "critical",
        assigned_to: s.draftAssignedTo || null,
        resolution_message: s.draftResolutionMessage || null,
        admin_notes: s.draftNotes || null,
        external_ticket_key: s.draftExternalTicketKey || null,
        external_ticket_url: s.draftExternalTicketUrl || null,
        delivery_status: s.draftDeliveryStatus,
        delivery_notes: s.draftDeliveryNotes || null,
      });
      s.setItems(replaceUpdatedRequest(updated));
      s.setSuccessMessage("Richiesta aggiornata.");
      s.setError(null);
    } catch (saveError) {
      s.setError(errorMessageOr(saveError, "Errore aggiornamento richiesta Wiki"));
    } finally {
      s.setSaving(false);
    }
  }

  return {
    handleSave,
  };
}

export function createWikiRequestDuplicateActions(s: WikiRequestsPageState) {
  async function handleMarkDuplicate(candidateId: string) {
    if (!s.selectedRequest) {
      return;
    }
    const token = getStoredAccessToken();
    if (!token) {
      s.setError("Sessione non disponibile.");
      return;
    }

    s.setMarkingDuplicateId(candidateId);
    s.setSuccessMessage(null);
    try {
      const updated = await markWikiRequestDuplicate(token, s.selectedRequest.id, {
        canonical_request_id: candidateId,
        admin_notes: s.draftNotes || null,
      });
      s.setItems(replaceUpdatedRequest(updated));
      s.setDraftStatus(updated.status);
      s.setSuccessMessage("Richiesta collegata al caso canonico.");
      const [eventsResponse, duplicatesResponse, linkedResponse] = await Promise.all([
        getWikiRequestEvents(token, updated.id),
        getWikiRequestDuplicates(token, updated.id),
        getWikiRequestLinkedDuplicates(token, updated.id),
      ]);
      const familyResponse = await getWikiRequestFamily(token, updated.id);
      s.setTimeline(eventsResponse);
      s.setDuplicates(duplicatesResponse);
      s.setLinkedDuplicates(linkedResponse);
      s.setFamily(familyResponse);
      s.setError(null);
    } catch (markError) {
      s.setError(errorMessageOr(markError, "Errore collegamento duplicato"));
    } finally {
      s.setMarkingDuplicateId(null);
    }
  }

  async function handleUnlinkDuplicate(requestId: string) {
    const token = getStoredAccessToken();
    if (!token) {
      s.setError("Sessione non disponibile.");
      return;
    }

    s.setUnlinkingDuplicateId(requestId);
    s.setSuccessMessage(null);
    try {
      const updated = await unlinkWikiRequestDuplicate(token, requestId);
      s.setItems(replaceUpdatedRequest(updated));
      if (s.selectedRequest?.id === updated.id) {
        s.setDraftStatus(updated.status);
      }
      const [eventsResponse, duplicatesResponse, linkedResponse] = await Promise.all([
        s.selectedRequest ? getWikiRequestEvents(token, s.selectedRequest.id) : Promise.resolve([]),
        s.selectedRequest ? getWikiRequestDuplicates(token, s.selectedRequest.id) : Promise.resolve([]),
        s.selectedRequest ? getWikiRequestLinkedDuplicates(token, s.selectedRequest.id) : Promise.resolve([]),
      ]);
      const familyResponse = s.selectedRequest ? await getWikiRequestFamily(token, s.selectedRequest.id) : null;
      s.setTimeline(eventsResponse);
      s.setDuplicates(duplicatesResponse);
      s.setLinkedDuplicates(linkedResponse);
      s.setFamily(familyResponse);
      s.setSuccessMessage("Duplicato sganciato dal caso canonico.");
      s.setError(null);
    } catch (unlinkError) {
      s.setError(errorMessageOr(unlinkError, "Errore nello sgancio del duplicato"));
    } finally {
      s.setUnlinkingDuplicateId(null);
    }
  }

  return {
    handleMarkDuplicate,
    handleUnlinkDuplicate,
  };
}

export function createWikiRequestCanonicalActions(s: WikiRequestsPageState) {
  async function handleMakeCanonical(requestId: string) {
    const token = getStoredAccessToken();
    if (!token) {
      s.setError("Sessione non disponibile.");
      return;
    }

    s.setPromotingCanonicalId(requestId);
    s.setSuccessMessage(null);
    try {
      const familyResponse = await makeWikiRequestCanonical(token, requestId, {
        admin_notes: s.draftNotes || null,
      });
      s.setFamily(familyResponse);
      s.setLinkedDuplicates(familyResponse.linked_duplicates);
      s.setItems((current) =>
        current.map((item) => {
          if (item.id === familyResponse.canonical_request.id) {
            return familyResponse.canonical_request;
          }
          if (item.id === requestId) {
            return familyResponse.canonical_request;
          }
          if (item.id === s.selectedRequest?.id && item.id !== familyResponse.canonical_request.id) {
            return {
              ...item,
              status: "duplicate",
              canonical_request_id: familyResponse.canonical_request.id,
              canonical_request_question: familyResponse.canonical_request.user_question,
              canonical_request_status: familyResponse.canonical_request.status,
            };
          }
          return item;
        }),
      );
      s.setSelectedId(familyResponse.canonical_request.id);
      const [eventsResponse, duplicatesResponse] = await Promise.all([
        getWikiRequestEvents(token, familyResponse.canonical_request.id),
        getWikiRequestDuplicates(token, familyResponse.canonical_request.id),
      ]);
      s.setTimeline(eventsResponse);
      s.setDuplicates(duplicatesResponse);
      s.setSuccessMessage("Caso canonico aggiornato.");
      s.setError(null);
    } catch (promoteError) {
      s.setError(errorMessageOr(promoteError, "Errore nel cambio del caso canonico"));
    } finally {
      s.setPromotingCanonicalId(null);
    }
  }

  return {
    handleMakeCanonical,
  };
}

export function createWikiRequestExportActions(s: WikiRequestsPageState) {
  async function handleDownloadArtifact(artifact: WikiRequestArtifact) {
    if (!s.selectedRequest) {
      return;
    }
    const token = getStoredAccessToken();
    if (!token) {
      s.setError("Sessione non disponibile.");
      return;
    }

    s.setDownloadingArtifactId(artifact.id);
    s.setError(null);
    s.setSuccessMessage(null);
    try {
      if (artifact.artifact_type === "ui_snapshot" || artifact.artifact_type === "screenshot_meta") {
        const payload = artifact.payload ?? {};
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
        downloadRequestBlob(blob, `${artifact.artifact_type}-${s.selectedRequest.id}.json`);
      } else {
        const blob = await downloadWikiRequestArtifact(token, s.selectedRequest.id, artifact.id);
        downloadRequestBlob(blob, artifact.filename || `${artifact.artifact_type}-${s.selectedRequest.id}`);
      }
      s.setSuccessMessage("Artifact scaricato.");
    } catch (downloadError) {
      s.setError(errorMessageOr(downloadError, "Errore download artifact"));
    } finally {
      s.setDownloadingArtifactId(null);
    }
  }

  function handleExportLinkedTicketsCsv() {
    const escapeCsv = (value: string | null | undefined): string => `"${(value ?? "").replaceAll('"', '""')}"`;
    const rows = [
      ["request_id", "status", "priority", "severity", "delivery_status", "external_ticket_key", "external_ticket_url", "module_key", "page_path", "created_by", "user_question"].join(","),
      ...s.linkedTicketItems.map((item) =>
        [
          escapeCsv(item.id),
          escapeCsv(item.status),
          escapeCsv(item.priority),
          escapeCsv(item.severity),
          escapeCsv(item.delivery_status),
          escapeCsv(item.external_ticket_key),
          escapeCsv(item.external_ticket_url),
          escapeCsv(item.module_key),
          escapeCsv(item.page_path),
          escapeCsv(item.created_by),
          escapeCsv(item.user_question),
        ].join(","),
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    downloadRequestBlob(blob, "wiki-linked-tickets.csv");
    s.setSuccessMessage("Export ticket generato.");
  }

  return {
    handleDownloadArtifact,
    handleExportLinkedTicketsCsv,
  };
}
