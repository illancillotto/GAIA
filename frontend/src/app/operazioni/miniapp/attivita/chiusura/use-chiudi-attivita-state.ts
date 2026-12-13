import { useEffect, useState } from "react";

import { getActivities } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

import type { ActivityItem } from "./open-activities-panel";

export function useChiudiAttivitaState(currentUserId: number) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [textNote, setTextNote] = useState("");
  const [submitForReview, setSubmitForReview] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const syncStatus = () => setIsOnline(window.navigator.onLine);
    syncStatus();
    window.addEventListener("online", syncStatus);
    window.addEventListener("offline", syncStatus);
    return () => {
      window.removeEventListener("online", syncStatus);
      window.removeEventListener("offline", syncStatus);
    };
  }, []);

  useEffect(() => {
    async function loadActivities() {
      try {
        const data = await getActivities({ page_size: "50", status: "in_progress", operator_user_id: String(currentUserId) });
        const items = Array.isArray((data as { items?: ActivityItem[] }).items) ? ((data as { items: ActivityItem[] }).items) : [];
        setActivities(items);
        if (items[0]) setSelectedId(items[0].id);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento attività in corso"));
      } finally {
        setIsLoading(false);
      }
    }
    void loadActivities();
  }, [currentUserId]);

  return {
    activities,
    selectedId,
    setSelectedId,
    textNote,
    setTextNote,
    submitForReview,
    setSubmitForReview,
    isOnline,
    isLoading,
    isSubmitting,
    setIsSubmitting,
    feedback,
    setFeedback,
    error,
    setError,
  };
}

export type ChiudiAttivitaState = ReturnType<typeof useChiudiAttivitaState>;
