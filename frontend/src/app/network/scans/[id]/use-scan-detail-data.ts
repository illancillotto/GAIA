import { useEffect, useMemo, useState } from "react";

import { getNetworkScan, getNetworkScanDiff, getNetworkScans } from "@/lib/api";
import type { NetworkScan, NetworkScanDetail, NetworkScanDiff } from "@/types/api";

export function useScanDetailData(token: string, scanId: number) {
  const [scan, setScan] = useState<NetworkScanDetail | null>(null);
  const [scans, setScans] = useState<NetworkScan[]>([]);
  const [comparisonScanId, setComparisonScanId] = useState<number | null>(null);
  const [diff, setDiff] = useState<NetworkScanDiff | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deviceSearch, setDeviceSearch] = useState("");
  const [deviceStatusFilter, setDeviceStatusFilter] = useState<"all" | "online" | "offline">("all");
  const [diffTypeFilter, setDiffTypeFilter] = useState<"all" | "new" | "missing" | "changed">("all");
  const [diffSearch, setDiffSearch] = useState("");

  useEffect(() => {
    async function loadScan() {
      try {
        const [scanResponse, scansResponse] = await Promise.all([getNetworkScan(token, scanId), getNetworkScans(token)]);
        setScan(scanResponse);
        setScans(scansResponse);
        const fallbackComparison = scansResponse.find((item) => item.id !== scanId)?.id ?? null;
        setComparisonScanId((current) => current ?? fallbackComparison);
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Errore nel caricamento snapshot");
      }
    }

    void loadScan();
  }, [scanId, token]);

  useEffect(() => {
    async function loadDiff() {
      if (!comparisonScanId || comparisonScanId === scanId) {
        setDiff(null);
        return;
      }

      try {
        const response = await getNetworkScanDiff(token, comparisonScanId, scanId);
        setDiff(response);
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Errore nel caricamento diff snapshot");
      }
    }

    void loadDiff();
  }, [comparisonScanId, scanId, token]);

  const comparisonCandidates = useMemo(
    () => scans.filter((item) => item.id !== scanId),
    [scanId, scans],
  );

  return {
    scan,
    scans,
    comparisonScanId,
    setComparisonScanId,
    diff,
    loadError,
    deviceSearch,
    setDeviceSearch,
    deviceStatusFilter,
    setDeviceStatusFilter,
    diffTypeFilter,
    setDiffTypeFilter,
    diffSearch,
    setDiffSearch,
    comparisonCandidates,
  };
}

export function useFilteredDiffChanges(
  diff: NetworkScanDiff | null,
  diffSearch: string,
  diffTypeFilter: "all" | "new" | "missing" | "changed",
) {
  const filteredDiffChanges = useMemo(() => {
    if (!diff) {
      return [];
    }

    const normalizedSearch = diffSearch.trim().toLowerCase();

    return diff.changes.filter((change) => {
      const reference = change.after || change.before;
      if (!reference) {
        return false;
      }

      if (diffTypeFilter !== "all" && change.change_type !== diffTypeFilter) {
        return false;
      }

      const haystack = [
        reference.resolved_label,
        reference.display_name,
        reference.hostname,
        reference.ip_address,
        reference.mac_address,
        reference.vendor,
        reference.model_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });
  }, [diff, diffSearch, diffTypeFilter]);

  return filteredDiffChanges;
}

export function useFilteredSnapshotDevices(
  deviceSearch: string,
  deviceStatusFilter: "all" | "online" | "offline",
  scan: NetworkScanDetail | null,
) {
  const filteredSnapshotDevices = useMemo(() => {
    if (!scan) {
      return [];
    }

    const normalizedSearch = deviceSearch.trim().toLowerCase();

    return scan.devices.filter((device) => {
      if (deviceStatusFilter !== "all" && device.status !== deviceStatusFilter) {
        return false;
      }

      const haystack = [
        device.resolved_label,
        device.display_name,
        device.hostname,
        device.ip_address,
        device.mac_address,
        device.vendor,
        device.model_name,
        device.open_ports,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });
  }, [deviceSearch, deviceStatusFilter, scan]);

  return filteredSnapshotDevices;
}
