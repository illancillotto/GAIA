import { useEffect, useState } from "react";

import { getReportCategories, getReportSeverities, getTeams, getVehicles } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

import { asLookupItems, type LookupItem } from "./lookup-select";

export function useNuovaSegnalazioneForm() {
  const [categories, setCategories] = useState<LookupItem[]>([]);
  const [severities, setSeverities] = useState<LookupItem[]>([]);
  const [teams, setTeams] = useState<LookupItem[]>([]);
  const [vehicles, setVehicles] = useState<LookupItem[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [severityId, setSeverityId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isOnline, setIsOnline] = useState(true);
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
    async function loadLookups() {
      try {
        const [categoryData, severityData, teamsData, vehiclesData] = await Promise.all([
          getReportCategories(),
          getReportSeverities(),
          getTeams().catch(() => []),
          getVehicles({ page_size: "100" }).catch(() => ({ items: [] })),
        ]);
        setCategories(asLookupItems(categoryData));
        setSeverities(asLookupItems(severityData));
        setTeams(asLookupItems(teamsData));
        setVehicles(asLookupItems((vehiclesData as { items?: unknown }).items));
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento lookup"));
      }
    }
    void loadLookups();
  }, []);

  return {
    categories,
    severities,
    teams,
    vehicles,
    categoryId,
    setCategoryId,
    severityId,
    setSeverityId,
    teamId,
    setTeamId,
    vehicleId,
    setVehicleId,
    title,
    setTitle,
    description,
    setDescription,
    isOnline,
    isSubmitting,
    setIsSubmitting,
    feedback,
    setFeedback,
    error,
    setError,
  };
}

export type NuovaSegnalazioneFormState = ReturnType<typeof useNuovaSegnalazioneForm>;
