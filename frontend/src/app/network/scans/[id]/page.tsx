"use client";

import { useParams } from "next/navigation";
import type { Dispatch, ReactNode, SetStateAction } from "react";

import {
  useFilteredDiffChanges,
  useFilteredSnapshotDevices,
  useScanDetailData,
} from "@/app/network/scans/[id]/use-scan-detail-data";
import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { NetworkModulePage } from "@/components/network/network-module-page";
import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import { formatIpWithReference } from "@/lib/network-device-utils";
import type { NetworkScan, NetworkScanDevice, NetworkScanDiff } from "@/types/api";

const DIFF_FILTER_OPTIONS = [
  { value: "all", label: "Tutti" },
  { value: "new", label: "Nuovi" },
  { value: "missing", label: "Scomparsi" },
  { value: "changed", label: "Modificati" },
] as const;

const DEVICE_STATUS_FILTER_OPTIONS = [
  { value: "all", label: "Tutti" },
  { value: "online", label: "Online" },
  { value: "offline", label: "Offline" },
] as const;

function ScanDetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="label-caption">{label}</dt>
      <dd className="mt-1 text-sm text-gray-800">{children}</dd>
    </div>
  );
}

function ScanDiffCount({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="label-caption">{label}</p>
      <p className="mt-1 text-sm text-gray-800">{value}</p>
    </div>
  );
}

function ScanDeviceRow({ device, status, children }: { device: NetworkScanDevice; status: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-100 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-gray-900">
            {device.resolved_label || device.display_name || device.hostname || device.ip_address}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {formatIpWithReference(device)} · {device.mac_address || "MAC n/d"}
            {children}
          </p>
        </div>
        <NetworkStatusBadge status={status} />
      </div>
    </div>
  );
}

type ScanDiffToolbarProps = {
  diffSearch: string;
  setDiffSearch: Dispatch<SetStateAction<string>>;
  diffTypeFilter: "all" | "new" | "missing" | "changed";
  setDiffTypeFilter: Dispatch<SetStateAction<"all" | "new" | "missing" | "changed">>;
  comparisonScanId: number | null;
  setComparisonScanId: Dispatch<SetStateAction<number | null>>;
  comparisonCandidates: NetworkScan[];
};

