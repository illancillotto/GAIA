import type { ReactNode } from "react";

import type { DeviceDetailState } from "@/app/network/devices/[id]/use-device-detail-state";
import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import { Badge } from "@/components/ui/badge";
import { formatIpWithReference } from "@/lib/network-device-utils";
import type { NetworkAssignedUserSummary, NetworkDevice } from "@/types/api";

export function DeviceDetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="label-caption">{label}</dt>
      <dd className="mt-1 text-sm text-gray-800">{children}</dd>
    </div>
  );
}

export function DeviceField({ label, value }: { label: string; value: string | null | undefined }) {
  return <DeviceDetailItem label={label}>{value || "n/d"}</DeviceDetailItem>;
}

function DeviceTextField({
  label,
  value,
  onValueChange,
  placeholder,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      {label}
      <input className="form-control mt-1" value={value} onChange={(event) => onValueChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

function DeviceCheckboxField({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-3 text-sm font-medium text-gray-700 md:col-span-2">
      <input checked={checked} onChange={(event) => onCheckedChange(event.target.checked)} type="checkbox" />
      {label}
    </label>
  );
}

export function DeviceIdentityPanel({ device, adminUrl }: { device: NetworkDevice; adminUrl: string | null }) {
  return (
    <article className="panel-card">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="section-title">Identità dispositivo</p>
          <p className="mt-1 text-lg font-medium text-gray-900">{device.resolved_label || device.display_name || device.hostname || device.ip_address}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="text-sm text-gray-500">{device.asset_label || device.dns_name || "Nessuna label assegnata"}</p>
            {device.lifecycle_state === "retired" ? <Badge variant="neutral">Rotamato</Badge> : null}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Fonte label: {device.label_source === "application_user" ? "utente applicativo" : device.label_source}
          </p>
          {adminUrl ? (
            <a href={adminUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm font-medium text-[#1D4E35] underline underline-offset-4">
              Apri pagina admin
            </a>
          ) : null}
        </div>
        <NetworkStatusBadge status={device.status} />
      </div>
      <DeviceIdentityFields device={device} adminUrl={adminUrl} />
    </article>
  );
}

function DeviceIdentityFields({ device, adminUrl }: { device: NetworkDevice; adminUrl: string | null }) {
  return (
    <dl className="mt-5 grid gap-4 md:grid-cols-2">
      <DeviceDetailItem label="IP">{formatIpWithReference(device)}</DeviceDetailItem>
      <DeviceField label="Nome assegnato" value={device.resolved_label} />
      <DeviceField label="Label locale" value={device.display_name} />
      <DeviceField label="Label dispositivo" value={device.asset_label} />
      <DeviceField label="MAC" value={device.mac_address} />
      <DeviceField label="DNS" value={device.dns_name} />
      <DeviceField label="Sorgente nome" value={device.hostname_source} />
      <DeviceField label="Vendor" value={device.vendor} />
      <DeviceField label="Modello" value={device.model_name} />
      <DeviceField label="Tipo dispositivo" value={device.device_type} />
      <DeviceField label="Sistema operativo" value={device.operating_system} />
      <DeviceField label="Porte aperte" value={device.open_ports} />
      <DeviceDetailItem label="Dispositivo conosciuto">{device.is_known_device ? "Si" : "No"}</DeviceDetailItem>
      <DeviceDetailItem label="Utente associato">
        <div className="flex flex-wrap items-center gap-2">
          <span>{device.assigned_user?.full_name || device.assigned_user?.username || "n/d"}</span>
          {device.assigned_user?.is_placeholder_profile ? <Badge variant="warning">Profilo placeholder</Badge> : null}
        </div>
      </DeviceDetailItem>
      <DeviceDetailItem label="Ciclo di vita">{device.lifecycle_state === "retired" ? "Rotamato" : "Attivo"}</DeviceDetailItem>
      <DeviceDetailItem label="Data rotamazione">{device.retired_at ? new Date(device.retired_at).toLocaleString("it-IT") : "n/d"}</DeviceDetailItem>
      <DeviceField label="Interno" value={device.assigned_user?.phone_extension} />
      <DeviceDetailItem label="Stato profilo">
        {device.assigned_user ? (device.assigned_user.is_active ? "Attivo" : "Inattivo") : "n/d"}
      </DeviceDetailItem>
      <div>
        <dt className="label-caption">Pagina admin</dt>
        <dd className="mt-1 break-all text-sm text-gray-800">
          {adminUrl ? (
            <a href={adminUrl} target="_blank" rel="noreferrer" className="text-[#1D4E35] underline underline-offset-4">
              {adminUrl}
            </a>
          ) : (
            "n/d"
          )}
        </dd>
      </div>
      <DeviceField label="Posizione" value={device.location_hint} />
    </dl>
  );
}

export function DevicePositionsHistoryPanel({ device }: { device: NetworkDevice }) {
  return (
    <article className="panel-card xl:col-span-2">
      <div className="mb-4">
        <p className="section-title">Posizionamento e storico</p>
        <p className="section-copy">Posizioni registrate sulle planimetrie e ultimi snapshot nei quali il dispositivo è stato osservato.</p>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <div>
          <p className="label-caption">Posizioni planimetria</p>
          <div className="mt-3 space-y-3">
            {device.positions.map((position) => (
              <div key={position.id} className="rounded-lg border border-gray-100 px-4 py-3 text-sm text-gray-700">
                <p className="font-medium text-gray-900">Planimetria #{position.floor_plan_id}</p>
                <p className="mt-1">Coordinate: {position.x}, {position.y}</p>
                <p className="mt-1">{position.label || "Etichetta non impostata"}</p>
              </div>
            ))}
            {device.positions.length === 0 ? <p className="text-sm text-gray-500">Nessuna posizione registrata.</p> : null}
          </div>
        </div>
        <div>
          <p className="label-caption">Ultimi snapshot</p>
          <div className="mt-3 space-y-3">
            {device.scan_history.map((entry) => (
              <div key={`${entry.scan_id}-${entry.observed_at}`} className="rounded-lg border border-gray-100 px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-gray-900">Snapshot #{entry.scan_id}</p>
                  <NetworkStatusBadge status={entry.status} />
                </div>
                <p className="mt-1 text-xs text-gray-500">{new Date(entry.observed_at).toLocaleString("it-IT")}</p>
                <p className="mt-2 text-xs text-gray-500">{entry.resolved_label || entry.assigned_user_label || entry.hostname || entry.ip_address} · {entry.ip_address} · {entry.open_ports || "porte n/d"}</p>
              </div>
            ))}
            {device.scan_history.length === 0 ? <p className="text-sm text-gray-500">Nessuno snapshot disponibile.</p> : null}
          </div>
        </div>
      </div>
    </article>
  );
}

export function DeviceMetadataFields({
  assignedUserId,
  setAssignedUserId,
  lifecycleState,
  setLifecycleState,
  displayName,
  setDisplayName,
  assetLabel,
  setAssetLabel,
  modelName,
  setModelName,
  deviceType,
  setDeviceType,
  operatingSystem,
  setOperatingSystem,
  locationHint,
  setLocationHint,
  notes,
  setNotes,
  isKnownDevice,
  setIsKnownDevice,
  isMonitored,
  setIsMonitored,
  sortedUsers,
}: DeviceDetailState & { sortedUsers: NetworkAssignedUserSummary[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <label className="block text-sm font-medium text-gray-700">
        Detentore
        <select
          className="form-control mt-1"
          value={assignedUserId}
          onChange={(event) => setAssignedUserId(event.target.value)}
          disabled={lifecycleState === "retired"}
        >
          <option value="">Nessun utente assegnato</option>
          {sortedUsers.map((user) => (
            <option key={user.id} value={user.id}>
              {(user.full_name || user.username) + (user.is_active ? "" : " · inattivo")}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Stato apparato
        <select
          className="form-control mt-1"
          value={lifecycleState}
          onChange={(event) => setLifecycleState(event.target.value as "active" | "retired")}
        >
          <option value="active">Attivo</option>
          <option value="retired">Rotamato</option>
        </select>
      </label>
      <DeviceTextField label="Nome dispositivo" value={displayName} onValueChange={setDisplayName} placeholder="es. Switch Core Piano Terra" />
      <DeviceTextField label="Label dispositivo" value={assetLabel} onValueChange={setAssetLabel} placeholder="es. SW-PT-01" />
      <DeviceTextField label="Modello" value={modelName} onValueChange={setModelName} placeholder="es. CRS326-24G-2S+, DS920+, LaserJet M404" />
      <DeviceTextField label="Tipo dispositivo" value={deviceType} onValueChange={setDeviceType} placeholder="es. switch, printer, server" />
      <DeviceTextField label="Sistema operativo" value={operatingSystem} onValueChange={setOperatingSystem} placeholder="es. Windows 11, RouterOS, Synology DSM" />
      <label className="block text-sm font-medium text-gray-700 md:col-span-2">
        Posizione / ufficio
        <input className="form-control mt-1" value={locationHint} onChange={(event) => setLocationHint(event.target.value)} placeholder="es. CED piano terra, ufficio protocollo, corridoio rack" />
      </label>
      <label className="block text-sm font-medium text-gray-700 md:col-span-2">
        Note
        <textarea className="form-control mt-1 min-h-28" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Annotazioni utili per riconoscere o gestire il dispositivo." />
      </label>
      <DeviceCheckboxField label="Dispositivo conosciuto" checked={isKnownDevice} onCheckedChange={setIsKnownDevice} />
      <DeviceCheckboxField label="Monitoraggio attivo" checked={isMonitored} onCheckedChange={setIsMonitored} />
    </div>
  );
}

export function DeviceLifecycleResetButton({
  label,
  lifecycle,
  setAssignedUserId,
  setLifecycleState,
  isSaving,
}: DeviceDetailState & { label: string; lifecycle: "active" | "retired" }) {
  return (
    <button
      className="btn-secondary"
      type="button"
      onClick={() => {
        setAssignedUserId("");
        setLifecycleState(lifecycle);
      }}
      disabled={isSaving}
    >
      {label}
    </button>
  );
}
