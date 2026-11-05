import { useEffect, useMemo, useState } from "react";

import { getCurrentUser, getUtenzeAnprStatus } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { AnprSubjectStatus, CurrentUser } from "@/types/api";

type AnprStatusCardStateOptions = {
  subjectId: string;
  initialStatus?: AnprSubjectStatus;
  onStatusUpdated?: (status: AnprSubjectStatus) => void;
};

type ToastState = {
  tone: "success" | "danger";
  message: string;
} | null;

export function useAnprStatusCardState({ subjectId, initialStatus, onStatusUpdated }: AnprStatusCardStateOptions) {
  const [status, setStatus] = useState<AnprSubjectStatus | null>(initialStatus ?? null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(!initialStatus);
  const [syncingAlive, setSyncingAlive] = useState(false);
  const [syncingDeathDate, setSyncingDeathDate] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);

  useEffect(() => {
    setStatus(initialStatus ?? null);
  }, [initialStatus]);

  useEffect(() => {
    const currentToken = getStoredAccessToken();
    if (!currentToken) {
      setCurrentUser(null);
      setLoadingStatus(false);
      return;
    }
    const token = currentToken;

    async function loadStatus() {
      try {
        const [user, nextStatus] = await Promise.all([
          getCurrentUser(token),
          getUtenzeAnprStatus(token, subjectId),
        ]);
        setCurrentUser(user);
        setStatus(nextStatus);
        onStatusUpdated?.(nextStatus);
      } catch {
        try {
          const user = await getCurrentUser(token);
          setCurrentUser(user);
        } catch {
          setCurrentUser(null);
        }
      } finally {
        setLoadingStatus(false);
      }
    }

    void loadStatus();
  }, [onStatusUpdated, subjectId]);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timeoutId = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  const canSync = useMemo(() => {
    return currentUser?.role === "admin" || currentUser?.role === "reviewer" || currentUser?.role === "super_admin";
  }, [currentUser]);

  return {
    status,
    setStatus,
    loadingStatus,
    syncingAlive,
    setSyncingAlive,
    syncingDeathDate,
    setSyncingDeathDate,
    toast,
    setToast,
    canSync,
  };
}
