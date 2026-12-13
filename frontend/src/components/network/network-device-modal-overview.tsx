"use client";

import type { ReactNode } from "react";

import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import { NetworkTrackToggle } from "@/components/network/network-track-toggle";
import type { useNetworkTrackedSubjects } from "@/components/network/use-network-tracked-subjects";
import { Badge } from "@/components/ui/badge";
import { buildDeviceTrackingKey, formatIpWithReference, getNetworkDeviceAdminUrl, isPrivateNetworkIp } from "@/lib/network-device-utils";
import type { NetworkDevice } from "@/types/api";

export type NetworkDeviceTracking = ReturnType<typeof useNetworkTrackedSubjects>;

function getIpInfoUrl(ipAddress: string) {
  return `https://www.whatismyip.com/ip/${encodeURIComponent(ipAddress)}/`;
}

export function IpInfoLink({ ipAddress }: { ipAddress: string }) {
  return (
    <a
      href={getIpInfoUrl(ipAddress)}
      target="_blank"
      rel="noreferrer"
      className="rounded-full border border-[#d6e5db] bg-white px-3 py-1 text-xs font-medium text-[#1D4E35] transition hover:bg-[#f3f8f5]"
    >
      Info IP
    </a>
  );
}

function DeviceDetailField({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <dt className="label-caption">{label}</dt>
      <dd className="mt-1 text-sm text-gray-800">{children}</dd>
    </div>
  );
}

function DeviceOptionalTextField({ label, value }: { label: string; value: string | null | undefined }) {
  return <DeviceDetailField label={label}>{value || "n/d"}</DeviceDetailField>;
}

function NetworkDeviceIdentityFields({ selectedDevice, adminUrl }: { selectedDevice: NetworkDevice; adminUrl: string | null }) {
  return (
    <dl className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
      <div>
        <dt className="label-caption">IP</dt>
        <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-800">
          <span>{formatIpWithReference(selectedDevice)}</span>
          {selectedDevice.ip_address && !isPrivateNetworkIp(selectedDevice.ip_address) ? <IpInfoLink ipAddress={selectedDevice.ip_address} /> : null}
        </dd>
      </div>
      <DeviceOptionalTextField label="MAC" value={selectedDevice.mac_address} />
      <DeviceOptionalTextField label="Vendor" value={selectedDevice.vendor} />
      <DeviceOptionalTextField label="Modello" value={selectedDevice.model_name} />
      <DeviceOptionalTextField label="Tipo dispositivo" value={selectedDevice.device_type} />
      <DeviceOptionalTextField label="Sistema operativo" value={selectedDevice.operating_system} />
      <DeviceOptionalTextField label="Hostname" value={selectedDevice.hostname} />
      <DeviceOptionalTextField label="Sorgente nome" value={selectedDevice.hostname_source} />
      <DeviceDetailField label="Utente associato">
        <div className="flex flex-wrap items-center gap-2">
          <span>{selectedDevice.assigned_user?.full_name || selectedDevice.assigned_user?.username || "n/d"}</span>
          {selectedDevice.assigned_user?.is_placeholder_profile ? (
            <Badge variant="warning">Profilo placeholder</Badge>
          ) : null}
        </div>
      </DeviceDetailField>
      <DeviceDetailField label="Ciclo di vita">
        {selectedDevice.lifecycle_state === "retired" ? "Rotamato" : "Attivo"}
      </DeviceDetailField>
      <DeviceDetailField label="Data rotamazione">
        {selectedDevice.retired_at ? new Date(selectedDevice.retired_at).toLocaleString("it-IT") : "n/d"}
      </DeviceDetailField>
      <DeviceOptionalTextField label="Interno" value={selectedDevice.assigned_user?.phone_extension} />
      <DeviceDetailField label="Stato profilo">
        {selectedDevice.assigned_user
          ? selectedDevice.assigned_user.is_active
            ? "Attivo"
            : "Inattivo"
          : "n/d"}
      </DeviceDetailField>
      <DeviceOptionalTextField label="Porte aperte" value={selectedDevice.open_ports} />
      <DeviceDetailField label="Dispositivo conosciuto">{selectedDevice.is_known_device ? "Si" : "No"}</DeviceDetailField>
      <div>
        <dt className="label-caption">Pagina admin</dt>
        <dd className="mt-1 text-sm text-gray-800 break-all">
          {adminUrl ? (
            <a href={adminUrl} target="_blank" rel="noreferrer" className="text-[#1D4E35] underline underline-offset-4">
              {adminUrl}
            </a>
          ) : (
            "n/d"
          )}
        </dd>
      </div>
      <DeviceOptionalTextField label="Posizione" value={selectedDevice.location_hint} />
    </dl>
  );
}

