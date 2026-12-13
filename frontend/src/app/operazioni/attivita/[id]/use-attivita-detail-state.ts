import { useCallback, useEffect, useState } from "react";

import { getActivity, getActivityAttachments, getActivityGpsSummary } from "@/features/operazioni/api/client";

export type AttivitaDetailState = ReturnType<typeof useAttivitaDetailState>;

export function useAttivitaDetailState(activityId: string) {
  const [activity, setActivity] = useState<Record<string, unknown> | null>(null);
  const [attachments, setAttachments] = useState<Record<string, unknown>[]>([]);
  const [gpsSummary, setGpsSummary] = useState<Record<string, unknown> | null>(null);
  const [gpsViewer, setGpsViewer] = useState<Record<string, unknown> | null>(null);
  const [gpsViewerOpen, setGpsViewerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewState, setPreviewState] = useState<{ title: string; url: string | null; mimeType: string; textContent?: string | null } | null>(null);

  const loadActivity = useCallback(async () => {
    try {
      const data = await getActivity(activityId);
      const [attachmentsData, gpsData] = await Promise.all([
        getActivityAttachments(activityId).catch(() => []),
        getActivityGpsSummary(activityId).catch(() => null),
      ]);
      setActivity(data);
      setAttachments(Array.isArray(attachmentsData) ? attachmentsData : []);
      setGpsSummary(gpsData && typeof gpsData === "object" ? gpsData : null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore caricamento attività");
    } finally {
      setLoading(false);
    }
  }, [activityId]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  useEffect(() => {
    return () => {
      if (previewState?.url) {
        URL.revokeObjectURL(previewState.url);
      }
    };
  }, [previewState]);

  return {
    activity,
    attachments,
    gpsSummary,
    gpsViewer,
    setGpsViewer,
    gpsViewerOpen,
    setGpsViewerOpen,
    error,
    setError,
    loading,
    previewState,
    setPreviewState,
  };
}
