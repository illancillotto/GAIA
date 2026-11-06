"use client";

import type { ReadonlyURLSearchParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import {
  getNetworkAlerts,
  getNetworkDashboard,
  getNetworkDevices,
  getNetworkFirewallLogCoverage,
  getNetworkFirewalls,
  triggerNetworkScan,
} from "@/lib/api";
import type { NetworkAlert, NetworkDashboardSummary, NetworkDevice, NetworkFirewallLogCoverageSummary } from "@/types/api";

const emptySummary: NetworkDashboardSummary = {
  total_devices: 0,
  online_devices: 0,
  offline_devices: 0,
  open_alerts: 0,
  firewalls_online: 0,
  scans_last_24h: 0,
  floor_plans: 0,
  latest_scan_at: null,
};

export type DashboardLifecycleFilter = "all" | "active" | "retired";
export type DashboardAssignmentFilter = "all" | "assigned" | "unassigned";

export type NetworkDashboardData = ReturnType<typeof useNetworkDashboardData>;
export type NetworkDashboardFilters = ReturnType<typeof useNetworkDashboardFilters>;
export type NetworkDashboardDeviceMatcher = ReturnType<typeof createNetworkDashboardDeviceMatcher>;
export type NetworkDashboardActions = ReturnType<typeof createNetworkDashboardActions>;

type DashboardRouter = ReturnType<typeof useRouter>;

function setOrDeleteSearchParam(params: URLSearchParams, key: string, value: string, emptyValue: string) {
  if (value !== emptyValue) {
    params.set(key, value);
  } else {
    params.delete(key);
  }
}

export function useNetworkDashboardData() {
  const [summary, setSummary] = useState<NetworkDashboardSummary>(emptySummary);
  const [recentDevices, setRecentDevices] = useState<NetworkDevice[]>([]);
  const [onlineDevices, setOnlineDevices] = useState<NetworkDevice[]>([]);
  const [alerts, setAlerts] = useState<NetworkAlert[]>([]);
  const [firewallLogCoverage, setFirewallLogCoverage] = useState<NetworkFirewallLogCoverageSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isTriggeringScan, setIsTriggeringScan] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null);

  return {
    summary,
    setSummary,
    recentDevices,
    setRecentDevices,
    onlineDevices,
    setOnlineDevices,
    alerts,
    setAlerts,
    firewallLogCoverage,
    setFirewallLogCoverage,
    isLoading,
    setIsLoading,
    isTriggeringScan,
    setIsTriggeringScan,
    loadError,
    setLoadError,
    selectedDeviceId,
    setSelectedDeviceId,
  };
}

export function useNetworkDashboardFilters(searchParams: ReadonlyURLSearchParams) {
  const [onlineFilter, setOnlineFilter] = useState(searchParams.get("online") ?? "");
  const [recentFilter, setRecentFilter] = useState(searchParams.get("recent") ?? "");
  const [alertFilter, setAlertFilter] = useState(searchParams.get("alerts") ?? "");
  const [lifecycleFilter, setLifecycleFilter] = useState<DashboardLifecycleFilter>(() => {
    const initialValue = searchParams.get("lifecycle");
    if (initialValue === "active" || initialValue === "retired") {
      return initialValue;
    }
    return "all";
  });
  const [assignmentFilter, setAssignmentFilter] = useState<DashboardAssignmentFilter>(() => {
    const initialValue = searchParams.get("assignment");
    if (initialValue === "assigned" || initialValue === "unassigned") {
      return initialValue;
    }
    return "all";
  });

  return {
    onlineFilter,
    setOnlineFilter,
    recentFilter,
    setRecentFilter,
    alertFilter,
    setAlertFilter,
    lifecycleFilter,
    setLifecycleFilter,
    assignmentFilter,
    setAssignmentFilter,
  };
}