const TIMELINE_FIELD_CLASS = "rounded-xl bg-gray-50 px-4 py-3";

type NetworkDeviceOverviewColumnProps = {
  selectedDevice: NetworkDevice;
  deviceLabel: string | null | undefined;
  tracking: NetworkDeviceTracking;
};

export function NetworkDeviceOverviewColumn({ selectedDevice, deviceLabel, tracking }: NetworkDeviceOverviewColumnProps) {
  const adminUrl = getNetworkDeviceAdminUrl(selectedDevice);
  const trackedDeviceSubject = tracking.trackedSubjectMap.get(buildDeviceTrackingKey(selectedDevice.id));

  return (
    <div className="space-y-6">
      <article className="panel-card min-h-0">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="section-title">Identità dispositivo</p>
            <p className="mt-1 text-lg font-medium text-gray-900">
              {deviceLabel}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {selectedDevice.asset_label || selectedDevice.dns_name || "Nessuna label assegnata"}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Fonte label: {selectedDevice.label_source === "application_user" ? "utente applicativo" : selectedDevice.label_source}
            </p>
            {adminUrl ? (
              <a
                href={adminUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex text-sm font-medium text-[#1D4E35] underline underline-offset-4"
              >
                Apri pagina admin
              </a>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <NetworkTrackToggle
              tracked={Boolean(trackedDeviceSubject)}
              label={trackedDeviceSubject ? "Device tracciato" : "Traccia device"}
              busy={tracking.trackingBusyKey === buildDeviceTrackingKey(selectedDevice.id)}
              onClick={() =>
                void tracking.handleTrack(buildDeviceTrackingKey(selectedDevice.id), {
                  entity_type: "device",
                  device_id: selectedDevice.id,
                  label: selectedDevice.resolved_label,
                })
              }
            />
            <NetworkStatusBadge status={selectedDevice.status} />
          </div>
        </div>
        <NetworkDeviceIdentityFields selectedDevice={selectedDevice} adminUrl={adminUrl} />
      </article>

      <article className="panel-card min-h-0">
        <p className="section-title">Timeline monitoraggio</p>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <DeviceDetailField className={TIMELINE_FIELD_CLASS} label="Prima rilevazione">
            {new Date(selectedDevice.first_seen_at).toLocaleString("it-IT")}
          </DeviceDetailField>
          <DeviceDetailField className={TIMELINE_FIELD_CLASS} label="Ultima rilevazione">
            {new Date(selectedDevice.last_seen_at).toLocaleString("it-IT")}
          </DeviceDetailField>
          <DeviceDetailField className={TIMELINE_FIELD_CLASS} label="Ultimo scan">
            {selectedDevice.last_scan_id ? `Snapshot #${selectedDevice.last_scan_id}` : "n/d"}
          </DeviceDetailField>
          <DeviceDetailField className={TIMELINE_FIELD_CLASS} label="Monitorato">
            {selectedDevice.is_monitored ? "Si" : "No"}
          </DeviceDetailField>
        </dl>
      </article>
    </div>
  );
}
