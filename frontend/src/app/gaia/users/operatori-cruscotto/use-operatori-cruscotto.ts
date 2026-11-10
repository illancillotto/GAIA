import { useDeferredValue, useEffect, useMemo, useState } from "react";

import {
  getCurrentUser,
  getPresenzeCollaboratorSummary,
  listAllApplicationUsers,
  listAllPresenzeCollaborators,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type {
  ApplicationUser,
  CurrentUser,
  NetworkDevice,
  PresenzeCollaborator,
  PresenzeDailyRecord,
  PresenzeEventSummary,
} from "@/types/api";
import { getOperatorDetail } from "@/features/operazioni/api/client";

import {
  buildHealthRows,
  canAccessModule,
  currentMonthBounds,
  displayOperatorName,
  hasPresenzeAnomaly,
  listAllNetworkDevices,
  listAllOperators,
  listAllPresenzeRecordsForCollaborator,
  type OperatorListItem,
  type SelectedOperatorBundle,
} from "./operatori-cruscotto-format";

export type OperatorCruscottoState = ReturnType<typeof useOperatorCruscottoState>;
export type OperatorHealthRows = ReturnType<typeof useOperatorHealthRows>;
export type OperatorFilteredRows = ReturnType<typeof useOperatorFilteredRows>;
export type SelectedOperatorMetrics = ReturnType<typeof useSelectedOperatorMetrics>;
export type SelectedOperatorTimeline = ReturnType<typeof useSelectedOperatorTimeline>;
export type SelectedOperatorNetworkPeers = ReturnType<typeof useSelectedOperatorNetworkPeers>;

export function useOperatorCruscottoState() {
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [operators, setOperators] = useState<OperatorListItem[]>([]);
  const [users, setUsers] = useState<ApplicationUser[]>([]);
  const [collaborators, setCollaborators] = useState<PresenzeCollaborator[]>([]);
  const [devices, setDevices] = useState<NetworkDevice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "anomalies" | "with_network" | "with_presenze">("all");
  const [selectedOperatorId, setSelectedOperatorId] = useState<string | null>(null);
  const [selectedBundle, setSelectedBundle] = useState<SelectedOperatorBundle | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const deferredSearch = useDeferredValue(search.trim().toLowerCase());
  const monthBounds = useMemo(() => currentMonthBounds(), []);
  const gaiaAccessEnabled = currentUser ? canAccessModule(currentUser, "accessi") : false;
  const presenzeAccessEnabled = currentUser ? canAccessModule(currentUser, "presenze") : false;
  const networkAccessEnabled = currentUser ? canAccessModule(currentUser, "rete") : false;

  return {
    token,
    setToken,
    currentUser,
    setCurrentUser,
    operators,
    setOperators,
    users,
    setUsers,
    collaborators,
    setCollaborators,
    devices,
    setDevices,
    isLoading,
    setIsLoading,
    loadError,
    setLoadError,
    search,
    setSearch,
    scope,
    setScope,
    selectedOperatorId,
    setSelectedOperatorId,
    selectedBundle,
    setSelectedBundle,
    detailLoading,
    setDetailLoading,
    detailError,
    setDetailError,
    deferredSearch,
    monthBounds,
    gaiaAccessEnabled,
    presenzeAccessEnabled,
    networkAccessEnabled,
  };
}

// I setter arrivano da useOperatorCruscottoState: sono restituiti da useState e stabili, per questo compaiono
// nelle deps dei due effect dopo le deps dell originale.
export function useOperatorCruscottoBaseLoad({
  token,
  setToken,
  setCurrentUser,
  setOperators,
  setUsers,
  setCollaborators,
  setDevices,
  setIsLoading,
  setLoadError,
  setSelectedOperatorId,
}: OperatorCruscottoState) {
  useEffect(() => {
    const accessToken = getStoredAccessToken();
    if (!accessToken) {
      setLoadError("Sessione non disponibile.");
      setIsLoading(false);
      return;
    }
    setToken(accessToken);
  }, [setLoadError, setIsLoading, setToken]);

  useEffect(() => {
    let cancelled = false;

    async function loadBase() {
      if (!token) {
        return;
      }
      setIsLoading(true);
      try {
        const sessionUser = await getCurrentUser(token);
        if (cancelled) return;
        setCurrentUser(sessionUser);

        const [nextOperators, nextUsers, nextCollaborators, nextDevices] = await Promise.all([
          listAllOperators(),
          canAccessModule(sessionUser, "accessi") ? listAllApplicationUsers(token) : [],
          canAccessModule(sessionUser, "presenze") ? listAllPresenzeCollaborators(token) : [],
          canAccessModule(sessionUser, "rete") ? listAllNetworkDevices(token) : [],
        ]);
        if (cancelled) return;

        setOperators(nextOperators);
        setUsers(nextUsers);
        setCollaborators(nextCollaborators);
        setDevices(nextDevices);
        setSelectedOperatorId((current) => current ?? nextOperators[0]?.id ?? null);
        setLoadError(null);
      } catch (error) {
        if (!cancelled) {
          setLoadError(errorMessageOr(error, "Errore caricamento cruscotto operatori"));
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadBase();
    return () => {
      cancelled = true;
    };
  }, [token, setIsLoading, setCurrentUser, setOperators, setUsers, setCollaborators, setDevices, setSelectedOperatorId, setLoadError]);
}

export function useOperatorHealthRows({
  operators,
  users,
  collaborators,
  devices,
}: OperatorCruscottoState) {
  const gaiaUserMap = useMemo(() => new Map(users.map((item) => [item.id, item])), [users]);
  const collaboratorByUserId = useMemo(
    () =>
      new Map(
        collaborators
          .filter((item) => item.application_user_id != null)
          .map((item) => [item.application_user_id as number, item]),
      ),
    [collaborators],
  );
  const devicesByUserId = useMemo(() => {
    const next = new Map<number, NetworkDevice[]>();
    devices.forEach((device) => {
      if (device.assigned_user_id == null) return;
      const bucket = next.get(device.assigned_user_id) ?? [];
      bucket.push(device);
      next.set(device.assigned_user_id, bucket);
    });
    return next;
  }, [devices]);

  const healthRows = useMemo(
    () => buildHealthRows(operators, gaiaUserMap, collaboratorByUserId, devicesByUserId),
    [collaboratorByUserId, devicesByUserId, gaiaUserMap, operators],
  );

  return {
    gaiaUserMap,
    collaboratorByUserId,
    devicesByUserId,
    healthRows,
  };
}

// Setter stabile da useOperatorCruscottoState accodato alle deps originali dell effect.
export function useOperatorFilteredRows(
  {
    deferredSearch,
    scope,
    selectedOperatorId,
    setSelectedOperatorId,
  }: OperatorCruscottoState,
  {
    healthRows,
  }: OperatorHealthRows,
) {
  const filteredRows = useMemo(() => {
    return healthRows
      .filter((row) => {
        if (scope === "anomalies" && row.anomalyScore === 0) return false;
        if (scope === "with_network" && row.devices.length === 0) return false;
        if (scope === "with_presenze" && !row.collaborator) return false;
        if (!deferredSearch) return true;
        const haystack = [
          displayOperatorName(row.operator),
          row.operator.username,
          row.operator.email,
          row.operator.tax,
          row.gaiaUser?.username,
          row.gaiaUser?.full_name,
          row.collaborator?.employee_code,
          row.collaborator?.name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(deferredSearch);
      })
      .sort((a, b) => b.anomalyScore - a.anomalyScore || displayOperatorName(a.operator).localeCompare(displayOperatorName(b.operator), "it"));
  }, [deferredSearch, healthRows, scope]);

  useEffect(() => {
    if (!filteredRows.length) {
      setSelectedOperatorId(null);
      return;
    }
    if (!selectedOperatorId || !filteredRows.some((row) => row.operator.id === selectedOperatorId)) {
      setSelectedOperatorId(filteredRows[0].operator.id);
    }
  }, [filteredRows, selectedOperatorId, setSelectedOperatorId]);

  return {
    filteredRows,
  };
}

// Setter stabili da useOperatorCruscottoState accodati alle deps originali dell effect; le mappe arrivano con il prefisso rows.
export function useSelectedOperatorBundle(
  {
    token,
    selectedOperatorId,
    presenzeAccessEnabled,
    monthBounds,
    setSelectedBundle,
    setDetailLoading,
    setDetailError,
  }: OperatorCruscottoState,
  rows: OperatorHealthRows,
) {
  useEffect(() => {
    if (!selectedOperatorId || !token) {
      setSelectedBundle(null);
      return;
    }

    const authToken = token;
    const operatorId = selectedOperatorId;
    let cancelled = false;

    async function loadSelected() {
      setDetailLoading(true);
      try {
        const detail = await getOperatorDetail(operatorId);
        if (cancelled) return;

        // Le tre mappe non hanno mai chiavi null/undefined: per un operatore non collegato get() restituisce undefined.
        const gaiaUserId = detail.operator.gaia_user_id as number;
        const collaborator = rows.collaboratorByUserId.get(gaiaUserId) ?? null;
        const gaiaUser = rows.gaiaUserMap.get(gaiaUserId) ?? null;
        const assignedDevices = rows.devicesByUserId.get(gaiaUserId) ?? [];

        let presenzeSummary: PresenzeEventSummary[] = [];
        let presenzeRecords: PresenzeDailyRecord[] = [];

        if (collaborator && presenzeAccessEnabled) {
          const collaboratorId = collaborator.id;
          const [summaryResponse, recordsResponse] = await Promise.all([
            getPresenzeCollaboratorSummary(authToken, collaboratorId, monthBounds.start, monthBounds.end),
            listAllPresenzeRecordsForCollaborator(authToken, collaboratorId, monthBounds.start, monthBounds.end),
          ]);
          if (cancelled) return;
          presenzeSummary = summaryResponse.items;
          presenzeRecords = recordsResponse;
        }

        setSelectedBundle({
          detail,
          collaborator,
          presenzeSummary,
          presenzeRecords,
          gaiaUser,
          devices: assignedDevices,
        });
        setDetailError(null);
      } catch (error) {
        if (!cancelled) {
          setDetailError(errorMessageOr(error, "Errore caricamento dettaglio operatore"));
        }
      } finally {
        if (!cancelled) {
          setDetailLoading(false);
        }
      }
    }

    void loadSelected();
    return () => {
      cancelled = true;
    };
  }, [
    rows.collaboratorByUserId,
    rows.devicesByUserId,
    rows.gaiaUserMap,
    rows.healthRows,
    presenzeAccessEnabled,
    monthBounds.end,
    monthBounds.start,
    selectedOperatorId,
    token,
    setSelectedBundle,
    setDetailLoading,
    setDetailError,
  ]);
}

export function useSelectedOperatorMetrics(
  {
    selectedOperatorId,
    selectedBundle,
  }: OperatorCruscottoState,
  {
    healthRows,
  }: OperatorHealthRows,
) {
  const selectedRow = useMemo(
    () => healthRows.find((row) => row.operator.id === selectedOperatorId) ?? null,
    [healthRows, selectedOperatorId],
  );

  const selectedPresenzeAnomalies = useMemo(
    () => selectedBundle?.presenzeRecords.filter(hasPresenzeAnomaly) ?? [],
    [selectedBundle],
  );
  const selectedBlockedEvents = useMemo(
    () => selectedBundle?.devices.reduce((sum, item) => sum + (item.traffic_summary?.blocked_events ?? 0), 0) ?? 0,
    [selectedBundle],
  );
  const selectedAllowedEvents = useMemo(
    () => selectedBundle?.devices.reduce((sum, item) => sum + (item.traffic_summary?.allowed_events ?? 0), 0) ?? 0,
    [selectedBundle],
  );
  const selectedBytes = useMemo(
    () => selectedBundle?.devices.reduce((sum, item) => sum + (item.traffic_summary?.bytes_in ?? 0) + (item.traffic_summary?.bytes_out ?? 0), 0) ?? 0,
    [selectedBundle],
  );

  return {
    selectedRow,
    selectedPresenzeAnomalies,
    selectedBlockedEvents,
    selectedAllowedEvents,
    selectedBytes,
  };
}

export function useSelectedOperatorTimeline(
  {
    selectedBundle,
  }: OperatorCruscottoState,
  {
    selectedRow,
  }: SelectedOperatorMetrics,
) {
  const timelineRows = useMemo(() => {
    if (!selectedBundle || !selectedRow) return [];
    const latestNetworkEvent = [...selectedBundle.devices]
      .flatMap((device) => device.traffic_summary?.recent_events ?? [])
      .sort((a, b) => new Date(b.observed_at).getTime() - new Date(a.observed_at).getTime())[0];
    // Un value assente (null o undefined) o vuoto viene scartato dal filter: non serve normalizzarlo a null.
    const items = [
      {
        label: "Ultimo login GAIA",
        value: selectedBundle.gaiaUser?.last_login_at,
        meta: selectedBundle.gaiaUser?.last_login_ip ? `IP ${selectedBundle.gaiaUser.last_login_ip}` : "Nessun login registrato",
      },
      {
        label: "Ultima presenza giornaliere",
        value: selectedBundle.collaborator?.last_seen_at,
        meta: selectedBundle.collaborator?.employee_code ? `Matricola ${selectedBundle.collaborator.employee_code}` : "Nessun mapping giornaliere",
      },
      {
        label: "Ultimo rifornimento",
        value: selectedBundle.detail.recent_fuel_logs[0]?.fueled_at,
        meta: selectedBundle.detail.recent_fuel_logs[0]?.vehicle_label ?? "Nessun rifornimento",
      },
      {
        label: "Ultima sessione mezzo",
        value: selectedBundle.detail.recent_usage_sessions[0]?.started_at,
        meta: selectedBundle.detail.recent_usage_sessions[0]?.vehicle_label ?? "Nessuna sessione mezzo",
      },
      {
        label: "Ultimo evento rete",
        value: latestNetworkEvent?.observed_at,
        meta: latestNetworkEvent?.peer_label ?? "Nessun evento rete",
      },
    ]
      .filter((item) => item.value)
      .sort((a, b) => new Date(String(b.value)).getTime() - new Date(String(a.value)).getTime());

    return items;
  }, [selectedBundle, selectedRow]);

  return {
    timelineRows,
  };
}

export function useSelectedOperatorNetworkPeers({
  selectedBundle,
}: OperatorCruscottoState) {
  const topNetworkPeers = useMemo(() => {
    const aggregated = new Map<string, { label: string; count: number; bytes: number }>();
    (selectedBundle?.devices ?? []).forEach((device) => {
      device.traffic_summary?.top_peers.forEach((peer) => {
        const key = peer.label || peer.ip_address;
        const current = aggregated.get(key) ?? { label: key, count: 0, bytes: 0 };
        current.count += peer.events_count;
        current.bytes += peer.bytes_in + peer.bytes_out;
        aggregated.set(key, current);
      });
    });
    return [...aggregated.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  }, [selectedBundle]);

  return {
    topNetworkPeers,
  };
}

export function useOperatorQuickMetrics({
  healthRows,
}: OperatorHealthRows) {
  const quickMetrics = useMemo(() => {
    const anomalyOperators = healthRows.filter((row) => row.anomalyScore > 0).length;
    const mappedGaiaOperators = healthRows.filter((row) => row.operator.gaia_user_id != null).length;
    const mappedPresenzeOperators = healthRows.filter((row) => row.collaborator != null).length;
    const networkedOperators = healthRows.filter((row) => row.devices.length > 0).length;
    return { anomalyOperators, mappedGaiaOperators, mappedPresenzeOperators, networkedOperators };
  }, [healthRows]);

  return quickMetrics;
}
