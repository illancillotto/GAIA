"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { listNetworkVpnAccessDevices, listNetworkVpnAccessSessions } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type {
  CurrentUser,
  NetworkVpnAccessDevice,
  NetworkVpnAccessSession,
  NetworkVpnDeviceStatus,
} from "@/types/api";

export function canManageVpnAccess(currentUser: CurrentUser): boolean {
  return currentUser.role === "admin" || currentUser.role === "super_admin";
}

export function useVpnAccessData(token: string, currentUser: CurrentUser) {
  const [devices, setDevices] = useState<NetworkVpnAccessDevice[]>([]);
  const [sessions, setSessions] = useState<NetworkVpnAccessSession[]>([]);
  const [devicesTotal, setDevicesTotal] = useState(0);
  const [sessionsTotal, setSessionsTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState<NetworkVpnDeviceStatus | "">("");
  const [eventFilter, setEventFilter] = useState("");
  const [userIdFilter, setUserIdFilter] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyDeviceId, setBusyDeviceId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const parsedUserId = useMemo(() => {
    const numeric = Number(userIdFilter.trim());
    return Number.isInteger(numeric) && numeric > 0 ? numeric : undefined;
  }, [userIdFilter]);

  const loadData = useCallback(async () => {
    if (!canManageVpnAccess(currentUser)) {
      return;
    }
    setIsLoading(true);
    try {
      const [deviceResponse, sessionResponse] = await Promise.all([
        listNetworkVpnAccessDevices(token, {
          userId: parsedUserId,
          status: statusFilter,
          limit: 100,
        }),
        listNetworkVpnAccessSessions(token, {
          userId: parsedUserId,
          eventType: eventFilter,
          limit: 100,
        }),
      ]);
      setDevices(deviceResponse.items);
      setDevicesTotal(deviceResponse.total);
      setSessions(sessionResponse.items);
      setSessionsTotal(sessionResponse.total);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento accessi VPN"));
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, eventFilter, parsedUserId, statusFilter, token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return {
    devices,
    sessions,
    devicesTotal,
    sessionsTotal,
    statusFilter,
    setStatusFilter,
    eventFilter,
    setEventFilter,
    userIdFilter,
    setUserIdFilter,
    loadError,
    setLoadError,
    actionMessage,
    setActionMessage,
    busyDeviceId,
    setBusyDeviceId,
    isLoading,
    loadData,
  };
}
