"use client";

import type { Dispatch, SetStateAction } from "react";

import { FloorPlanDetailPanel } from "@/components/network/floor-plan-detail-panel";
import { NetworkModulePage } from "@/components/network/network-module-page";
import {
  createNetworkFloorPlanActions,
  useNetworkFloorPlanData,
} from "@/components/network/use-network-floor-plan-data";
import { EmptyState } from "@/components/ui/empty-state";
import { FolderIcon } from "@/components/ui/icons";
import type { NetworkFloorPlan } from "@/types/api";

type NewFloorPlanFormProps = {
  newPlanName: string;
  setNewPlanName: Dispatch<SetStateAction<string>>;
  newPlanFloor: string;
  setNewPlanFloor: Dispatch<SetStateAction<string>>;
  newPlanBuilding: string;
  setNewPlanBuilding: Dispatch<SetStateAction<string>>;
  newPlanSvg: string;
  setNewPlanSvg: Dispatch<SetStateAction<string>>;
  newPlanImageUrl: string;
  setNewPlanImageUrl: Dispatch<SetStateAction<string>>;
  handleCreatePlan: () => Promise<void>;
};

function NewFloorPlanForm({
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
  handleCreatePlan,
}: NewFloorPlanFormProps) {
  return (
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
  );
}

type FloorPlanListProps = {
  plans: NetworkFloorPlan[];
  selectedPlanId: number | null;
  setSelectedPlanId: Dispatch<SetStateAction<number | null>>;
};

function FloorPlanList({ plans, selectedPlanId, setSelectedPlanId }: FloorPlanListProps) {
  return (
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
  );
}

function FloorPlanContent({ token }: { token: string }) {
  const data = useNetworkFloorPlanData(token);
  const actions = createNetworkFloorPlanActions(token, data);

  return (
    <div className="page-stack">
      {data.loadError ? (
        <article className="panel-card">
          <p className="text-sm font-medium text-red-700">Planimetria non disponibile</p>
          <p className="mt-2 text-sm text-gray-600">{data.loadError}</p>
        </article>
      ) : null}

      <NewFloorPlanForm
        newPlanName={data.newPlanName}
        setNewPlanName={data.setNewPlanName}
        newPlanFloor={data.newPlanFloor}
        setNewPlanFloor={data.setNewPlanFloor}
        newPlanBuilding={data.newPlanBuilding}
        setNewPlanBuilding={data.setNewPlanBuilding}
        newPlanSvg={data.newPlanSvg}
        setNewPlanSvg={data.setNewPlanSvg}
        newPlanImageUrl={data.newPlanImageUrl}
        setNewPlanImageUrl={data.setNewPlanImageUrl}
        handleCreatePlan={actions.handleCreatePlan}
      />

      {data.plans.length === 0 || !data.planDetail ? (
        <EmptyState
          icon={FolderIcon}
          title="Nessuna planimetria disponibile"
          description="Carica almeno una planimetria a database per abilitare il posizionamento dei dispositivi."
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[260px_1fr]">
          <FloorPlanList plans={data.plans} selectedPlanId={data.selectedPlanId} setSelectedPlanId={data.setSelectedPlanId} />

          <FloorPlanDetailPanel
            planDetail={data.planDetail}
            deviceMap={data.deviceMap}
            unpositionedDevices={data.unpositionedDevices}
            isSavingPosition={data.isSavingPosition}
            onPositionSave={actions.handlePositionSave}
            onAddDevice={actions.handleAddDevice}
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
