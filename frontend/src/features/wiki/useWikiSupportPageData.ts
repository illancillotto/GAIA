import { useEffect, useMemo, useState } from "react";
import type { ReadonlyURLSearchParams } from "next/navigation";

import { createWikiRequestWithArtifacts, getMyWikiRequests, getMyWikiRequestsSummary, markWikiRequestViewed, reopenWikiRequest, updateWikiRequestFeedback } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import { captureWikiRequestArtifacts, consumeWikiSupportDraft, trimmedOrNull } from "./request-support";
import type { WikiMyRequestsSummary, WikiRequest, WikiRequestCreateInput } from "@/types/api";

export type SupportIntent = "help_request" | "bug_report" | "feature_request" | "access_issue" | "data_issue" | "other_request";

export const REQUEST_TYPE_OPTIONS: Array<{
  value: SupportIntent;
  label: string;
  category: "support_request" | "bug_report" | "feature_request" | "question";
  hint: string;
}> = [
  { value: "help_request", label: "Supporto operativo", category: "support_request", hint: "Ti serve una mano per capire o completare un flusso." },
  { value: "bug_report", label: "Problema / anomalia", category: "bug_report", hint: "Qualcosa non funziona come dovrebbe o si rompe." },
  { value: "feature_request", label: "Nuova funzionalità", category: "feature_request", hint: "Stai proponendo un miglioramento o una nuova capacità." },
  { value: "access_issue", label: "Problema di accesso", category: "support_request", hint: "Non riesci ad accedere o a usare correttamente permessi e profili." },
  { value: "data_issue", label: "Problema dati", category: "support_request", hint: "I dati sono assenti, incoerenti o non aggiornati." },
  { value: "other_request", label: "Altro", category: "question", hint: "Caso trasversale che non rientra bene nelle altre categorie." },
];

export const SEVERITY_OPTIONS = [
  { value: "low", label: "Bassa" },
  { value: "medium", label: "Media" },
  { value: "high", label: "Alta" },
  { value: "critical", label: "Critica" },
] as const;

export const IMPACT_OPTIONS = [
  { value: "single_user", label: "Solo me" },
  { value: "team", label: "Il mio team" },
  { value: "office", label: "Intero ufficio" },
  { value: "global", label: "Tutto GAIA" },
] as const;

const CLOSED_REQUEST_STATUSES: ReadonlySet<WikiRequest["status"]> = new Set(["resolved", "duplicate", "rejected"]);

export const REOPENABLE_REQUEST_STATUSES: ReadonlySet<WikiRequest["status"]> = new Set([...CLOSED_REQUEST_STATUSES, "planned"]);

function replaceUpdatedRequest(current: WikiRequest[], updated: WikiRequest): WikiRequest[] {
  return current.map((item) => (item.id === updated.id ? updated : item));
}

export function useWikiSupportFormState() {
  const [requestType, setRequestType] = useState<SupportIntent>("help_request");
  const [question, setQuestion] = useState("");
  const [agentResponse, setAgentResponse] = useState("");
  const [moduleKey, setModuleKey] = useState("");
  const [pagePath, setPagePath] = useState("");
  const [severity, setSeverity] = useState<(typeof SEVERITY_OPTIONS)[number]["value"]>("medium");
  const [impactScope, setImpactScope] = useState<(typeof IMPACT_OPTIONS)[number]["value"]>("single_user");
  const [contextArticle, setContextArticle] = useState("");
  const [conversationId, setConversationId] = useState("");
  const [desiredOutcome, setDesiredOutcome] = useState("");
  const [observedBehavior, setObservedBehavior] = useState("");
  const [expectedBehavior, setExpectedBehavior] = useState("");

  return {
    requestType,
    setRequestType,
    question,
    setQuestion,
    agentResponse,
    setAgentResponse,
    moduleKey,
    setModuleKey,
    pagePath,
    setPagePath,
    severity,
    setSeverity,
    impactScope,
    setImpactScope,
    contextArticle,
    setContextArticle,
    conversationId,
    setConversationId,
    desiredOutcome,
    setDesiredOutcome,
    observedBehavior,
    setObservedBehavior,
    expectedBehavior,
    setExpectedBehavior,
  };
}

