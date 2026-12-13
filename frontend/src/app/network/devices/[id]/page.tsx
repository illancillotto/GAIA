"use client";

import { useParams } from "next/navigation";

import {
  DeviceDetailItem,
  DeviceField,
  DeviceIdentityPanel,
  DeviceLifecycleResetButton,
  DeviceMetadataFields,
  DevicePositionsHistoryPanel,
} from "@/app/network/devices/[id]/device-detail-sections";
import {
  createDeviceDetailActions,
  useDeviceDetailState,
  useDeviceFormSync,
} from "@/app/network/devices/[id]/use-device-detail-state";
import { NetworkModulePage } from "@/components/network/network-module-page";

function DeviceDetailContent({ token, deviceId }: { token: string; deviceId: number }) {
  const state = useDeviceDetailState(token, deviceId);
  useDeviceFormSync(state);
  const actions = createDeviceDetailActions(state, token);

  if (state.loadError) {
    return (
      <article className="panel-card">
        <p className="text-sm font-medium text-red-700">Dispositivo non disponibile</p>
        <p className="mt-2 text-sm text-gray-600">{state.loadError}</p>
      </article>
    );
  }

  if (!state.device) {
    return <article className="panel-card text-sm text-gray-500">Caricamento dettaglio dispositivo.</article>;
  }

  const sortedUsers = [...state.applicationUsers].sort((left, right) =>
    (left.full_name || left.username).localeCompare(right.full_name || right.username, "it"),
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
      <DeviceIdentityPanel device={state.device} adminUrl={state.adminUrl} />

      <article className="panel-card">
        <p className="section-title">Timeline monitoraggio</p>
        <dl className="mt-5 space-y-4">
          <DeviceDetailItem label="Prima rilevazione">{new Date(state.device.first_seen_at).toLocaleString("it-IT")}</DeviceDetailItem>
          <DeviceDetailItem label="Ultima rilevazione">{new Date(state.device.last_seen_at).toLocaleString("it-IT")}</DeviceDetailItem>
          <DeviceDetailItem label="Ultimo scan">{state.device.last_scan_id ? `Snapshot #${state.device.last_scan_id}` : "n/d"}</DeviceDetailItem>
          <DeviceDetailItem label="Monitorato">{state.device.is_monitored ? "Si" : "No"}</DeviceDetailItem>
        </dl>
      </article>

      <article className="panel-card xl:col-span-2">
        <div className="mb-4">
          <p className="section-title">Sorgenti rilevazione</p>
          <p className="section-copy">Origine del nome e dei metadati osservati automaticamente durante le scansioni.</p>
        </div>
        <dl className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <DeviceField label="Hostname attivo" value={state.device.hostname} />
          <DeviceField label="Fonte hostname" value={state.device.hostname_source} />
          <DeviceField label="DNS" value={state.device.metadata_sources?.dns || state.device.dns_name} />
          <DeviceField label="mDNS" value={state.device.metadata_sources?.mdns} />
          <DeviceField label="NetBIOS" value={state.device.metadata_sources?.netbios} />
          <DeviceField label="SNMP community" value={state.device.metadata_sources?.snmp} />
        </dl>
      </article>

      <DevicePositionsHistoryPanel device={state.device} />

      <article className="panel-card xl:col-span-2">
        <div className="mb-4">
          <p className="section-title">Anagrafica interna</p>
          <p className="section-copy">Nome leggibile, etichetta apparato e note operative assegnate manualmente.</p>
        </div>
        {state.saveError ? <p className="mb-3 text-sm text-red-600">{state.saveError}</p> : null}
        {state.saveMessage ? <p className="mb-3 text-sm text-[#1D4E35]">{state.saveMessage}</p> : null}
        <DeviceMetadataFields {...state} sortedUsers={sortedUsers} />
        <div className="mt-4 flex justify-end">
          <div className="flex flex-wrap gap-2">
            <DeviceLifecycleResetButton {...state} label="Sgancia utente" lifecycle="active" />
            <DeviceLifecycleResetButton {...state} label="Segna come rotamato" lifecycle="retired" />
            <button className="btn-primary" onClick={() => void actions.handleSave()} type="button" disabled={state.isSaving}>
              {state.isSaving ? "Salvataggio..." : "Salva metadati"}
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}

export default function NetworkDeviceDetailPage() {
  const params = useParams<{ id: string }>();
  const deviceId = Number(params.id);

  return (
    <NetworkModulePage
      title="Dettaglio dispositivo"
      description="Scheda tecnica del dispositivo rilevato, con stato corrente e metadati osservati in scansione."
      breadcrumb={`ID ${params.id}`}
    >
      {({ token }) => <DeviceDetailContent token={token} deviceId={deviceId} />}
    </NetworkModulePage>
  );
}
