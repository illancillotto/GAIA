import { useDeferredValue, useEffect, useMemo, useState } from "react";

import {
  downloadWikiRequestArtifact,
  getWikiRequestAssignees,
  getWikiRequestArtifacts,
  getWikiRequestDuplicates,
  getWikiRequestEvents,
  getWikiRequestFamily,
  getWikiRequestLinkedDuplicates,
  getWikiRequests,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { WikiRequest, WikiRequestArtifact, WikiRequestAssignee, WikiRequestDuplicateCandidate, WikiRequestEvent, WikiRequestFamily } from "@/types/api";

import { averageResolutionHours } from "./wiki-requests-format";
import {
  isSupportRequest,
  matchesWikiRequestFilters,
  type DeliveryStatusValue,
  type RequestCategoryFilter,
  type RequestDeliveryFilter,
  type RequestPriorityFilter,
  type RequestSeverityFilter,
  type RequestStatusFilter,
  type RequestTicketFilter,
  type RequestTypeFilter,
} from "./request-filters";

export type WikiRequestsListState = ReturnType<typeof useWikiRequestsListState>;
export type WikiRequestDraftState = ReturnType<typeof useWikiRequestDraftState>;
export type WikiRequestDetailState = ReturnType<typeof useWikiRequestDetailState>;
export type WikiRequestsSelection = ReturnType<typeof useWikiRequestsSelection>;
export type WikiRequestsPageState = ReturnType<typeof useWikiRequestsPageState>;

function replacePreviewUrl(nextUrl: string | null) {
  return function replaceCurrentPreviewUrl(current: string | null): string | null {
    if (current) URL.revokeObjectURL(current);
    return nextUrl;
  };
}

export function useWikiRequestsListState() {
  const [items, setItems] = useState<WikiRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<RequestStatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<RequestCategoryFilter>("all");
  const [requestTypeFilter, setRequestTypeFilter] = useState<RequestTypeFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<RequestPriorityFilter>("all");
  const [severityFilter, setSeverityFilter] = useState<RequestSeverityFilter>("all");
  const [deliveryFilter, setDeliveryFilter] = useState<RequestDeliveryFilter>("all");
  const [ticketFilter, setTicketFilter] = useState<RequestTicketFilter>("all");
  const [query, setQuery] = useState("");

  return {
    items,
    setItems,
    selectedId,
    setSelectedId,
    statusFilter,
    setStatusFilter,
    categoryFilter,
    setCategoryFilter,
    requestTypeFilter,
    setRequestTypeFilter,
    priorityFilter,
    setPriorityFilter,
    severityFilter,
    setSeverityFilter,
    deliveryFilter,
    setDeliveryFilter,
    ticketFilter,
    setTicketFilter,
    query,
    setQuery,
  };
}

export function useWikiRequestDraftState() {
  const [draftStatus, setDraftStatus] = useState<WikiRequest["status"]>("new");
  const [draftPriority, setDraftPriority] = useState<WikiRequest["priority"]>("medium");
  const [draftSeverity, setDraftSeverity] = useState<WikiRequest["severity"]>("medium");
  const [draftAssignedTo, setDraftAssignedTo] = useState("");
  const [draftResolutionMessage, setDraftResolutionMessage] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftExternalTicketKey, setDraftExternalTicketKey] = useState("");
  const [draftExternalTicketUrl, setDraftExternalTicketUrl] = useState("");
  const [draftDeliveryStatus, setDraftDeliveryStatus] = useState<DeliveryStatusValue>("discovery");
  const [draftDeliveryNotes, setDraftDeliveryNotes] = useState("");

  return {
    draftStatus,
    setDraftStatus,
    draftPriority,
    setDraftPriority,
    draftSeverity,
    setDraftSeverity,
    draftAssignedTo,
    setDraftAssignedTo,
    draftResolutionMessage,
    setDraftResolutionMessage,
    draftNotes,
    setDraftNotes,
    draftExternalTicketKey,
    setDraftExternalTicketKey,
    draftExternalTicketUrl,
    setDraftExternalTicketUrl,
    draftDeliveryStatus,
    setDraftDeliveryStatus,
    draftDeliveryNotes,
    setDraftDeliveryNotes,
  };
}