export type WikiSupportFormState = ReturnType<typeof useWikiSupportFormState>;

export function useWikiSupportRequestsState() {
  const [myRequests, setMyRequests] = useState<WikiRequest[]>([]);
  const [summary, setSummary] = useState<WikiMyRequestsSummary | null>(null);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [feedbackRating, setFeedbackRating] = useState<"helpful" | "not_helpful">("helpful");
  const [feedbackNotes, setFeedbackNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopening, setReopening] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return {
    myRequests,
    setMyRequests,
    summary,
    setSummary,
    selectedRequestId,
    setSelectedRequestId,
    feedbackRating,
    setFeedbackRating,
    feedbackNotes,
    setFeedbackNotes,
    saving,
    setSaving,
    feedbackSaving,
    setFeedbackSaving,
    reopenReason,
    setReopenReason,
    reopening,
    setReopening,
    successMessage,
    setSuccessMessage,
    error,
    setError,
  };
}

export type WikiSupportRequestsState = ReturnType<typeof useWikiSupportRequestsState>;

export function useWikiSupportSearchParamsPrefill(
  {
    setRequestType,
    setQuestion,
    setAgentResponse,
    setModuleKey,
    setPagePath,
    setContextArticle,
    setConversationId,
    setDesiredOutcome,
    setObservedBehavior,
    setExpectedBehavior,
  }: WikiSupportFormState,
  searchParams: ReadonlyURLSearchParams,
) {
  useEffect(() => {
    setRequestType((searchParams.get("request_type") as SupportIntent) || (searchParams.get("intent") as SupportIntent) || "help_request");
    setQuestion(searchParams.get("question") ?? "");
    setAgentResponse(searchParams.get("answer") ?? "");
    setModuleKey(searchParams.get("module_key") ?? "");
    setPagePath(searchParams.get("page_path") ?? "");
    setContextArticle(searchParams.get("context_article") ?? "");
    setConversationId(searchParams.get("conversation_id") ?? "");
    setDesiredOutcome(searchParams.get("desired_outcome") ?? "");
    setObservedBehavior(searchParams.get("observed_behavior") ?? "");
    setExpectedBehavior(searchParams.get("expected_behavior") ?? "");
  }, [
    searchParams,
    setRequestType,
    setQuestion,
    setAgentResponse,
    setModuleKey,
    setPagePath,
    setContextArticle,
    setConversationId,
    setDesiredOutcome,
    setObservedBehavior,
    setExpectedBehavior,
  ]);
}

export function useWikiSupportMyRequestsLoad({
  setMyRequests,
  setSummary,
  setSelectedRequestId,
}: WikiSupportRequestsState) {
  useEffect(() => {
    async function loadMyRequests() {
      const token = getStoredAccessToken();
      if (!token) return;
      try {
        const [items, summaryResponse] = await Promise.all([getMyWikiRequests(token), getMyWikiRequestsSummary(token)]);
        setMyRequests(items);
        setSummary(summaryResponse);
        setSelectedRequestId((current) => current ?? items[0]?.id ?? null);
      } catch {
        setMyRequests([]);
        setSummary(null);
      }
    }
    void loadMyRequests();
  }, [setMyRequests, setSummary, setSelectedRequestId]);
}

