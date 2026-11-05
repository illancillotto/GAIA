"use client";

import { useEffect, useMemo, useState } from "react";

import type { AlertVerificationStatus } from "@/components/network/network-alert-card";
import { getNetworkAlerts, listNetworkDeviceAssignees, updateNetworkAlert } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { NetworkAlert, NetworkAssignedUserSummary } from "@/types/api";

export type KpiTarget = "unassigned" | "investigating" | "confirmed" | "false_positive";

export type NetworkAlertsData = ReturnType<typeof useNetworkAlertsData>;

export function useNetworkAlertsData(token: string) {
  const [alerts, setAlerts] = useState<NetworkAlert[]>([]);
  const [assignees, setAssignees] = useState<NetworkAssignedUserSummary[]>([]);
  const [severityFilter, setSeverityFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [verificationFilter, setVerificationFilter] = useState<"" | AlertVerificationStatus>("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingAlertId, setPendingAlertId] = useState<number | null>(null);
  const [draftAssignments, setDraftAssignments] = useState<Record<number, string>>({});
  const [draftVerificationStatuses, setDraftVerificationStatuses] = useState<Record<number, AlertVerificationStatus>>({});
  const [draftNotes, setDraftNotes] = useState<Record<number, string>>({});

  useEffect(() => {
    async function loadAlerts() {
      try {
        const [response, assigneesResponse] = await Promise.all([getNetworkAlerts(token), listNetworkDeviceAssignees(token)]);
        setAlerts(response);
        setAssignees(assigneesResponse);
        setLoadError(null);
      } catch (error) {
        setLoadError(errorMessageOr(error, "Errore nel caricamento alert"));
      }
    }

    void loadAlerts();
  }, [token]);

  const availableAlertTypes = useMemo(
    () => Array.from(new Set(alerts.map((alert) => alert.alert_type))).sort((left, right) => left.localeCompare(right, "it")),
    [alerts],
  );

  return {
    alerts,
    setAlerts,
    assignees,
    severityFilter,
    setSeverityFilter,
    typeFilter,
    setTypeFilter,
    verificationFilter,
    setVerificationFilter,
    assigneeFilter,
    setAssigneeFilter,
    search,
    setSearch,
    loadError,
    setLoadError,
    pendingAlertId,
    setPendingAlertId,
    draftAssignments,
    setDraftAssignments,
    draftVerificationStatuses,
    setDraftVerificationStatuses,
    draftNotes,
    setDraftNotes,
    availableAlertTypes,
  };
}

export function createNetworkAlertActions(token: string, data: NetworkAlertsData) {
  async function handleAlertUpdate(
    alertId: number,
    payload: { status?: "resolved" | "ignored"; assigned_to_user_id?: number | null; verification_status?: AlertVerificationStatus; verification_notes?: string | null },
  ) {
    data.setPendingAlertId(alertId);
    try {
      const updated = await updateNetworkAlert(token, alertId, payload);
      data.setAlerts((items) => items.map((item) => (item.id === alertId ? updated : item)));
      data.setLoadError(null);
    } catch (error) {
      data.setLoadError(errorMessageOr(error, "Errore aggiornamento alert"));
    } finally {
      data.setPendingAlertId(null);
    }
  }

  function handleDraftAssignmentChange(alertId: number, value: string) {
    data.setDraftAssignments((current) => ({ ...current, [alertId]: value }));
  }

  function handleDraftVerificationStatusChange(alertId: number, value: AlertVerificationStatus) {
    data.setDraftVerificationStatuses((current) => ({ ...current, [alertId]: value }));
  }

  function handleDraftNotesChange(alertId: number, value: string) {
    data.setDraftNotes((current) => ({ ...current, [alertId]: value }));
  }

  function applyKpiFilter(target: KpiTarget) {
    data.setTypeFilter("VPN_BYPASS_SUSPECTED");
    if (target === "unassigned") {
      data.setAssigneeFilter("unassigned");
      data.setVerificationFilter("");
      return;
    }
    data.setAssigneeFilter("");
    data.setVerificationFilter(target);
  }

  return {
    handleAlertUpdate,
    handleDraftAssignmentChange,
    handleDraftVerificationStatusChange,
    handleDraftNotesChange,
    applyKpiFilter,
  };
}
