"use client";

import { useEffect, useMemo, useState } from "react";

import { useAppShellContext } from "@/components/layout/app-shell-context";
import { createNetworkTrackedSubject, listNetworkTrackedSubjects } from "@/lib/api";
import { canAccessNetworkTracking } from "@/lib/network-tracking-access";
import type { NetworkTrackedSubject, NetworkTrackedSubjectCreateInput } from "@/types/api";

export function useNetworkTrackedSubjects(token: string, windowHours: number, active = true) {
  const { currentUser } = useAppShellContext();
  const canTrack = canAccessNetworkTracking(currentUser);
  const [trackedSubjects, setTrackedSubjects] = useState<NetworkTrackedSubject[]>([]);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [trackingBusyKey, setTrackingBusyKey] = useState<string | null>(null);

  useEffect(() => {
    async function loadTrackedSubjects() {
      if (!active || !canTrack) {
        setTrackedSubjects([]);
        setTrackingError(null);
        return;
      }
      try {
        const subjects = await listNetworkTrackedSubjects(token, { windowHours });
        setTrackedSubjects(subjects);
        setTrackingError(null);
      } catch (error) {
        setTrackingError(error instanceof Error ? error.message : "Errore caricamento tracking");
      }
    }

    void loadTrackedSubjects();
  }, [active, canTrack, token, windowHours]);

  const trackedSubjectMap = useMemo(
    () =>
      new Map<string, NetworkTrackedSubject>(
        trackedSubjects
          .filter((subject) => subject.is_active)
          .map((subject) => [`${subject.entity_type}:${subject.normalized_value}`, subject] as const),
      ),
    [trackedSubjects],
  );

  async function handleTrack(key: string, payload: NetworkTrackedSubjectCreateInput) {
    setTrackingBusyKey(key);
    setTrackingError(null);
    try {
      const subject = await createNetworkTrackedSubject(token, payload);
      setTrackedSubjects((current) => [subject, ...current.filter((item) => item.id !== subject.id)]);
    } catch (error) {
      setTrackingError(error instanceof Error ? error.message : "Errore durante l'attivazione del tracking");
    } finally {
      setTrackingBusyKey(null);
    }
  }

  return { trackedSubjectMap, trackingBusyKey, trackingError, handleTrack };
}