export function useWikiSupportDerivedState(
  {
    requestType,
    question,
    moduleKey,
    pagePath,
    severity,
    impactScope,
    contextArticle,
    conversationId,
    desiredOutcome,
    observedBehavior,
    expectedBehavior,
  }: WikiSupportFormState,
  {
    myRequests,
    selectedRequestId,
  }: WikiSupportRequestsState,
  searchParams: ReadonlyURLSearchParams,
) {
  const selectedType = useMemo(
    () => REQUEST_TYPE_OPTIONS.find((option) => option.value === requestType) ?? REQUEST_TYPE_OPTIONS[0],
    [requestType],
  );

  const selectedRequest = useMemo(
    () => myRequests.find((item) => item.id === selectedRequestId) ?? myRequests[0] ?? null,
    [myRequests, selectedRequestId],
  );
  const contextSignals = useMemo(
    () => [
      moduleKey ? { label: "Modulo", value: moduleKey } : null,
      pagePath ? { label: "Pagina", value: pagePath } : null,
      conversationId ? { label: "Conversazione", value: conversationId } : null,
      contextArticle ? { label: "Articolo", value: contextArticle } : null,
    ].filter((item): item is { label: string; value: string } => Boolean(item)),
    [contextArticle, conversationId, moduleKey, pagePath],
  );
  const contextCoverage = contextSignals.length + (searchParams.get("draft_id") ? 1 : 0);
  const severityLabel = SEVERITY_OPTIONS.find((option) => option.value === severity)?.label ?? severity;
  const impactLabel = IMPACT_OPTIONS.find((option) => option.value === impactScope)?.label ?? impactScope;
  const requestChecklist = [
    { label: "Domanda o sintesi problema", done: Boolean(question.trim()) },
    { label: "Contesto operativo", done: contextSignals.length > 0 },
    { label: "Dettaglio caso", done: Boolean(observedBehavior.trim() || desiredOutcome.trim() || expectedBehavior.trim()) },
  ];
  const completedChecklist = requestChecklist.filter((item) => item.done).length;

  return {
    selectedType,
    selectedRequest,
    contextSignals,
    contextCoverage,
    severityLabel,
    impactLabel,
    requestChecklist,
    completedChecklist,
  };
}

export type WikiSupportDerivedState = ReturnType<typeof useWikiSupportDerivedState>;

