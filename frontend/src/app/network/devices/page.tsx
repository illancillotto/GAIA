"use client";

import { type ColumnDef, type SortingState } from "@tanstack/react-table";
import { useSearchParams } from "next/navigation";

import {
  DeviceBulkActionsPanel,
  DeviceFilterFields,
  DeviceKnowledgeFilterBar,
} from "@/components/network/network-device-list-panels";
import { NetworkDeviceModal } from "@/components/network/network-device-modal";
import { NetworkModulePage } from "@/components/network/network-module-page";
import { NetworkStatusBadge } from "@/components/network/network-status-badge";
import {
  createNetworkDeviceActions,
  PAGE_SIZE,
  useNetworkDeviceFilters,
  useNetworkDeviceListState,
  useNetworkDevicePageBounds,
  useNetworkDeviceSelection,
} from "@/components/network/use-network-devices-data";
import { DataTable } from "@/components/table/data-table";
import { Badge } from "@/components/ui/badge";
import { formatIpWithReference } from "@/lib/network-device-utils";
import type { NetworkDevice } from "@/types/api";

const DEFAULT_SORTING: SortingState = [
  { id: "status_order", desc: false },
  { id: "ip_address_order", desc: false },
];

function toComparableIp(ipAddress: string): number {
  const parts = ipAddress.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return (((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256) + parts[3];
}

function statusOrder(status: string): number {
  if (status === "online") {
    return 0;
  }
  if (status === "warning") {
    return 1;
  }
  return 2;
}

function sortedDistinctValues(values: (string | null)[]): string[] {
  const presentValues = values.filter((value): value is string => Boolean(value));
  return Array.from(new Set(presentValues)).sort((left, right) => left.localeCompare(right, "it"));
}

function getLastOnlineAt(device: NetworkDevice): string | null {
  const lastOnlineSnapshot = device.scan_history.find((entry) => entry.status === "online");
  const candidate = lastOnlineSnapshot?.observed_at || device.last_seen_at;
  return candidate ? new Date(candidate).toLocaleString("it-IT") : null;
}

const columns: ColumnDef<NetworkDevice>[] = [
  {
    id: "host",
    accessorFn: (row) => row.resolved_label || row.display_name || row.hostname || row.ip_address,
    header: "Host",
    sortingFn: (left, right) => {
      const leftValue = (left.original.resolved_label || left.original.display_name || left.original.hostname || left.original.ip_address).toLowerCase();
      const rightValue = (right.original.resolved_label || right.original.display_name || right.original.hostname || right.original.ip_address).toLowerCase();
      return leftValue.localeCompare(rightValue, "it");
    },
    cell: ({ row }) => (
      <div>
        <p className="font-medium text-gray-900">{row.original.resolved_label || row.original.display_name || row.original.hostname || row.original.ip_address}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {row.original.lifecycle_state === "retired" ? <Badge variant="neutral">Rotamato</Badge> : null}
          {row.original.metadata_sources?.discovery === "arp" && !row.original.is_known_device ? (
            <Badge variant="warning">Da ARP</Badge>
          ) : null}
          <span className="text-xs text-gray-500">
            {row.original.assigned_user?.username
              ? `Utente ${row.original.assigned_user.username}`
              : row.original.hostname || row.original.dns_name || "Host non risolto"}
          </span>
        </div>
        <p className="text-xs text-gray-500">{formatIpWithReference(row.original)}</p>
      </div>
    ),
  },
  {
    id: "status_order",
    accessorFn: (row) => statusOrder(row.status),
    header: "Stato",
    sortingFn: (left, right) => statusOrder(left.original.status) - statusOrder(right.original.status),
    cell: ({ row }) => (
      <div>
        <NetworkStatusBadge status={row.original.status} />
        {row.original.status === "offline" ? (
          <p className="mt-1 text-xs text-gray-500">Ultimo online: {getLastOnlineAt(row.original) || "n/d"}</p>
        ) : null}
      </div>
    ),
  },
  {
    id: "ip_address_order",
    accessorFn: (row) => toComparableIp(row.ip_address),
    header: "IP",
    sortingFn: (left, right) => toComparableIp(left.original.ip_address) - toComparableIp(right.original.ip_address),
    cell: ({ row }) => (
      <div>
        <p className="text-sm text-gray-900">{row.original.ip_address}</p>
        <p className="text-xs text-gray-500">{row.original.assigned_user?.full_name || row.original.assigned_user?.username || row.original.resolved_label}</p>
      </div>
    ),
  },
  {
    accessorKey: "mac_address",
    header: "MAC",
    cell: ({ row }) => row.original.mac_address || "n/d",
  },
  {
    accessorKey: "asset_label",
    header: "Label",
    cell: ({ row }) =>
      row.original.asset_label ? <Badge variant="info">{row.original.asset_label}</Badge> : <span className="text-gray-400">n/d</span>,
  },
  {
    accessorKey: "notes",
    header: "Note",
    cell: ({ row }) => (
      <div className="max-w-xs text-sm text-gray-700">
        {row.original.notes ? <p className="line-clamp-3">{row.original.notes}</p> : <span className="text-gray-400">n/d</span>}
      </div>
    ),
  },
  {
    accessorKey: "device_type",
    header: "Tipo",
    cell: ({ row }) => row.original.device_type || "n/d",
  },
  {
    accessorKey: "model_name",
    header: "Modello",
    cell: ({ row }) => row.original.model_name || row.original.vendor || "n/d",
  },
  {
    accessorKey: "open_ports",
    header: "Porte",
    cell: ({ row }) => row.original.open_ports || "n/d",
  },
];

function DevicesContent({ token }: { token: string }) {
  const searchParams = useSearchParams();
  const list = useNetworkDeviceListState(searchParams);
  const filters = useNetworkDeviceFilters(searchParams);
  const selection = useNetworkDeviceSelection(token, list, filters);
  const actions = createNetworkDeviceActions(token, list, selection);

  const availableDeviceTypes = sortedDistinctValues(list.items.map((item) => item.device_type));
  const availableVendors = sortedDistinctValues(list.items.map((item) => item.vendor));
  const selectedDevicesCount = selection.selectedIds.length;
  const pageCount = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  useNetworkDevicePageBounds(list, pageCount);

  const columnsWithSelection: ColumnDef<NetworkDevice>[] = [
    {
      id: "select",
      header: "",
      cell: ({ row }) => (
        <input
          type="checkbox"
          checked={selection.selectedIds.includes(row.original.id)}
          onChange={() => actions.toggleSelected(row.original.id)}
          onClick={(event) => event.stopPropagation()}
          className="h-4 w-4 rounded border-gray-300"
          aria-label={`Seleziona dispositivo ${row.original.resolved_label || row.original.ip_address}`}
        />
      ),
      enableSorting: false,
    },
    ...columns,
  ];

  return (
    <div className="page-stack">
      <DeviceBulkActionsPanel {...selection} {...actions} selectedDevicesCount={selectedDevicesCount} />
      <article className="panel-card">
        <DeviceKnowledgeFilterBar {...filters} {...actions} />
        <DeviceFilterFields {...list} {...filters} {...actions} availableDeviceTypes={availableDeviceTypes} availableVendors={availableVendors} />
        <p className="mt-3 text-xs text-gray-500">La vista usa paginazione server-side e carica {PAGE_SIZE} dispositivi per pagina.</p>
        {selection.loadError ? <p className="mt-4 text-sm text-red-600">{selection.loadError}</p> : null}
      </article>

      <DataTable
        data={list.items}
        columns={columnsWithSelection}
        initialPageSize={PAGE_SIZE}
        initialSorting={DEFAULT_SORTING}
        onRowClick={(row) => selection.setSelectedDeviceId(row.id)}
        pagination={{
          pageIndex: list.page - 1,
          pageCount,
          canPreviousPage: list.page > 1,
          canNextPage: list.page < pageCount,
          onPreviousPage: () => list.setPage((current) => Math.max(1, current - 1)),
          onNextPage: () => list.setPage((current) => Math.min(pageCount, current + 1)),
        }}
        disableSorting
      />

      <NetworkDeviceModal
        token={token}
        deviceId={selection.selectedDeviceId}
        open={selection.selectedDeviceId !== null}
        onClose={() => selection.setSelectedDeviceId(null)}
        onUpdated={actions.handleDeviceUpdated}
      />
    </div>
  );
}

export default function NetworkDevicesPage() {
  return (
    <NetworkModulePage
      title="Dispositivi"
      description="Inventario operativo dei dispositivi di rete rilevati dalle scansioni GAIA Rete."
      breadcrumb="Lista"
    >
      {({ token }) => <DevicesContent token={token} />}
    </NetworkModulePage>
  );
}