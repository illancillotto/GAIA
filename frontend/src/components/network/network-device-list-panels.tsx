"use client";

import type {
  DeviceAssignmentFilter,
  DeviceKnowledgeFilter,
  DeviceLifecycleFilter,
  NetworkDeviceActions,
  NetworkDeviceFilters,
  NetworkDeviceListState,
  NetworkDeviceSelection,
} from "@/components/network/use-network-devices-data";
import { Badge } from "@/components/ui/badge";

const KNOWLEDGE_FILTER_OPTIONS: { value: DeviceKnowledgeFilter; label: string; activeClassName: string }[] = [
  { value: "all", label: "Tutti", activeClassName: "bg-white text-gray-900 shadow-sm" },
  { value: "known", label: "Conosciuti", activeClassName: "bg-white text-[#1D4E35] shadow-sm" },
  { value: "unknown", label: "Sconosciuti", activeClassName: "bg-white text-amber-700 shadow-sm" },
  { value: "arp_unknown", label: "Da ARP", activeClassName: "bg-white text-orange-700 shadow-sm" },
];

type DeviceBulkActionsPanelProps = NetworkDeviceSelection & NetworkDeviceActions & {
  selectedDevicesCount: number;
};

export function DeviceBulkActionsPanel({
  selectedDevicesCount,
  isBulkSaving,
  applyBulkUpdate,
  setSelectedDeviceId,
  selectedIds,
  bulkLocation,
  setBulkLocation,
  bulkNote,
  setBulkNote,
  bulkMessage,
}: DeviceBulkActionsPanelProps) {
  const bulkActionsDisabled = selectedDevicesCount === 0 || isBulkSaving;

  return (
    <article className="panel-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="section-title">Azioni massive</p>
          <p className="section-copy">Seleziona piu device per accelerare la presa in carico di host sconosciuti, soprattutto quelli emersi da ARP.</p>
        </div>
        <Badge variant={selectedDevicesCount > 0 ? "warning" : "neutral"}>{selectedDevicesCount} selezionati</Badge>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[auto_auto_minmax(0,260px)_minmax(0,320px)]">
        <button
          className="btn-secondary"
          type="button"
          disabled={bulkActionsDisabled}
          onClick={() => void applyBulkUpdate({ is_known_device: true })}
        >
          Segna come noti
        </button>
        <button
          className="btn-secondary"
          type="button"
          disabled={bulkActionsDisabled}
          onClick={() => setSelectedDeviceId(selectedIds[0])}
        >
          Apri primo selezionato
        </button>
        <div className="flex gap-2">
          <input
            className="form-control"
            value={bulkLocation}
            onChange={(event) => setBulkLocation(event.target.value)}
            placeholder="Location comune"
          />
          <button
            className="btn-secondary whitespace-nowrap"
            type="button"
            disabled={bulkActionsDisabled || !bulkLocation.trim()}
            onClick={() => void applyBulkUpdate({ location_hint: bulkLocation.trim() })}
          >
            Imposta location
          </button>
        </div>
        <div className="flex gap-2">
          <input
            className="form-control"
            value={bulkNote}
            onChange={(event) => setBulkNote(event.target.value)}
            placeholder="Nota operativa da aggiungere"
          />
          <button
            className="btn-secondary whitespace-nowrap"
            type="button"
            disabled={bulkActionsDisabled || !bulkNote.trim()}
            onClick={() => void applyBulkUpdate({ notes_append: bulkNote.trim() })}
          >
            Aggiungi nota
          </button>
        </div>
      </div>
      {bulkMessage ? <p className="mt-3 text-sm text-emerald-700">{bulkMessage}</p> : null}
    </article>
  );
}

type DeviceKnowledgeFilterBarProps = NetworkDeviceFilters & NetworkDeviceActions;

export function DeviceKnowledgeFilterBar({
  knowledgeFilter,
  setKnowledgeFilter,
  updateFilter,
}: DeviceKnowledgeFilterBarProps) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-1">
        {KNOWLEDGE_FILTER_OPTIONS.map((option) => (
          <button
            key={option.value}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
              knowledgeFilter === option.value ? option.activeClassName : "text-gray-600 hover:text-gray-900"
            }`}
            type="button"
            onClick={() => updateFilter(setKnowledgeFilter, option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500">Filtra rapidamente l&apos;inventario tra dispositivi censiti, sconosciuti e host emersi dalla discovery ARP da censire.</p>
    </div>
  );
}

type DeviceFilterFieldsProps = NetworkDeviceListState & NetworkDeviceFilters & NetworkDeviceActions & {
  availableDeviceTypes: string[];
  availableVendors: string[];
};

export function DeviceFilterFields({
  items,
  total,
  updateFilter,
  search,
  setSearch,
  status,
  setStatus,
  lifecycleFilter,
  setLifecycleFilter,
  assignmentFilter,
  setAssignmentFilter,
  deviceType,
  setDeviceType,
  availableDeviceTypes,
  vendor,
  setVendor,
  availableVendors,
}: DeviceFilterFieldsProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_180px_190px_190px_220px_220px_auto]">
      <input
        className="form-control"
        value={search}
        onChange={(event) => updateFilter(setSearch, event.target.value)}
        placeholder="Cerca per IP, hostname, MAC, label o note"
      />
      <select className="form-control" value={status} onChange={(event) => updateFilter(setStatus, event.target.value)}>
        <option value="">Tutti gli stati</option>
        <option value="online">Online</option>
        <option value="offline">Offline</option>
      </select>
      <select className="form-control" value={lifecycleFilter} onChange={(event) => updateFilter(setLifecycleFilter, event.target.value as DeviceLifecycleFilter)}>
        <option value="all">Tutti i cicli vita</option>
        <option value="active">Attivi</option>
        <option value="retired">Rotamati</option>
      </select>
      <select className="form-control" value={assignmentFilter} onChange={(event) => updateFilter(setAssignmentFilter, event.target.value as DeviceAssignmentFilter)}>
        <option value="all">Tutte le assegnazioni</option>
        <option value="assigned">Con utente</option>
        <option value="unassigned">Senza utente</option>
      </select>
      <select className="form-control" value={deviceType} onChange={(event) => updateFilter(setDeviceType, event.target.value)}>
        <option value="">Tutti i tipi</option>
        {availableDeviceTypes.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
      <select className="form-control" value={vendor} onChange={(event) => updateFilter(setVendor, event.target.value)}>
        <option value="">Tutti i vendor</option>
        {availableVendors.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
      <div className="flex items-center rounded-lg bg-gray-50 px-4 text-sm text-gray-500">
        <span>{items.length} visualizzati · {total} totali</span>
      </div>
    </div>
  );
}
