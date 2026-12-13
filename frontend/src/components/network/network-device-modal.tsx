"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import { NetworkDeviceFormPanel } from "@/components/network/network-device-modal-form";
import { NetworkDeviceOverviewColumn } from "@/components/network/network-device-modal-overview";
import { NetworkDeviceTrafficPanel } from "@/components/network/network-device-modal-traffic";
import {
  createNetworkDeviceActions,
  useNetworkDeviceAssignees,
  useNetworkDeviceDetailLoader,
  useNetworkDeviceFormState,
} from "@/components/network/use-network-device-modal-form";
import { useNetworkTrackedSubjects } from "@/components/network/use-network-tracked-subjects";
import { Badge } from "@/components/ui/badge";
import { ChevronRightIcon } from "@/components/ui/icons";
import type { NetworkDevice } from "@/types/api";

type NetworkDeviceModalProps = {
  token: string;
  deviceId: number | null;
  open: boolean;
  onClose: () => void;
  onUpdated?: (device: NetworkDevice) => void;
};

function resolveDeviceLabel(selectedDevice: NetworkDevice | null) {
  return selectedDevice?.resolved_label || selectedDevice?.display_name || selectedDevice?.hostname || selectedDevice?.ip_address;
}

function DeviceHistoryColumn({ label, isEmpty, emptyMessage, children }: { label: string; isEmpty: boolean; emptyMessage: string; children: ReactNode }) {
  return (
    <div>
      <p className="label-caption">{label}</p>
      <div className="mt-3 space-y-3">
        {children}
        {isEmpty ? <p className="text-sm text-gray-500">{emptyMessage}</p> : null}
      </div>
    </div>
  );
}

export function NetworkDeviceModal({ token, deviceId, open, onClose, onUpdated }: NetworkDeviceModalProps) {
  const form = useNetworkDeviceFormState();
  const tracking = useNetworkTrackedSubjects(token, 168, open);
  useNetworkDeviceDetailLoader(form, token, deviceId, open);
  useNetworkDeviceAssignees(form.setApplicationUsers, token, open);
  const actions = createNetworkDeviceActions(form, token, onUpdated);

  if (!open || !deviceId) {
    return null;
  }

  const selectedDevice = form.selectedDevice;
  const deviceLabel = resolveDeviceLabel(selectedDevice);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm">
      <div className="max-h-[94vh] w-full max-w-[92rem] overflow-y-auto rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
        <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-gray-100 bg-white px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Dettaglio dispositivo</p>
            <h2 className="mt-2 text-2xl font-semibold text-gray-900">
              {deviceLabel || `Dispositivo #${deviceId}`}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="text-sm text-gray-500">Vista rapida senza lasciare il contesto operativo.</p>
              {selectedDevice?.lifecycle_state === "retired" ? <Badge variant="neutral">Rotamato</Badge> : null}
            </div>
          </div>
          <button className="btn-secondary" type="button" onClick={onClose}>
            Chiudi
          </button>
        </div>

        <div className="px-6 py-6">
          {form.isLoadingDetail ? (
            <p className="text-sm text-gray-500">Caricamento dettaglio dispositivo.</p>
          ) : form.detailError ? (
            <p className="text-sm text-red-600">{form.detailError}</p>
          ) : selectedDevice ? (
            <div className="space-y-6">
              <div className="grid gap-6 xl:grid-cols-[1.35fr_0.85fr]">
                <NetworkDeviceOverviewColumn selectedDevice={selectedDevice} deviceLabel={deviceLabel} tracking={tracking} />
                <NetworkDeviceFormPanel form={form} trackingError={tracking.trackingError} actions={actions} />
              </div>

              <NetworkDeviceTrafficPanel selectedDevice={selectedDevice} tracking={tracking} />

              <article className="panel-card">
                <details key={selectedDevice.id} className="group">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0">
                      <p className="section-title">Posizionamento e storico</p>
                      <p className="section-copy">Ultime posizioni note e snapshot recenti del dispositivo.</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 pt-0.5 text-xs text-gray-500">
                      <span>
                        {selectedDevice.positions.length} posiz.
                        {" · "}
                        {selectedDevice.scan_history.length} snapshot
                      </span>
                      <ChevronRightIcon className="h-4 w-4 text-gray-400 transition-transform group-open:rotate-90" />
                    </div>
                  </summary>
                  <div className="mt-4 grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
                    <DeviceHistoryColumn
                      label="Posizioni planimetria"
                      isEmpty={selectedDevice.positions.length === 0}
                      emptyMessage="Nessuna posizione registrata."
                    >
                      {selectedDevice.positions.map((position) => (
                        <div key={position.id} className="rounded-lg border border-gray-100 px-4 py-3 text-sm text-gray-700">
                          <p className="font-medium text-gray-900">Planimetria #{position.floor_plan_id}</p>
                          <p className="mt-1">Coordinate: {position.x}, {position.y}</p>
                          <p className="mt-1">{position.label || "Etichetta non impostata"}</p>
                        </div>
                      ))}
                    </DeviceHistoryColumn>
                    <DeviceHistoryColumn
                      label="Ultimi snapshot"
                      isEmpty={selectedDevice.scan_history.length === 0}
                      emptyMessage="Nessuno snapshot disponibile."
                    >
                      {selectedDevice.scan_history.map((entry) => (
                        <div key={`${entry.scan_id}-${entry.observed_at}`} className="rounded-lg border border-gray-100 px-4 py-3">
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-medium text-gray-900">Snapshot #{entry.scan_id}</p>
                            <NetworkStatusBadge status={entry.status} />
                          </div>
                          <p className="mt-1 text-xs text-gray-500">{new Date(entry.observed_at).toLocaleString("it-IT")}</p>
                          <p className="mt-2 text-xs text-gray-500">{entry.resolved_label || entry.assigned_user_label || entry.hostname || entry.ip_address} · {entry.ip_address} · {entry.open_ports || "porte n/d"}</p>
                        </div>
                      ))}
                    </DeviceHistoryColumn>
                  </div>
                </details>
              </article>

              <div className="flex justify-end">
                <Link href={`/network/devices/${selectedDevice.id}`} className="btn-secondary" onClick={onClose}>
                  Apri pagina completa
                </Link>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
