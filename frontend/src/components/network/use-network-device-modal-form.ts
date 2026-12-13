"use client";

import { useEffect, useState } from "react";

import { getNetworkDevice, listNetworkDeviceAssignees, updateNetworkDevice } from "@/lib/api";
import { errorMessageOr, optionalNumber } from "@/lib/presentation";
import type { NetworkAssignedUserSummary, NetworkDevice } from "@/types/api";

export function useNetworkDeviceFormState() {
  const [selectedDevice, setSelectedDevice] = useState<NetworkDevice | null>(null);
  const [applicationUsers, setApplicationUsers] = useState<NetworkAssignedUserSummary[]>([]);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [lifecycleState, setLifecycleState] = useState<"active" | "retired">("active");
  const [assignedUserId, setAssignedUserId] = useState("");
  const [assignedUserSearch, setAssignedUserSearch] = useState("");
  const [assetLabel, setAssetLabel] = useState("");
  const [notes, setNotes] = useState("");
  const [isKnownDevice, setIsKnownDevice] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  return {
    selectedDevice,
    setSelectedDevice,
    applicationUsers,
    setApplicationUsers,
    detailError,
    setDetailError,
    isLoadingDetail,
    setIsLoadingDetail,
    displayName,
    setDisplayName,
    lifecycleState,
    setLifecycleState,
    assignedUserId,
    setAssignedUserId,
    assignedUserSearch,
    setAssignedUserSearch,
    assetLabel,
    setAssetLabel,
    notes,
    setNotes,
    isKnownDevice,
    setIsKnownDevice,
    isSaving,
    setIsSaving,
    saveError,
    setSaveError,
    saveMessage,
    setSaveMessage,
  };
}

export type NetworkDeviceFormState = ReturnType<typeof useNetworkDeviceFormState>;

type NetworkDeviceFormSetters = Pick<
  NetworkDeviceFormState,
  "setSelectedDevice" | "setDisplayName" | "setLifecycleState" | "setAssignedUserId" | "setAssetLabel" | "setNotes" | "setIsKnownDevice"
>;

function applyDeviceToForm(setters: NetworkDeviceFormSetters, device: NetworkDevice) {
  setters.setSelectedDevice(device);
  setters.setDisplayName(device.display_name || "");
  setters.setLifecycleState(device.lifecycle_state);
  setters.setAssignedUserId(device.assigned_user_id ? String(device.assigned_user_id) : "");
  setters.setAssetLabel(device.asset_label || "");
  setters.setNotes(device.notes || "");
  setters.setIsKnownDevice(device.is_known_device);
}

export function useNetworkDeviceDetailLoader(
  form: NetworkDeviceFormState,
  token: string,
  deviceId: number | null,
  open: boolean,
) {
  const {
    setSelectedDevice,
    setDetailError,
    setSaveError,
    setSaveMessage,
    setIsLoadingDetail,
    setAssignedUserSearch,
    setDisplayName,
    setLifecycleState,
    setAssignedUserId,
    setAssetLabel,
    setNotes,
    setIsKnownDevice,
  } = form;

  useEffect(() => {
    async function loadDeviceDetail() {
      if (!open || !deviceId) {
        setSelectedDevice(null);
        setDetailError(null);
        setSaveError(null);
        setSaveMessage(null);
        return;
      }

      setIsLoadingDetail(true);
      try {
        const response = await getNetworkDevice(token, deviceId);
        applyDeviceToForm(
          { setSelectedDevice, setDisplayName, setLifecycleState, setAssignedUserId, setAssetLabel, setNotes, setIsKnownDevice },
          response,
        );
        setAssignedUserSearch("");
        setDetailError(null);
      } catch (error) {
        setDetailError(errorMessageOr(error, "Errore nel caricamento dettaglio dispositivo"));
      } finally {
        setIsLoadingDetail(false);
      }
    }

    void loadDeviceDetail();
  }, [
    deviceId, open, token, setSelectedDevice, setDetailError, setSaveError, setSaveMessage, setIsLoadingDetail,
    setAssignedUserSearch, setDisplayName, setLifecycleState, setAssignedUserId, setAssetLabel, setNotes, setIsKnownDevice,
  ]);
}

export function useNetworkDeviceAssignees(
  setApplicationUsers: NetworkDeviceFormState["setApplicationUsers"],
  token: string,
  open: boolean,
) {
  useEffect(() => {
    async function loadUsers() {
      if (!open) {
        setApplicationUsers([]);
        return;
      }
      try {
        const users = await listNetworkDeviceAssignees(token);
        setApplicationUsers(users);
      } catch {
        setApplicationUsers([]);
      }
    }

    void loadUsers();
  }, [open, token, setApplicationUsers]);
}

export function createNetworkDeviceActions(
  form: NetworkDeviceFormState,
  token: string,
  onUpdated?: (device: NetworkDevice) => void,
) {
  async function handleSave() {
    form.setIsSaving(true);
    form.setSaveError(null);
    form.setSaveMessage(null);

    try {
      // Invariante: il bottone Salva esiste solo nel ramo `selectedDevice ? (...)` e la closure cattura quel valore non nullo.
      const updated = await updateNetworkDevice(token, form.selectedDevice!.id, {
        display_name: form.displayName || null,
        lifecycle_state: form.lifecycleState,
        assigned_user_id: form.lifecycleState === "retired" ? null : optionalNumber(form.assignedUserId),
        asset_label: form.assetLabel || null,
        notes: form.notes || null,
        is_known_device: form.isKnownDevice,
      });
      applyDeviceToForm(form, updated);
      form.setSaveMessage("Scheda dispositivo aggiornata.");
      onUpdated?.(updated);
    } catch (error) {
      form.setSaveError(errorMessageOr(error, "Errore salvataggio dispositivo"));
    } finally {
      form.setIsSaving(false);
    }
  }

  function handleDetachUser() {
    form.setAssignedUserId("");
    form.setLifecycleState("active");
  }

  function handleMarkRetired() {
    form.setLifecycleState("retired");
    form.setAssignedUserId("");
  }

  return { handleSave, handleDetachUser, handleMarkRetired };
}
