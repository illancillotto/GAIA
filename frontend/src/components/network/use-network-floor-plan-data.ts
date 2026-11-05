"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  createNetworkFloorPlan,
  getNetworkDevices,
  getNetworkFloorPlan,
  getNetworkFloorPlans,
  updateNetworkDevicePosition,
} from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { NetworkDevice, NetworkFloorPlan, NetworkFloorPlanDetail } from "@/types/api";

export type NetworkFloorPlanData = ReturnType<typeof useNetworkFloorPlanData>;

export function useNetworkFloorPlanData(token: string) {
  const [plans, setPlans] = useState<NetworkFloorPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [planDetail, setPlanDetail] = useState<NetworkFloorPlanDetail | null>(null);
  const [devices, setDevices] = useState<NetworkDevice[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSavingPosition, setIsSavingPosition] = useState<number | null>(null);
  const [newPlanName, setNewPlanName] = useState("");
  const [newPlanFloor, setNewPlanFloor] = useState("");
  const [newPlanBuilding, setNewPlanBuilding] = useState("");
  const [newPlanSvg, setNewPlanSvg] = useState("");
  const [newPlanImageUrl, setNewPlanImageUrl] = useState("");

  const loadBaseData = useCallback(async () => {
    try {
      const [planItems, deviceResponse] = await Promise.all([
        getNetworkFloorPlans(token),
        getNetworkDevices(token, { pageSize: 200 }),
      ]);
      setPlans(planItems);
      setDevices(deviceResponse.items);
      setSelectedPlanId((current) => current ?? planItems[0]?.id ?? null);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento planimetrie"));
    }
  }, [token]);

  useEffect(() => {
    void loadBaseData();
  }, [loadBaseData]);

  useEffect(() => {
    async function loadDetail() {
      if (!selectedPlanId) {
        setPlanDetail(null);
        return;
      }

      try {
        const response = await getNetworkFloorPlan(token, selectedPlanId);
        setPlanDetail(response);
        setLoadError(null);
      } catch (error) {
        setLoadError(errorMessageOr(error, "Errore nel caricamento planimetria"));
      }
    }

    void loadDetail();
  }, [selectedPlanId, token]);

  const deviceMap = useMemo(() => new Map(devices.map((device) => [device.id, device])), [devices]);
  const unpositionedDevices = useMemo(() => {
    if (!planDetail) {
      return [];
    }
    const positionedIds = new Set(planDetail.positions.map((position) => position.device_id));
    return devices.filter((device) => !positionedIds.has(device.id));
  }, [devices, planDetail]);

  return {
    plans,
    selectedPlanId,
    setSelectedPlanId,
    planDetail,
    setPlanDetail,
    loadError,
    setLoadError,
    isSavingPosition,
    setIsSavingPosition,
    newPlanName,
    setNewPlanName,
    newPlanFloor,
    setNewPlanFloor,
    newPlanBuilding,
    setNewPlanBuilding,
    newPlanSvg,
    setNewPlanSvg,
    newPlanImageUrl,
    setNewPlanImageUrl,
    loadBaseData,
    deviceMap,
    unpositionedDevices,
  };
}

export function createNetworkFloorPlanActions(token: string, data: NetworkFloorPlanData) {
  async function handlePositionSave(deviceId: number, x: number, y: number, label: string | null) {
    // Invocata solo da Draggable e "Dispositivi non posizionati", resi solo con planDetail caricato.
    const floorPlanId = data.planDetail!.id;
    data.setIsSavingPosition(deviceId);
    try {
      await updateNetworkDevicePosition(token, deviceId, {
        floor_plan_id: floorPlanId,
        x,
        y,
        label,
      });
      const updated = await getNetworkFloorPlan(token, floorPlanId);
      data.setPlanDetail(updated);
      data.setLoadError(null);
    } catch (error) {
      data.setLoadError(errorMessageOr(error, "Errore salvataggio posizione"));
    } finally {
      data.setIsSavingPosition(null);
    }
  }

  async function handleAddDevice(deviceId: number) {
    await handlePositionSave(deviceId, 40, 40, null);
  }

  async function handleCreatePlan() {
    try {
      const created = await createNetworkFloorPlan(token, {
        name: data.newPlanName,
        floor_label: data.newPlanFloor,
        building: data.newPlanBuilding || null,
        svg_content: data.newPlanSvg || null,
        image_url: data.newPlanImageUrl || null,
      });
      data.setNewPlanName("");
      data.setNewPlanFloor("");
      data.setNewPlanBuilding("");
      data.setNewPlanSvg("");
      data.setNewPlanImageUrl("");
      await data.loadBaseData();
      data.setSelectedPlanId(created.id);
    } catch (error) {
      data.setLoadError(errorMessageOr(error, "Errore creazione planimetria"));
    }
  }

  return {
    handlePositionSave,
    handleAddDevice,
    handleCreatePlan,
  };
}
