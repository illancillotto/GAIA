"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  NetworkDashboardAlertsPanel,
  NetworkDashboardHero,
  NetworkDashboardOnlinePanel,
  NetworkDashboardRecentPanel,
  NetworkDashboardUnassignedPanel,
} from "@/components/network/network-dashboard-panels";
import { NetworkDeviceModal } from "@/components/network/network-device-modal";
import { NetworkModulePage } from "@/components/network/network-module-page";
import {
  createNetworkDashboardActions,
  createNetworkDashboardDeviceMatcher,
  type DashboardAssignmentFilter,
  type DashboardLifecycleFilter,
  useNetworkDashboardData,
  useNetworkDashboardFilters,
  useNetworkDashboardLoader,
  useNetworkDashboardQuerySync,
} from "@/components/network/use-network-dashboard-data";

function DashboardContent({ token }: { token: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const data = useNetworkDashboardData();
  const filters = useNetworkDashboardFilters(searchParams);
  const loadData = useNetworkDashboardLoader(token, data);

  useNetworkDashboardQuerySync(filters, router, pathname, searchParams);

  const actions = createNetworkDashboardActions(token, data, loadData);
  const matcher = createNetworkDashboardDeviceMatcher(filters);

  const activeDevicesCount = data.recentDevices.filter((device) => device.lifecycle_state === "active").length;
  const retiredDevicesCount = data.recentDevices.filter((device) => device.lifecycle_state === "retired").length;
  const assignedDevicesCount = data.recentDevices.filter((device) => Boolean(device.assigned_user_id)).length;
  const unassignedDevicesCount = data.recentDevices.filter((device) => !device.assigned_user_id && device.lifecycle_state !== "retired").length;

  return (
    <div className="page-stack">
      <NetworkDashboardHero {...data} {...actions} />

      <article className="panel-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="section-title">Filtri dashboard</p>
            <p className="section-copy">Applica gli stessi criteri ai blocchi dispositivi della panoramica.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <select
              className="form-control min-w-[190px]"
              value={filters.lifecycleFilter}
              onChange={(event) => filters.setLifecycleFilter(event.target.value as DashboardLifecycleFilter)}
            >
              <option value="all">Tutti i cicli vita</option>
              <option value="active">Attivi ({activeDevicesCount})</option>
              <option value="retired">Rotamati ({retiredDevicesCount})</option>
            </select>
            <select
              className="form-control min-w-[210px]"
              value={filters.assignmentFilter}
              onChange={(event) => filters.setAssignmentFilter(event.target.value as DashboardAssignmentFilter)}
            >
              <option value="all">Tutte le assegnazioni</option>
              <option value="assigned">Con utente ({assignedDevicesCount})</option>
              <option value="unassigned">Senza utente ({unassignedDevicesCount})</option>
            </select>
          </div>
        </div>
      </article>

      <div className="grid gap-6 xl:grid-cols-4">
        <NetworkDashboardOnlinePanel {...data} {...filters} {...matcher} />

        <NetworkDashboardUnassignedPanel {...data} {...filters} {...matcher} />

        <NetworkDashboardRecentPanel {...data} {...filters} {...matcher} />

        <NetworkDashboardAlertsPanel {...data} {...filters} {...matcher} />
      </div>

      <NetworkDeviceModal
        token={token}
        deviceId={data.selectedDeviceId}
        open={data.selectedDeviceId !== null}
        onClose={() => data.setSelectedDeviceId(null)}
        onUpdated={actions.handleDeviceUpdated}
      />
    </div>
  );
}

export default function NetworkPage() {
  return (
    <NetworkModulePage
      title="Dashboard"
      description="Vista operativa dello stato della rete LAN, degli alert aperti e dell’ultima attività di scansione."
    >
      {({ token }) => <DashboardContent token={token} />}
    </NetworkModulePage>
  );
}
