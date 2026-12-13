import { useCallback, useEffect, useState } from "react";

import { getCase, getCaseAttachments, getCaseEvents } from "@/features/operazioni/api/client";

export type PraticaDetailState = ReturnType<typeof usePraticaDetailState>;

export function usePraticaDetailState(caseId: string) {
  const [caseData, setCaseData] = useState<Record<string, unknown> | null>(null);
  const [events, setEvents] = useState<Record<string, unknown>[]>([]);
  const [attachments, setAttachments] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionNote, setActionNote] = useState("");
  const [previewState, setPreviewState] = useState<{ title: string; url: string | null; mimeType: string; textContent?: string | null } | null>(null);

  const loadCase = useCallback(async () => {
    try {
      const [data, eventsData, attachmentsData] = await Promise.all([
        getCase(caseId),
        getCaseEvents(caseId).catch(() => []),
        getCaseAttachments(caseId).catch(() => []),
      ]);
      setCaseData(data);
      setEvents(Array.isArray(eventsData) ? eventsData : []);
      setAttachments(Array.isArray(attachmentsData) ? attachmentsData : []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore caricamento pratica");
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void loadCase();
  }, [loadCase]);

  useEffect(() => {
    return () => {
      if (previewState?.url) {
        URL.revokeObjectURL(previewState.url);
      }
    };
  }, [previewState]);

  return {
    caseData,
    events,
    attachments,
    error,
    setError,
    loading,
    isSubmitting,
    setIsSubmitting,
    actionNote,
    setActionNote,
    previewState,
    setPreviewState,
    loadCase,
  };
}