export function createNetworkDashboardDeviceMatcher({ lifecycleFilter, assignmentFilter }: NetworkDashboardFilters) {
  function matchesDashboardDeviceFilters(device: NetworkDevice) {
    if (lifecycleFilter === "active" && device.lifecycle_state !== "active") {
      return false;
    }
    if (lifecycleFilter === "retired" && device.lifecycle_state !== "retired") {
      return false;
    }
    if (assignmentFilter === "assigned" && !device.assigned_user_id) {
      return false;
    }
    if (assignmentFilter === "unassigned" && (device.assigned_user_id || device.lifecycle_state === "retired")) {
      return false;
    }
    return true;
  }

  return {
    matchesDashboardDeviceFilters,
  };
}

// I setter arrivano da useNetworkDashboardData: sono restituiti da useState e stabili, per questo compaiono nelle
// deps di loadData accanto a token, unica dep dell originale.
export function useNetworkDashboardLoader(
  token: string,
  {
    setSummary,
    setRecentDevices,
    setOnlineDevices,
    setAlerts,
    setFirewallLogCoverage,
    setLoadError,
    setIsLoading,
  }: NetworkDashboardData,
) {
  const loadData = useCallback(async () => {
    try {
      const [dashboard, recentDeviceResponse, onlineDeviceResponse, alertItems] = await Promise.all([
        getNetworkDashboard(token),
        getNetworkDevices(token, { pageSize: 12 }),
        getNetworkDevices(token, { status: "online", pageSize: 100 }),
        getNetworkAlerts(token),
      ]);
      setSummary(dashboard);
      setRecentDevices(recentDeviceResponse.items);
      setOnlineDevices(onlineDeviceResponse.items);
      setAlerts(alertItems.slice(0, 5));
      try {
        const firewalls = await getNetworkFirewalls(token);
        if (firewalls.length > 0) {
          const coverage = await getNetworkFirewallLogCoverage(token, firewalls[0].id, { windowHours: 168 });
          setFirewallLogCoverage(coverage);
        } else {
          setFirewallLogCoverage(null);
        }
      } catch {
        setFirewallLogCoverage(null);
      }
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Errore nel caricamento dati");
    } finally {
      setIsLoading(false);
    }
  }, [token, setSummary, setRecentDevices, setOnlineDevices, setAlerts, setFirewallLogCoverage, setLoadError, setIsLoading]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return loadData;
}

export function useNetworkDashboardQuerySync(
  { onlineFilter, recentFilter, alertFilter, lifecycleFilter, assignmentFilter }: NetworkDashboardFilters,
  router: DashboardRouter,
  pathname: string,
  searchParams: ReadonlyURLSearchParams,
) {
  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    setOrDeleteSearchParam(params, "online", onlineFilter.trim(), "");
    setOrDeleteSearchParam(params, "recent", recentFilter.trim(), "");
    setOrDeleteSearchParam(params, "alerts", alertFilter.trim(), "");
    setOrDeleteSearchParam(params, "lifecycle", lifecycleFilter, "all");
    setOrDeleteSearchParam(params, "assignment", assignmentFilter, "all");

    const nextQuery = params.toString();
    const nextUrl = nextQuery ? `${pathname}?${nextQuery}` : pathname;
    router.replace(nextUrl, { scroll: false });
  }, [
    alertFilter,
    assignmentFilter,
    lifecycleFilter,
    onlineFilter,
    pathname,
    recentFilter,
    router,
    searchParams,
  ]);
}

export function createNetworkDashboardActions(
  token: string,
  { setIsTriggeringScan, setLoadError, setRecentDevices, setOnlineDevices }: NetworkDashboardData,
  loadData: () => Promise<void>,
) {
  async function handleScanTrigger(scanType: "incremental" | "arp" = "incremental") {
    setIsTriggeringScan(true);
    try {
      await triggerNetworkScan(token, { scan_type: scanType });
      await loadData();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Errore durante la scansione");
    } finally {
      setIsTriggeringScan(false);
    }
  }

  function handleDeviceUpdated(updatedDevice: NetworkDevice) {
    setRecentDevices((currentItems) => currentItems.map((item) => (item.id === updatedDevice.id ? { ...item, ...updatedDevice } : item)));
    setOnlineDevices((currentItems) => currentItems.map((item) => (item.id === updatedDevice.id ? { ...item, ...updatedDevice } : item)));
  }

  return {
    handleScanTrigger,
    handleDeviceUpdated,
  };
}
