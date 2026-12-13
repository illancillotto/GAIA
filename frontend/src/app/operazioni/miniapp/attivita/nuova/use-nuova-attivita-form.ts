import { useEffect, useMemo, useState } from "react";

import { asLookupItems, type LookupItem } from "@/app/operazioni/miniapp/segnalazioni/nuova/lookup-select";
import { getActivityCatalog, getTeams, getVehicles } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

export type CatalogItem = {
  id: string;
  code: string;
  name: string;
  category: string | null;
  requires_vehicle: boolean;
  requires_note: boolean;
};

export function useNuovaAttivitaForm() {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [teams, setTeams] = useState<LookupItem[]>([]);
  const [vehicles, setVehicles] = useState<LookupItem[]>([]);
  const [activityCatalogId, setActivityCatalogId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [textNote, setTextNote] = useState("");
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
        const [catalogData, teamsData, vehiclesData] = await Promise.all([
          getActivityCatalog(),
          getTeams().catch(() => []),
          getVehicles({ page_size: "100" }).catch(() => ({ items: [] })),
        ]);
        setCatalog(Array.isArray(catalogData) ? (catalogData as CatalogItem[]) : []);
        setTeams(asLookupItems(teamsData));
        setVehicles(asLookupItems((vehiclesData as { items?: unknown }).items));
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento lookup"));
      }
    }
    void loadLookups();
  }, []);

  const selectedCatalog = useMemo(() => catalog.find((item) => item.id === activityCatalogId) ?? null, [activityCatalogId, catalog]);

  return {
    catalog,
    teams,
    vehicles,
    activityCatalogId,
    setActivityCatalogId,
    teamId,
    setTeamId,
    vehicleId,
    setVehicleId,
    textNote,
    setTextNote,
    isOnline,
    isSubmitting,
    setIsSubmitting,
    feedback,
    setFeedback,
    error,
    setError,
    selectedCatalog,
  };
}

export type NuovaAttivitaFormState = ReturnType<typeof useNuovaAttivitaForm>;
