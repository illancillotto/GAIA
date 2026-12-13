import { useEffect, useState } from "react";

import { getNetworkDevice, listNetworkDeviceAssignees, updateNetworkDevice } from "@/lib/api";
import { getNetworkDeviceAdminUrl } from "@/lib/network-device-utils";
import type { NetworkAssignedUserSummary, NetworkDevice } from "@/types/api";

export type DeviceDetailState = ReturnType<typeof useDeviceDetailState>;
export type DeviceDetailActions = ReturnType<typeof createDeviceDetailActions>;

export function useDeviceDetailState(token: string, deviceId: number) {
  const [device, setDevice] = useState<NetworkDevice | null>(null);
  const [applicationUsers, setApplicationUsers] = useState<NetworkAssignedUserSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [assignedUserId, setAssignedUserId] = useState("");
  const [lifecycleState, setLifecycleState] = useState<"active" | "retired">("active");
  const [assetLabel, setAssetLabel] = useState("");
  const [locationHint, setLocationHint] = useState("");
  const [notes, setNotes] = useState("");
  const [deviceType, setDeviceType] = useState("");
  const [operatingSystem, setOperatingSystem] = useState("");
  const [modelName, setModelName] = useState("");
  const [isKnownDevice, setIsKnownDevice] = useState(false);
  const [isMonitored, setIsMonitored] = useState(true);
  const adminUrl = device ? getNetworkDeviceAdminUrl(device) : null;

  useEffect(() => {
    async function loadDevice() {
      try {
        const [response, users] = await Promise.all([
          getNetworkDevice(token, deviceId),
          listNetworkDeviceAssignees(token),
        ]);
        setDevice(response);
        setApplicationUsers(users);
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Errore nel caricamento dispositivo");
      }
    }

    void loadDevice();
  }, [deviceId, token]);

  return {
    device,
    setDevice,
    applicationUsers,
    loadError,
    saveError,
    setSaveError,
    saveMessage,
    setSaveMessage,
    isSaving,
    setIsSaving,
    displayName,
    setDisplayName,
    assignedUserId,
    setAssignedUserId,
    lifecycleState,
    setLifecycleState,
    assetLabel,
    setAssetLabel,
    locationHint,
    setLocationHint,
    notes,
    setNotes,
    deviceType,
    setDeviceType,
    operatingSystem,
    setOperatingSystem,
    modelName,
    setModelName,
    isKnownDevice,
    setIsKnownDevice,
    isMonitored,
    setIsMonitored,
    adminUrl,
  };
}

export function useDeviceFormSync({
  device,
  setDisplayName,
  setAssignedUserId,
  setLifecycleState,
  setAssetLabel,
  setLocationHint,
  setNotes,
  setDeviceType,
  setOperatingSystem,
  setModelName,
  setIsKnownDevice,
  setIsMonitored,
}: DeviceDetailState) {
  useEffect(() => {
    if (!device) {
      return;
    }
    setDisplayName(device.display_name || "");
    setAssignedUserId(device.assigned_user_id ? String(device.assigned_user_id) : "");
    setLifecycleState(device.lifecycle_state);
    setAssetLabel(device.asset_label || "");
    setLocationHint(device.location_hint || "");
    setNotes(device.notes || "");
    setDeviceType(device.device_type || "");
    setOperatingSystem(device.operating_system || "");
    setModelName(device.model_name || "");
    setIsKnownDevice(device.is_known_device);
    setIsMonitored(device.is_monitored);
  }, [
    device,
    setDisplayName,
    setAssignedUserId,
    setLifecycleState,
    setAssetLabel,
    setLocationHint,
    setNotes,
    setDeviceType,
    setOperatingSystem,
    setModelName,
    setIsKnownDevice,
    setIsMonitored,
  ]);
}

export function createDeviceDetailActions(
  {
    device,
    setDevice,
    setSaveError,
    setSaveMessage,
    setIsSaving,
    displayName,
    assignedUserId,
    setAssignedUserId,
    lifecycleState,
    setLifecycleState,
    assetLabel,
    locationHint,
    notes,
    deviceType,
    operatingSystem,
    modelName,
    isKnownDevice,
    isMonitored,
  }: DeviceDetailState,
  token: string,
) {
  async function handleSave() {
    setIsSaving(true);
    setSaveError(null);
    setSaveMessage(null);

    try {
      // handleSave e invocato solo dal bottone "Salva metadati", reso dopo la guardia `if (!device)`.
      const updated = await updateNetworkDevice(token, device!.id, {
        display_name: displayName || null,
        assigned_user_id: lifecycleState === "retired" ? null : assignedUserId ? Number(assignedUserId) : null,
        lifecycle_state: lifecycleState,
        asset_label: assetLabel || null,
        location_hint: locationHint || null,
        notes: notes || null,
        model_name: modelName || null,
        device_type: deviceType || null,
        operating_system: operatingSystem || null,
        is_known_device: isKnownDevice,
        is_monitored: isMonitored,
      });
      setDevice(updated);
      setAssignedUserId(updated.assigned_user_id ? String(updated.assigned_user_id) : "");
      setLifecycleState(updated.lifecycle_state);
      setSaveMessage("Metadati dispositivo aggiornati.");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Errore salvataggio dispositivo");
    } finally {
      setIsSaving(false);
    }
  }

  return {
    handleSave,
  };
}
