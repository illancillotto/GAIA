import Draggable from "react-draggable";

import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import { formatIpWithReference, getDeviceDisplayLabel } from "@/lib/network-device-utils";
import type { DevicePosition, NetworkDevice, NetworkFloorPlanDetail } from "@/types/api";

type PositionSaveHandler = (deviceId: number, x: number, y: number, label: string | null) => Promise<void>;

type PlacedDevice = {
  position: DevicePosition;
  device: NetworkDevice;
  positionLabel: string;
};

type FloorPlanDeviceMarkerProps = {
  placed: PlacedDevice;
  isSavingPosition: number | null;
  onPositionSave: PositionSaveHandler;
};

function FloorPlanDeviceMarker({ placed, isSavingPosition, onPositionSave }: FloorPlanDeviceMarkerProps) {
  const { position, device } = placed;
  return (
    <Draggable
      defaultPosition={{ x: position.x, y: position.y }}
      onStop={(_, data) => {
        void onPositionSave(position.device_id, data.x, data.y, position.label);
      }}
    >
      <div className="absolute left-0 top-0 cursor-move">
        <div
          className={`group relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-white shadow ${
            device.status === "online" ? "bg-green-600" : "bg-red-600"
          }`}
        >
          <span className="sr-only">{device.resolved_label || device.hostname || device.ip_address}</span>
          <div className="pointer-events-none absolute left-7 top-1/2 hidden w-56 -translate-y-1/2 rounded-lg border border-gray-200 bg-white p-3 text-xs shadow-lg group-hover:block">
            <p className="font-medium text-gray-900">{getDeviceDisplayLabel(device)}</p>
            <p className="mt-1 text-gray-500">{formatIpWithReference(device)}</p>
            <p className="mt-1 text-gray-500">{placed.positionLabel}</p>
            {isSavingPosition === position.device_id ? <p className="mt-2 text-[#1D4E35]">Salvataggio…</p> : null}
          </div>
        </div>
      </div>
    </Draggable>
  );
}

function PositionedDeviceCards({ placedDevices }: { placedDevices: PlacedDevice[] }) {
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {placedDevices.map(({ position, device, positionLabel }) => (
        <div key={position.id} className="rounded-lg border border-gray-100 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-gray-900">{getDeviceDisplayLabel(device)}</p>
            <NetworkStatusBadge status={device.status} />
          </div>
          <p className="mt-1 text-xs text-gray-500">{formatIpWithReference(device)}</p>
          <p className="mt-2 text-xs text-gray-500">{positionLabel}</p>
        </div>
      ))}
    </div>
  );
}

type UnpositionedDevicesSectionProps = {
  devices: NetworkDevice[];
  onAddDevice: (deviceId: number) => Promise<void>;
};

function UnpositionedDevicesSection({ devices, onAddDevice }: UnpositionedDevicesSectionProps) {
  return (
    <div className="mt-6">
      <p className="section-title">Dispositivi non posizionati</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {devices.map((device) => (
          <button
            key={device.id}
            type="button"
            className="rounded-lg border border-dashed border-gray-200 px-4 py-3 text-left transition hover:bg-gray-50"
            onClick={() => void onAddDevice(device.id)}
          >
            <p className="text-sm font-medium text-gray-900">{getDeviceDisplayLabel(device)}</p>
            <p className="mt-1 text-xs text-gray-500">{formatIpWithReference(device)}</p>
          </button>
        ))}
        {devices.length === 0 ? (
          <p className="text-sm text-gray-500">Tutti i dispositivi caricati risultano già posizionati su questa planimetria.</p>
        ) : null}
      </div>
    </div>
  );
}

type FloorPlanDetailPanelProps = {
  planDetail: NetworkFloorPlanDetail;
  deviceMap: Map<number, NetworkDevice>;
  unpositionedDevices: NetworkDevice[];
  isSavingPosition: number | null;
  onPositionSave: PositionSaveHandler;
  onAddDevice: (deviceId: number) => Promise<void>;
};

export function FloorPlanDetailPanel({
  planDetail,
  deviceMap,
  unpositionedDevices,
  isSavingPosition,
  onPositionSave,
  onAddDevice,
}: FloorPlanDetailPanelProps) {
  // Posizioni con dispositivo caricato: le posizioni orfane non sono rese ne sulla mappa ne nelle card.
  const placedDevices = planDetail.positions.flatMap((position) => {
    const device = deviceMap.get(position.device_id);
    return device ? [{ position, device, positionLabel: position.label || "Posizione non etichettata" }] : [];
  });

  return (
    <article className="panel-card">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="section-title">{planDetail.name}</p>
          <p className="section-copy">
            {planDetail.building || "Edificio n/d"} · Piano {planDetail.floor_label}
          </p>
        </div>
        <p className="text-xs text-gray-400">Drag-and-drop con persistenza su database</p>
      </div>

      <div className="relative h-[540px] overflow-hidden rounded-xl border border-gray-100 bg-[linear-gradient(135deg,#F7FAF8_0%,#EDF3EE_100%)]">
        {planDetail.image_url ? (
          <div
            aria-label={planDetail.name}
            className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-45"
            style={{ backgroundImage: `url(${planDetail.image_url})` }}
          />
        ) : null}
        {planDetail.svg_content ? (
          <div className="absolute inset-0 opacity-40" dangerouslySetInnerHTML={{ __html: planDetail.svg_content }} />
        ) : null}

        {placedDevices.map((placed) => (
          <FloorPlanDeviceMarker
            key={`${placed.position.id}-${placed.position.x}-${placed.position.y}`}
            placed={placed}
            isSavingPosition={isSavingPosition}
            onPositionSave={onPositionSave}
          />
        ))}
      </div>

      <PositionedDeviceCards placedDevices={placedDevices} />

      <UnpositionedDevicesSection devices={unpositionedDevices} onAddDevice={onAddDevice} />
    </article>
  );
}
