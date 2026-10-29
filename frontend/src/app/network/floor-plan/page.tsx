"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { FloorPlanDetailPanel } from "@/components/network/floor-plan-detail-panel";
import { NetworkModulePage } from "@/components/network/network-module-page";
import { EmptyState } from "@/components/ui/empty-state";
import { FolderIcon } from "@/components/ui/icons";
import {
  createNetworkFloorPlan,
  getNetworkDevices,
  getNetworkFloorPlan,
  getNetworkFloorPlans,
  updateNetworkDevicePosition,
} from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { NetworkDevice, NetworkFloorPlan, NetworkFloorPlanDetail } from "@/types/api";

function FloorPlanContent({ token }: { token: string }) {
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

  async function handlePositionSave(deviceId: number, x: number, y: number, label: string | null) {
    // Invocata solo da Draggable e "Dispositivi non posizionati", resi solo con planDetail caricato.
    const floorPlanId = planDetail!.id;
    setIsSavingPosition(deviceId);
    try {
      await updateNetworkDevicePosition(token, deviceId, {
        floor_plan_id: floorPlanId,
        x,
        y,
        label,
      });
      const updated = await getNetworkFloorPlan(token, floorPlanId);
      setPlanDetail(updated);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore salvataggio posizione"));
    } finally {
      setIsSavingPosition(null);
    }
  }

  async function handleAddDevice(deviceId: number) {
    await handlePositionSave(deviceId, 40, 40, null);
  }

  async function handleCreatePlan() {
    try {
      const created = await createNetworkFloorPlan(token, {
        name: newPlanName,
        floor_label: newPlanFloor,
        building: newPlanBuilding || null,
        svg_content: newPlanSvg || null,
        image_url: newPlanImageUrl || null,
      });
      setNewPlanName("");
      setNewPlanFloor("");
      setNewPlanBuilding("");
      setNewPlanSvg("");
      setNewPlanImageUrl("");
      await loadBaseData();
      setSelectedPlanId(created.id);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore creazione planimetria"));
    }
  }

  return (
    <div className="page-stack">
      {loadError ? (
        <article className="panel-card">
          <p className="text-sm font-medium text-red-700">Planimetria non disponibile</p>
          <p className="mt-2 text-sm text-gray-600">{loadError}</p>
        </article>
      ) : null}

      <article className="panel-card">
        <div className="mb-4">
          <p className="section-title">Nuova planimetria</p>
          <p className="section-copy">Salva una planimetria come SVG inline o come URL immagine per abilitare il posizionamento.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <input className="form-control" value={newPlanName} onChange={(event) => setNewPlanName(event.target.value)} placeholder="Nome planimetria" />
          <input className="form-control" value={newPlanFloor} onChange={(event) => setNewPlanFloor(event.target.value)} placeholder="Piano / etichetta" />
          <input className="form-control" value={newPlanBuilding} onChange={(event) => setNewPlanBuilding(event.target.value)} placeholder="Edificio" />
          <input className="form-control" value={newPlanImageUrl} onChange={(event) => setNewPlanImageUrl(event.target.value)} placeholder="URL immagine PNG/JPG" />
          <textarea className="form-control min-h-32 md:col-span-2" value={newPlanSvg} onChange={(event) => setNewPlanSvg(event.target.value)} placeholder="Incolla SVG inline se disponibile" />
        </div>
        <div className="mt-4 flex justify-end">
          <button className="btn-primary" type="button" onClick={() => void handleCreatePlan()} disabled={!newPlanName || !newPlanFloor || (!newPlanSvg && !newPlanImageUrl)}>
            Salva planimetria
          </button>
        </div>
      </article>

      {plans.length === 0 || !planDetail ? (
        <EmptyState
          icon={FolderIcon}
          title="Nessuna planimetria disponibile"
          description="Carica almeno una planimetria a database per abilitare il posizionamento dei dispositivi."
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[260px_1fr]">
          <article className="panel-card">
            <p className="section-title">Piani disponibili</p>
            <div className="mt-4 space-y-2">
              {plans.map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanId(plan.id)}
                  className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition ${
                    plan.id === selectedPlanId
                      ? "border-[#1D4E35] bg-[#EAF3E8] text-[#1D4E35]"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  <p className="font-medium">{plan.name}</p>
                  <p className="mt-1 text-xs text-gray-500">{plan.building || "Edificio non indicato"}</p>
                </button>
              ))}
            </div>
          </article>

          <FloorPlanDetailPanel
            planDetail={planDetail}
            deviceMap={deviceMap}
            unpositionedDevices={unpositionedDevices}
            isSavingPosition={isSavingPosition}
            onPositionSave={handlePositionSave}
            onAddDevice={handleAddDevice}
          />
        </div>
      )}
    </div>
  );
}

export default function NetworkFloorPlanPage() {
  return (
    <NetworkModulePage
      title="Planimetria"
      description="Mappa per piano con overlay SVG e posizionamento persistito dei dispositivi rilevati nella LAN."
      breadcrumb="Mappa"
    >
      {({ token }) => <FloorPlanContent token={token} />}
    </NetworkModulePage>
  );
}
