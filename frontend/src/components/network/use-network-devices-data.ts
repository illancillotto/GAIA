"use client";

import type { ReadonlyURLSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { bulkUpdateNetworkDevices, getNetworkDevices } from "@/lib/api";
import type { NetworkDevice } from "@/types/api";

export const PAGE_SIZE = 50;

export type DeviceKnowledgeFilter = "all" | "known" | "unknown" | "arp_unknown";
export type DeviceLifecycleFilter = "all" | "active" | "retired";
export type DeviceAssignmentFilter = "all" | "assigned" | "unassigned";

export type NetworkDeviceListState = ReturnType<typeof useNetworkDeviceListState>;
export type NetworkDeviceFilters = ReturnType<typeof useNetworkDeviceFilters>;
export type NetworkDeviceSelection = ReturnType<typeof useNetworkDeviceSelection>;
export type NetworkDeviceActions = ReturnType<typeof createNetworkDeviceActions>;

export function useNetworkDeviceListState(searchParams: ReadonlyURLSearchParams) {
  const [items, setItems] = useState<NetworkDevice[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(() => {
    const rawPage = Number(searchParams.get("page") ?? "1");
    return Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  });

  return {
    items,
    setItems,
    total,
    setTotal,
    page,
    setPage,
  };
}

export function useNetworkDeviceFilters(searchParams: ReadonlyURLSearchParams) {
  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [knowledgeFilter, setKnowledgeFilter] = useState<DeviceKnowledgeFilter>(() => {
    const initialValue = searchParams.get("known");
    if (initialValue === "known" || initialValue === "unknown" || initialValue === "arp_unknown") {
      return initialValue;
    }
    return "all";
  });
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [lifecycleFilter, setLifecycleFilter] = useState<DeviceLifecycleFilter>(() => {
    const initialValue = searchParams.get("lifecycle");
    if (initialValue === "active" || initialValue === "retired") {
      return initialValue;
    }
    return "all";
  });
  const [assignmentFilter, setAssignmentFilter] = useState<DeviceAssignmentFilter>(() => {
    const initialValue = searchParams.get("assignment");
    if (initialValue === "assigned" || initialValue === "unassigned") {
      return initialValue;
    }
    return "all";
  });
  const [deviceType, setDeviceType] = useState(searchParams.get("type") ?? "");
  const [vendor, setVendor] = useState(searchParams.get("vendor") ?? "");

  return {
    search,
    setSearch,
    knowledgeFilter,
    setKnowledgeFilter,
    status,
    setStatus,
    lifecycleFilter,
    setLifecycleFilter,
    assignmentFilter,
    setAssignmentFilter,
    deviceType,
    setDeviceType,
    vendor,
    setVendor,
  };
}

// setItems e setTotal arrivano da useNetworkDeviceListState: sono setter restituiti da useState, stabili, per questo
// compaiono nelle deps di loadDevices accanto alle stesse deps dell originale.
export function useNetworkDeviceSelection(
  token: string,
  { page, setItems, setTotal }: NetworkDeviceListState,
  {
    search,
    status,
    lifecycleFilter,
    assignmentFilter,
    knowledgeFilter,
    vendor,
    deviceType,
  }: NetworkDeviceFilters,
) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkLocation, setBulkLocation] = useState("");
  const [bulkNote, setBulkNote] = useState("");
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    try {
      const response = await getNetworkDevices(token, {
        search: search.trim() || undefined,
        status: status || undefined,
        lifecycle: lifecycleFilter !== "all" ? lifecycleFilter : undefined,
        assignment: assignmentFilter !== "all" ? assignmentFilter : undefined,
        known: knowledgeFilter !== "all" ? knowledgeFilter : undefined,
        vendor: vendor || undefined,
        deviceType: deviceType || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setItems(response.items);
      setTotal(response.total);
      setSelectedIds([]);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Errore nel caricamento dispositivi");
    }
  }, [assignmentFilter, deviceType, knowledgeFilter, lifecycleFilter, page, search, status, token, vendor, setItems, setTotal]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  return {
    loadError,
    setLoadError,
    selectedDeviceId,
    setSelectedDeviceId,
    selectedIds,
    setSelectedIds,
    bulkLocation,
    setBulkLocation,
    bulkNote,
    setBulkNote,
    isBulkSaving,
    setIsBulkSaving,
    bulkMessage,
    setBulkMessage,
  };
}

// setPage arriva da useNetworkDeviceListState (setter di useState, stabile): unica dep aggiunta all originale.
export function useNetworkDevicePageBounds({ page, setPage }: NetworkDeviceListState, pageCount: number) {
  useEffect(() => {
    if (page > pageCount) {
      setPage(pageCount);
    }
  }, [page, pageCount, setPage]);
}

export function createNetworkDeviceActions(token: string, list: NetworkDeviceListState, selection: NetworkDeviceSelection) {
  function handleDeviceUpdated(updatedDevice: NetworkDevice) {
    list.setItems((currentItems) => currentItems.map((item) => (item.id === updatedDevice.id ? { ...item, ...updatedDevice } : item)));
  }

  function updateFilter<T>(setFilter: (value: T) => void, value: T) {
    setFilter(value);
    list.setPage(1);
  }

  function toggleSelected(deviceId: number) {
    selection.setSelectedIds((current) => (current.includes(deviceId) ? current.filter((value) => value !== deviceId) : [...current, deviceId]));
  }

  async function applyBulkUpdate(payload: { is_known_device?: boolean | null; location_hint?: string | null; notes_append?: string | null }) {
    selection.setIsBulkSaving(true);
    selection.setBulkMessage(null);
    selection.setLoadError(null);
    try {
      const response = await bulkUpdateNetworkDevices(token, {
        device_ids: selection.selectedIds,
        ...payload,
      });
      list.setItems((currentItems) => {
        const updatedById = new Map(response.items.map((item) => [item.id, item]));
        return currentItems.map((item) => updatedById.get(item.id) ?? item);
      });
      selection.setBulkMessage(`${response.updated_count} dispositivi aggiornati.`);
      selection.setSelectedIds([]);
      if (payload.location_hint !== undefined) {
        selection.setBulkLocation("");
      }
      if (payload.notes_append !== undefined) {
        selection.setBulkNote("");
      }
    } catch (error) {
      selection.setLoadError(error instanceof Error ? error.message : "Errore aggiornamento massivo dispositivi");
    } finally {
      selection.setIsBulkSaving(false);
    }
  }

  return {
    handleDeviceUpdated,
    updateFilter,
    toggleSelected,
    applyBulkUpdate,
  };
}