export function useWikiSupportSelectedRequestSync(
  {
    setMyRequests,
    setFeedbackRating,
    setFeedbackNotes,
  }: WikiSupportRequestsState,
  selectedRequest: WikiRequest | null,
) {
  useEffect(() => {
    if (!selectedRequest) {
      setFeedbackRating("helpful");
      setFeedbackNotes("");
      return;
    }
    setFeedbackRating(selectedRequest.user_feedback_rating === "not_helpful" ? "not_helpful" : "helpful");
    setFeedbackNotes(selectedRequest.user_feedback_notes ?? "");
  }, [selectedRequest, setFeedbackRating, setFeedbackNotes]);

  useEffect(() => {
    async function syncViewed() {
      if (!selectedRequest || !selectedRequest.has_unread_update) {
        return;
      }
      const token = getStoredAccessToken();
      if (!token) {
        return;
      }
      try {
        const updated = await markWikiRequestViewed(token, selectedRequest.id);
        setMyRequests((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      } catch {
        // no-op: non bloccare la UI se la marcatura letta fallisce
      }
    }
    void syncViewed();
  }, [selectedRequest?.id, selectedRequest?.has_unread_update, setMyRequests]);
}

export function createWikiSupportSubmitActions(
  form: WikiSupportFormState,
  requests: WikiSupportRequestsState,
  derived: WikiSupportDerivedState,
  searchParams: ReadonlyURLSearchParams,
) {
  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const token = getStoredAccessToken();
    if (!token) {
      requests.setError("Sessione non disponibile.");
      return;
    }
    if (!form.question.trim()) {
      requests.setError("Inserisci la domanda o la segnalazione principale.");
      return;
    }

    requests.setSaving(true);
    requests.setError(null);
    requests.setSuccessMessage(null);
    try {
      const payload: WikiRequestCreateInput = {
        user_question: form.question.trim(),
        agent_response: trimmedOrNull(form.agentResponse),
        category: derived.selectedType.category,
        request_type: form.requestType,
        module_key: trimmedOrNull(form.moduleKey),
        page_path: trimmedOrNull(form.pagePath),
        source_channel: "support_page",
        severity: form.severity,
        impact_scope: form.impactScope,
        conversation_id: trimmedOrNull(form.conversationId),
        context_article: trimmedOrNull(form.contextArticle),
        desired_outcome: trimmedOrNull(form.desiredOutcome),
        observed_behavior: trimmedOrNull(form.observedBehavior),
        expected_behavior: trimmedOrNull(form.expectedBehavior),
      };
      const draftArtifacts = consumeWikiSupportDraft(searchParams.get("draft_id"));
      const fallbackArtifacts = draftArtifacts ?? (await captureWikiRequestArtifacts());
      const created = await createWikiRequestWithArtifacts(token, payload, fallbackArtifacts);
      requests.setMyRequests((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      requests.setSelectedRequestId(created.id);
      requests.setSummary((current) =>
        current
          ? {
              ...current,
              total_requests: current.total_requests + 1,
              open_requests: current.open_requests + 1,
            }
          : current,
      );
      requests.setSuccessMessage("Richiesta registrata correttamente nel supporto Wiki.");
    } catch (submitError) {
      requests.setError(errorMessageOr(submitError, "Errore registrazione supporto Wiki"));
    } finally {
      requests.setSaving(false);
    }
  }

  return {
    handleSubmit,
  };
}

export function createWikiSupportSelectedRequestActions(requests: WikiSupportRequestsState, derived: WikiSupportDerivedState) {
  async function handleFeedbackSubmit(event: React.FormEvent) {
    event.preventDefault();
    // The form bound to this handler is rendered only when selectedRequest is set.
    const request = derived.selectedRequest as WikiRequest;
    const token = getStoredAccessToken();
    if (!token) {
      requests.setError("Sessione non disponibile.");
      return;
    }
    requests.setFeedbackSaving(true);
    requests.setError(null);
    requests.setSuccessMessage(null);
    try {
        const updated = await updateWikiRequestFeedback(token, request.id, {
          rating: requests.feedbackRating,
          notes: requests.feedbackNotes.trim() || null,
        });
      requests.setMyRequests((current) => replaceUpdatedRequest(current, updated));
      requests.setSummary((current) =>
        current
          ? {
              ...current,
              resolved_feedback_pending: Math.max(
                0,
                current.resolved_feedback_pending - (request.user_feedback_submitted_at ? 0 : 1),
              ),
            }
          : current,
      );
      requests.setSuccessMessage("Feedback registrato. Grazie.");
    } catch (submitError) {
      requests.setError(errorMessageOr(submitError, "Errore invio feedback"));
    } finally {
      requests.setFeedbackSaving(false);
    }
  }

  async function handleReopenSubmit(event: React.FormEvent) {
    event.preventDefault();
    // The form bound to this handler is rendered only when selectedRequest is set.
    const request = derived.selectedRequest as WikiRequest;
    const token = getStoredAccessToken();
    if (!token) {
      requests.setError("Sessione non disponibile.");
      return;
    }
    requests.setReopening(true);
    requests.setError(null);
    requests.setSuccessMessage(null);
    try {
      const updated = await reopenWikiRequest(token, request.id, {
        reason: requests.reopenReason.trim() || null,
      });
      requests.setMyRequests((current) => replaceUpdatedRequest(current, updated));
      requests.setSummary((current) =>
        current
          ? {
              ...current,
              open_requests: current.open_requests + (CLOSED_REQUEST_STATUSES.has(request.status) ? 1 : 0),
              unread_updates: Math.max(0, current.unread_updates - (request.has_unread_update ? 1 : 0)),
              resolved_feedback_pending:
                request.status === "resolved" && !request.user_feedback_submitted_at
                  ? Math.max(0, current.resolved_feedback_pending - 1)
                  : current.resolved_feedback_pending,
            }
          : current,
      );
      requests.setReopenReason("");
      requests.setSuccessMessage("Richiesta riaperta correttamente.");
    } catch (submitError) {
      requests.setError(errorMessageOr(submitError, "Errore riapertura richiesta"));
    } finally {
      requests.setReopening(false);
    }
  }

  return {
    handleFeedbackSubmit,
    handleReopenSubmit,
  };
}

export type WikiSupportSelectedRequestActions = ReturnType<typeof createWikiSupportSelectedRequestActions>;
