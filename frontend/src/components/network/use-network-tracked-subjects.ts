"use client";

import { useEffect, useMemo, useState } from "react";

import { createNetworkTrackedSubject, listNetworkTrackedSubjects } from "@/lib/api";
import type { NetworkTrackedSubject, NetworkTrackedSubjectCreateInput } from "@/types/api";

export function useNetworkTrackedSubjects(token: string, windowHours: number, active = true) {
  const [trackedSubjects, setTrackedSubjects] = useState<NetworkTrackedSubject[]>([]);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [trackingBusyKey, setTrackingBusyKey] = useState<string | null>(null);

  useEffect(() => {
    async function loadTrackedSubjects() {
      if (!active) {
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
  }, [active, token, windowHours]);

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