export function useWikiRequestDetailState() {
  const [assignees, setAssignees] = useState<WikiRequestAssignee[]>([]);
  const [timeline, setTimeline] = useState<WikiRequestEvent[]>([]);
  const [artifacts, setArtifacts] = useState<WikiRequestArtifact[]>([]);
  const [duplicates, setDuplicates] = useState<WikiRequestDuplicateCandidate[]>([]);
  const [family, setFamily] = useState<WikiRequestFamily | null>(null);
  const [linkedDuplicates, setLinkedDuplicates] = useState<WikiRequestDuplicateCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [artifactsLoading, setArtifactsLoading] = useState(false);
  const [duplicatesLoading, setDuplicatesLoading] = useState(false);
  const [linkedDuplicatesLoading, setLinkedDuplicatesLoading] = useState(false);
  const [markingDuplicateId, setMarkingDuplicateId] = useState<string | null>(null);
  const [promotingCanonicalId, setPromotingCanonicalId] = useState<string | null>(null);
  const [unlinkingDuplicateId, setUnlinkingDuplicateId] = useState<string | null>(null);
  const [downloadingArtifactId, setDownloadingArtifactId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [screenshotPreviewUrl, setScreenshotPreviewUrl] = useState<string | null>(null);

  return {
    assignees,
    setAssignees,
    timeline,
    setTimeline,
    artifacts,
    setArtifacts,
    duplicates,
    setDuplicates,
    family,
    setFamily,
    linkedDuplicates,
    setLinkedDuplicates,
    loading,
    setLoading,
    saving,
    setSaving,
    timelineLoading,
    setTimelineLoading,
    artifactsLoading,
    setArtifactsLoading,
    duplicatesLoading,
    setDuplicatesLoading,
    linkedDuplicatesLoading,
    setLinkedDuplicatesLoading,
    markingDuplicateId,
    setMarkingDuplicateId,
    promotingCanonicalId,
    setPromotingCanonicalId,
    unlinkingDuplicateId,
    setUnlinkingDuplicateId,
    downloadingArtifactId,
    setDownloadingArtifactId,
    error,
    setError,
    successMessage,
    setSuccessMessage,
    screenshotPreviewUrl,
    setScreenshotPreviewUrl,
  };
}

// I setter arrivano da useWikiRequestsListState e useWikiRequestDetailState: sono restituiti da useState e stabili,
// per questo compaiono nelle deps del caricamento dopo la dep dell originale.
export function useWikiRequestsSelection(
  supportOnly: boolean,
  initialRequestId: string | null,
  {
    items,
    setItems,
    selectedId,
    setSelectedId,
    statusFilter,
    categoryFilter,
    requestTypeFilter,
    priorityFilter,
    severityFilter,
    deliveryFilter,
    ticketFilter,
    query,
  }: WikiRequestsListState,
  {
    setAssignees,
    setLoading,
    setError,
  }: WikiRequestDetailState,
) {
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  useEffect(() => {
    async function loadRequests() {
      const token = getStoredAccessToken();
      if (!token) {
        setError("Sessione non disponibile.");
        setItems([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const [requestsResponse, assigneesResponse] = await Promise.all([
          getWikiRequests(token),
          getWikiRequestAssignees(token),
        ]);
        setItems(requestsResponse);
        setAssignees(assigneesResponse);
        setSelectedId((current) => current ?? initialRequestId ?? requestsResponse[0]?.id ?? null);
        setError(null);
      } catch (loadError) {
        setItems([]);
        setAssignees([]);
        setSelectedId(null);
        setError(errorMessageOr(loadError, "Errore caricamento richieste Wiki"));
      } finally {
        setLoading(false);
      }
    }

    void loadRequests();
  }, [initialRequestId, setError, setItems, setLoading, setAssignees, setSelectedId]);

  const filteredItems = useMemo(() => {
    const filters = {
      supportOnly,
      status: statusFilter,
      category: categoryFilter,
      requestType: requestTypeFilter,
      priority: priorityFilter,
      severity: severityFilter,
      delivery: deliveryFilter,
      ticket: ticketFilter,
    };
    return items.filter((item) => matchesWikiRequestFilters(item, filters, deferredQuery));
  }, [items, supportOnly, statusFilter, categoryFilter, requestTypeFilter, priorityFilter, severityFilter, deliveryFilter, ticketFilter, deferredQuery]);

  const selectedRequest = useMemo(
    () => filteredItems.find((item) => item.id === selectedId) ?? items.find((item) => item.id === selectedId) ?? null,
    [filteredItems, items, selectedId],
  );

  return {
    filteredItems,
    selectedRequest,
  };
}

// setSelectedId, i setter delle bozze e setSuccessMessage sono stabili (useState): estendono le deps dell effect.
export function useWikiRequestDraftSync(
  {
    filteredItems,
    selectedRequest,
  }: WikiRequestsSelection,
  {
    setSelectedId,
  }: WikiRequestsListState,
  {
    setDraftStatus,
    setDraftPriority,
    setDraftSeverity,
    setDraftAssignedTo,
    setDraftResolutionMessage,
    setDraftNotes,
    setDraftExternalTicketKey,
    setDraftExternalTicketUrl,
    setDraftDeliveryStatus,
    setDraftDeliveryNotes,
  }: WikiRequestDraftState,
  {
    setSuccessMessage,
  }: WikiRequestDetailState,
) {
  useEffect(() => {
    if (!selectedRequest) {
      if (filteredItems[0]) {
        setSelectedId(filteredItems[0].id);
      }
      return;
    }
    setDraftStatus(selectedRequest.status);
    setDraftPriority(selectedRequest.priority);
    setDraftSeverity(selectedRequest.severity);
    setDraftAssignedTo(selectedRequest.assigned_to ?? "");
    setDraftResolutionMessage(selectedRequest.resolution_message ?? "");
    setDraftNotes(selectedRequest.admin_notes ?? "");
    setDraftExternalTicketKey(selectedRequest.external_ticket_key ?? "");
    setDraftExternalTicketUrl(selectedRequest.external_ticket_url ?? "");
    setDraftDeliveryStatus((selectedRequest.delivery_status as DeliveryStatusValue | null) ?? "discovery");
    setDraftDeliveryNotes(selectedRequest.delivery_notes ?? "");
    setSuccessMessage(null);
  }, [
    selectedRequest,
    filteredItems,
    setSelectedId,
    setDraftStatus,
    setDraftPriority,
    setDraftSeverity,
    setDraftAssignedTo,
    setDraftResolutionMessage,
    setDraftNotes,
    setDraftExternalTicketKey,
    setDraftExternalTicketUrl,
    setDraftDeliveryStatus,
    setDraftDeliveryNotes,
    setSuccessMessage,
  ]);
}

export function useWikiRequestsSummary(
  supportOnly: boolean,
  {
    items,
  }: WikiRequestsListState,
  {
    filteredItems,
    selectedRequest,
  }: WikiRequestsSelection,
) {
  const scopedItems = useMemo(
    () => (supportOnly ? items.filter((item) => isSupportRequest(item)) : items),
    [items, supportOnly],
  );

  const summary = useMemo(() => {
    return {
      total: scopedItems.length,
      newCount: scopedItems.filter((item) => item.status === "new").length,
      triaged: scopedItems.filter((item) => item.status === "triaged").length,
      planned: scopedItems.filter((item) => item.status === "planned").length,
      urgent: scopedItems.filter((item) => item.priority === "urgent").length,
      resolved: scopedItems.filter((item) => item.status === "resolved").length,
      waitingUser: scopedItems.filter((item) => item.status === "waiting_user").length,
      unassigned: scopedItems.filter((item) => !item.assigned_to).length,
      avgResolution: averageResolutionHours(scopedItems),
    };
  }, [scopedItems]);

  const linkedTicketItems = useMemo(
    () => filteredItems.filter((item) => item.external_ticket_key || item.external_ticket_url),
    [filteredItems],
  );
  const siblingItems = useMemo(
    () => (selectedRequest ? filteredItems.filter((item) => item.id !== selectedRequest.id).slice(0, 6) : []),
    [filteredItems, selectedRequest],
  );

  return {
    summary,
    linkedTicketItems,
    siblingItems,
  };
}

// I setter arrivano da useWikiRequestDetailState (stabili): estendono le deps di timeline e artifact.
export function useWikiRequestActivityLoaders(
  {
    selectedRequest,
  }: WikiRequestsSelection,
  {
    setTimeline,
    setTimelineLoading,
    setArtifacts,
    setArtifactsLoading,
    screenshotPreviewUrl,
    setScreenshotPreviewUrl,
  }: WikiRequestDetailState,
) {
  useEffect(() => {
    return () => {
      if (screenshotPreviewUrl) {
        URL.revokeObjectURL(screenshotPreviewUrl);
      }
    };
  }, [screenshotPreviewUrl]);

  useEffect(() => {
    async function loadTimeline() {
      if (!selectedRequest) {
        setTimeline([]);
        return;
      }
      const token = getStoredAccessToken();
      if (!token) {
        setTimeline([]);
        return;
      }
      setTimelineLoading(true);
      try {
        const items = await getWikiRequestEvents(token, selectedRequest.id);
        setTimeline(items);
      } catch {
        setTimeline([]);
      } finally {
        setTimelineLoading(false);
      }
    }
    void loadTimeline();
  }, [selectedRequest, setTimeline, setTimelineLoading]);

  useEffect(() => {
    async function loadArtifacts() {
      if (!selectedRequest) {
        setArtifacts([]);
        setScreenshotPreviewUrl(replacePreviewUrl(null));
        return;
      }
      const token = getStoredAccessToken();
      if (!token) {
        setArtifacts([]);
        return;
      }
      setArtifactsLoading(true);
      try {
        const items = await getWikiRequestArtifacts(token, selectedRequest.id);
        setArtifacts(items);
        const screenshotArtifact = items.find((item) => item.artifact_type === "screenshot");
        if (screenshotArtifact) {
          const blob = await downloadWikiRequestArtifact(token, selectedRequest.id, screenshotArtifact.id);
          const previewUrl = URL.createObjectURL(blob);
          setScreenshotPreviewUrl(replacePreviewUrl(previewUrl));
        } else {
          setScreenshotPreviewUrl(replacePreviewUrl(null));
        }
      } catch {
        setArtifacts([]);
        setScreenshotPreviewUrl(replacePreviewUrl(null));
      } finally {
        setArtifactsLoading(false);
      }
    }
    void loadArtifacts();
  }, [selectedRequest, setArtifacts, setScreenshotPreviewUrl, setArtifactsLoading]);
}

// I setter arrivano da useWikiRequestDetailState (stabili): estendono le deps dei due caricamenti.
export function useWikiRequestDuplicateLoaders(
  {
    selectedRequest,
  }: WikiRequestsSelection,
  {
    setDuplicates,
    setDuplicatesLoading,
    setFamily,
    setLinkedDuplicates,
    setLinkedDuplicatesLoading,
  }: WikiRequestDetailState,
) {
  useEffect(() => {
    async function loadDuplicates() {
      if (!selectedRequest) {
        setDuplicates([]);
        return;
      }
      const token = getStoredAccessToken();
      if (!token) {
        setDuplicates([]);
        return;
      }
      setDuplicatesLoading(true);
      try {
        const items = await getWikiRequestDuplicates(token, selectedRequest.id);
        setDuplicates(items);
      } catch {
        setDuplicates([]);
      } finally {
        setDuplicatesLoading(false);
      }
    }
    void loadDuplicates();
  }, [selectedRequest, setDuplicates, setDuplicatesLoading]);

  useEffect(() => {
    async function loadLinkedDuplicates() {
      if (!selectedRequest) {
        setFamily(null);
        setLinkedDuplicates([]);
        return;
      }
      const token = getStoredAccessToken();
      if (!token) {
        setLinkedDuplicates([]);
        return;
      }
      setLinkedDuplicatesLoading(true);
      try {
        const [familyResponse, items] = await Promise.all([
          getWikiRequestFamily(token, selectedRequest.id),
          getWikiRequestLinkedDuplicates(token, selectedRequest.id),
        ]);
        setFamily(familyResponse);
        setLinkedDuplicates(items);
      } catch {
        setFamily(null);
        setLinkedDuplicates([]);
      } finally {
        setLinkedDuplicatesLoading(false);
      }
    }
    void loadLinkedDuplicates();
  }, [selectedRequest, setFamily, setLinkedDuplicates, setLinkedDuplicatesLoading]);
}

export function useWikiRequestsPageState(supportOnly: boolean, initialRequestId: string | null) {
  const list = useWikiRequestsListState();
  const drafts = useWikiRequestDraftState();
  const detail = useWikiRequestDetailState();
  const selection = useWikiRequestsSelection(supportOnly, initialRequestId, list, detail);
  useWikiRequestDraftSync(selection, list, drafts, detail);
  const summary = useWikiRequestsSummary(supportOnly, list, selection);
  useWikiRequestActivityLoaders(selection, detail);
  useWikiRequestDuplicateLoaders(selection, detail);

  return {
    ...list,
    ...drafts,
    ...detail,
    ...selection,
    ...summary,
  };
}