function ScanDiffToolbar({
  diffSearch,
  setDiffSearch,
  diffTypeFilter,
  setDiffTypeFilter,
  comparisonScanId,
  setComparisonScanId,
  comparisonCandidates,
}: ScanDiffToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="section-title">Confronto snapshot</p>
        <p className="section-copy">Delta reale tra due scansioni salvate nello storico.</p>
      </div>
      <div className="flex w-full flex-wrap justify-end gap-3 xl:w-auto">
        <input
          className="form-control w-full xl:w-72"
          value={diffSearch}
          onChange={(event) => setDiffSearch(event.target.value)}
          placeholder="Cerca nel diff per IP, MAC o nome"
        />
        <select
          className="form-control w-full xl:w-44"
          value={diffTypeFilter}
          onChange={(event) => setDiffTypeFilter(event.target.value as "all" | "new" | "missing" | "changed")}
        >
          <option value="all">Tutte le variazioni</option>
          <option value="new">Nuovi</option>
          <option value="missing">Scomparsi</option>
          <option value="changed">Modificati</option>
        </select>
        <select
          className="form-control w-full xl:w-56"
          value={comparisonScanId ?? ""}
          onChange={(event) => setComparisonScanId(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">Nessun confronto</option>
          {comparisonCandidates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              Snapshot #{candidate.id}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

type ScanDiffResultsProps = {
  diff: NetworkScanDiff | null;
  diffTypeFilter: "all" | "new" | "missing" | "changed";
  setDiffTypeFilter: Dispatch<SetStateAction<"all" | "new" | "missing" | "changed">>;
  filteredDiffChanges: NetworkScanDiff["changes"];
};

function ScanDiffResults({
  diff,
  diffTypeFilter,
  setDiffTypeFilter,
  filteredDiffChanges,
}: ScanDiffResultsProps) {
  return diff ? (
    <>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <ScanDiffCount label="Nuovi" value={diff.summary.new_devices_count} />
        <ScanDiffCount label="Scomparsi" value={diff.summary.missing_devices_count} />
        <ScanDiffCount label="Modificati" value={diff.summary.changed_devices_count} />
      </div>
      <div className="mt-4">
        <FilterPillGroup options={DIFF_FILTER_OPTIONS} value={diffTypeFilter} onChange={setDiffTypeFilter} />
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 text-xs text-gray-500">
        <span>{filteredDiffChanges.length} variazioni mostrate</span>
      </div>
      <div className="mt-4 space-y-3">
        {filteredDiffChanges.map((change) => {
          // filteredDiffChanges keeps only changes with an after/before reference.
          const reference = (change.after || change.before)!;
          return (
            <ScanDeviceRow key={`${change.change_type}-${change.key}`} device={reference} status={change.change_type} />
          );
        })}
      </div>
      {filteredDiffChanges.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-200 px-4 py-6 text-sm text-gray-500">
          Nessuna variazione corrisponde ai filtri selezionati.
        </div>
      ) : null}
    </>
  ) : (
    <p className="mt-4 text-sm text-gray-500">Seleziona un altro snapshot per calcolare il diff.</p>
  );
}

type ScanDevicesSectionProps = {
  deviceSearch: string;
  setDeviceSearch: Dispatch<SetStateAction<string>>;
  deviceStatusFilter: "all" | "online" | "offline";
  setDeviceStatusFilter: Dispatch<SetStateAction<"all" | "online" | "offline">>;
  filteredSnapshotDevices: NetworkScanDevice[];
};

function ScanDevicesSection({
  deviceSearch,
  setDeviceSearch,
  deviceStatusFilter,
  setDeviceStatusFilter,
  filteredSnapshotDevices,
}: ScanDevicesSectionProps) {
  return (
    <article className="panel-card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="section-title">Dispositivi presenti nello snapshot</p>
          <p className="section-copy">Fotografia coerente dello stato devices al termine della scansione.</p>
        </div>
        <div className="flex w-full flex-wrap justify-end gap-3 xl:w-auto">
          <input
            className="form-control w-full xl:w-80"
            value={deviceSearch}
            onChange={(event) => setDeviceSearch(event.target.value)}
            placeholder="Cerca per IP, MAC, nome o porte"
          />
          <select
            className="form-control w-full xl:w-44"
            value={deviceStatusFilter}
            onChange={(event) => setDeviceStatusFilter(event.target.value as "all" | "online" | "offline")}
          >
            <option value="all">Tutti gli stati</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </select>
        </div>
      </div>
      <div className="mb-4">
        <FilterPillGroup options={DEVICE_STATUS_FILTER_OPTIONS} value={deviceStatusFilter} onChange={setDeviceStatusFilter} />
      </div>
      <p className="mb-4 text-xs text-gray-500">{filteredSnapshotDevices.length} dispositivi mostrati</p>
      <div className="space-y-3">
        {filteredSnapshotDevices.map((device) => (
          <ScanDeviceRow key={device.id} device={device} status={device.status}>
            {" · "}
            {device.open_ports || "porte n/d"}
          </ScanDeviceRow>
        ))}
      </div>
      {filteredSnapshotDevices.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-gray-200 px-4 py-6 text-sm text-gray-500">
          Nessun dispositivo corrisponde ai filtri selezionati.
        </div>
      ) : null}
    </article>
  );
}

function ScanDetailContent({ token, scanId }: { token: string; scanId: number }) {
  const detail = useScanDetailData(token, scanId);

  const filteredDiffChanges = useFilteredDiffChanges(detail.diff, detail.diffSearch, detail.diffTypeFilter);

  const filteredSnapshotDevices = useFilteredSnapshotDevices(detail.deviceSearch, detail.deviceStatusFilter, detail.scan);

  if (detail.loadError) {
    return (
      <article className="panel-card">
        <p className="text-sm font-medium text-red-700">Snapshot non disponibile</p>
        <p className="mt-2 text-sm text-gray-600">{detail.loadError}</p>
      </article>
    );
  }

  if (!detail.scan) {
    return <article className="panel-card text-sm text-gray-500">Caricamento snapshot in corso.</article>;
  }

  return (
    <div className="page-stack">
      <div className="grid gap-6 xl:grid-cols-2">
        <article className="panel-card">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="section-title">Informazioni snapshot</p>
              <p className="mt-1 text-lg font-medium text-gray-900">Scansione #{detail.scan.id}</p>
            </div>
            <NetworkStatusBadge status={detail.scan.status} />
          </div>
          <dl className="mt-5 grid gap-4 md:grid-cols-2">
            <ScanDetailField label="Range">{detail.scan.network_range}</ScanDetailField>
            <ScanDetailField label="Tipo">{detail.scan.scan_type}</ScanDetailField>
            <ScanDetailField label="Host scanditi">{detail.scan.hosts_scanned}</ScanDetailField>
            <ScanDetailField label="Host attivi">{detail.scan.active_hosts}</ScanDetailField>
            <ScanDetailField label="Nuovi">{detail.scan.delta.new_devices_count}</ScanDetailField>
            <ScanDetailField label="Scomparsi">{detail.scan.delta.missing_devices_count}</ScanDetailField>
          </dl>
        </article>

        <article className="panel-card">
          <p className="section-title">Audit operativo</p>
          <dl className="mt-5 space-y-4">
            <ScanDetailField label="Iniziato">{new Date(detail.scan.started_at).toLocaleString("it-IT")}</ScanDetailField>
            <ScanDetailField label="Completato">{new Date(detail.scan.completed_at).toLocaleString("it-IT")}</ScanDetailField>
            <ScanDetailField label="Avviato da">{detail.scan.initiated_by || "scheduler"}</ScanDetailField>
            <ScanDetailField label="Note">{detail.scan.notes || "Nessuna nota registrata."}</ScanDetailField>
          </dl>
        </article>
      </div>

      <article className="panel-card">
        <ScanDiffToolbar
          diffSearch={detail.diffSearch}
          setDiffSearch={detail.setDiffSearch}
          diffTypeFilter={detail.diffTypeFilter}
          setDiffTypeFilter={detail.setDiffTypeFilter}
          comparisonScanId={detail.comparisonScanId}
          setComparisonScanId={detail.setComparisonScanId}
          comparisonCandidates={detail.comparisonCandidates}
        />
        <ScanDiffResults
          diff={detail.diff}
          diffTypeFilter={detail.diffTypeFilter}
          setDiffTypeFilter={detail.setDiffTypeFilter}
          filteredDiffChanges={filteredDiffChanges}
        />
      </article>

      <ScanDevicesSection
        deviceSearch={detail.deviceSearch}
        setDeviceSearch={detail.setDeviceSearch}
        deviceStatusFilter={detail.deviceStatusFilter}
        setDeviceStatusFilter={detail.setDeviceStatusFilter}
        filteredSnapshotDevices={filteredSnapshotDevices}
      />
    </div>
  );
}

export default function NetworkScanDetailPage() {
  const params = useParams<{ id: string }>();
  const scanId = Number(params.id);

  return (
    <NetworkModulePage
      title="Dettaglio snapshot"
      description="Metadati, dispositivi osservati e differenze rispetto a una scansione precedente."
      breadcrumb={`Snapshot ${params.id}`}
    >
      {({ token }) => <ScanDetailContent token={token} scanId={scanId} />}
    </NetworkModulePage>
  );
}
