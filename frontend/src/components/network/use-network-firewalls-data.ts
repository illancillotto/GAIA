"use client";

import { useCallback, useEffect, useState } from "react";

import { useNetworkTrackedSubjects } from "@/components/network/use-network-tracked-subjects";
import {
  getNetworkFirewalls,
  getNetworkFirewallEvents,
  getNetworkFirewallLogCoverage,
  getNetworkFirewallMetrics,
} from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type {
  NetworkFirewall,
  NetworkFirewallEvent,
  NetworkFirewallLogCoverageSummary,
  NetworkFirewallMetric,
} from "@/types/api";

export const LOG_COVERAGE_WINDOW_HOURS = 168;

export type NetworkFirewallsData = ReturnType<typeof useNetworkFirewallsData>;

export function useNetworkFirewallsData(token: string) {
  const [firewalls, setFirewalls] = useState<NetworkFirewall[]>([]);
  const [selectedFirewallId, setSelectedFirewallId] = useState<number | null>(null);
  const [events, setEvents] = useState<NetworkFirewallEvent[]>([]);
  const [metrics, setMetrics] = useState<NetworkFirewallMetric[]>([]);
  const [logCoverage, setLogCoverage] = useState<NetworkFirewallLogCoverageSummary | null>(null);
  const [severityFilter, setSeverityFilter] = useState("");
  const [eventSearch, setEventSearch] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const { trackedSubjectMap, trackingBusyKey, trackingError, handleTrack } = useNetworkTrackedSubjects(token, 168);

  const loadFirewalls = useCallback(async () => {
    try {
      const firewallItems = await getNetworkFirewalls(token);
      setFirewalls(firewallItems);
      const nextSelectedId = firewallItems[0]?.id ?? null;
      setSelectedFirewallId((current) => current ?? nextSelectedId);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento firewall"));
    }
  }, [token]);

  const loadDetails = useCallback(async (firewallId: number, severity: string) => {
    try {
      const [eventItems, metricItems, coverage] = await Promise.all([
        getNetworkFirewallEvents(token, firewallId, { severity: severity || undefined, limit: 50 }),
        getNetworkFirewallMetrics(token, firewallId, { limit: 25 }),
        getNetworkFirewallLogCoverage(token, firewallId, { windowHours: LOG_COVERAGE_WINDOW_HOURS }),
      ]);
      setEvents(eventItems);
      setMetrics(metricItems);
      setLogCoverage(coverage);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento dettaglio firewall"));
    }
  }, [token]);

  useEffect(() => {
    void loadFirewalls();
  }, [loadFirewalls]);

  useEffect(() => {
    if (selectedFirewallId === null) {
      setEvents([]);
      setMetrics([]);
      setLogCoverage(null);
      return;
    }
    void loadDetails(selectedFirewallId, severityFilter);
  }, [loadDetails, selectedFirewallId, severityFilter]);

  return {
    firewalls,
    selectedFirewallId,
    setSelectedFirewallId,
    events,
    metrics,
    logCoverage,
    severityFilter,
    setSeverityFilter,
    eventSearch,
    setEventSearch,
    loadError,
    setLoadError,
    isPolling,
    setIsPolling,
    trackedSubjectMap,
    trackingBusyKey,
    trackingError,
    handleTrack,
    loadDetails,
  };
}
