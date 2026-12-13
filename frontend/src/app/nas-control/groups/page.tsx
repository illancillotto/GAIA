"use client";

import type { Dispatch, SetStateAction } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { TableFilters } from "@/components/table/table-filters";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { SearchIcon } from "@/components/ui/icons";
import type { NasGroup } from "@/types/api";

import { GroupCard, type GroupPermissionStats } from "./group-card";
import {
  isSynologyServiceGroup,
  isSystemGroup,
  useNasGroupsData,
  type GroupScopeFilter,
  type SnapshotFilter,
} from "./use-nas-groups-data";

type GroupFiltersProps = {
  searchTerm: string;
  setSearchTerm: Dispatch<SetStateAction<string>>;
  snapshotFilter: SnapshotFilter;
  setSnapshotFilter: Dispatch<SetStateAction<SnapshotFilter>>;
  scopeFilter: GroupScopeFilter;
  setScopeFilter: Dispatch<SetStateAction<GroupScopeFilter>>;
  showSynologyServiceGroups: boolean;
  setShowSynologyServiceGroups: Dispatch<SetStateAction<boolean>>;
};

function GroupFilters({
  searchTerm,
  setSearchTerm,
  snapshotFilter,
  setSnapshotFilter,
  scopeFilter,
  setScopeFilter,
  showSynologyServiceGroups,
  setShowSynologyServiceGroups,
}: GroupFiltersProps) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Filtri</p>
        <p className="section-copy">Ricerca su nome e descrizione con filtro snapshot e separazione tra gruppi operativi e tecnici.</p>
      </div>
      <TableFilters>
        <label className="text-sm font-medium text-gray-700">
          Cerca
          <input
            className="form-control mt-1"
            type="text"
            placeholder="Es. administrators, protocollo"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </label>
        <label className="text-sm font-medium text-gray-700">
          Snapshot
          <select
            className="form-control mt-1"
            value={snapshotFilter}
            onChange={(event) => setSnapshotFilter(event.target.value as SnapshotFilter)}
          >
            <option value="all">Tutti</option>
            <option value="with-snapshot">Con snapshot</option>
            <option value="without-snapshot">Senza snapshot</option>
          </select>
        </label>
        <label className="text-sm font-medium text-gray-700">
          Tipologia
          <select
            className="form-control mt-1"
            value={scopeFilter}
            onChange={(event) => setScopeFilter(event.target.value as GroupScopeFilter)}
          >
            <option value="operational">Solo gruppi operativi</option>
            <option value="all">Tutti i gruppi</option>
          </select>
        </label>
        <label className="flex items-center gap-3 self-end rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">
          <input
            checked={showSynologyServiceGroups}
            className="h-4 w-4 rounded border-gray-300 text-[#1D4E35] focus:ring-[#1D4E35]"
            onChange={(event) => setShowSynologyServiceGroups(event.target.checked)}
            type="checkbox"
          />
          Mostra gruppi Synology
        </label>
      </TableFilters>
    </article>
  );
}

type GroupListProps = {
  filteredGroups: NasGroup[];
  permissionStatsByGroup: Map<string, GroupPermissionStats>;
};

function GroupList({ filteredGroups, permissionStatsByGroup }: GroupListProps) {
  return filteredGroups.length === 0 ? (
    <EmptyState
      icon={SearchIcon}
      title="Nessun gruppo trovato"
      description="Nessun gruppo corrisponde ai filtri selezionati."
    />
  ) : (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {filteredGroups.map((group) => (
        <GroupCard
          key={group.id}
          group={group}
          isSystem={isSystemGroup(group)}
          isSynologyService={isSynologyServiceGroup(group)}
          stats={permissionStatsByGroup.get(group.name)!}
        />
      ))}
    </div>
  );
}

export default function GroupsPage() {
  const data = useNasGroupsData();

  return (
    <ProtectedPage
      title="Gruppi NAS"
      description="Vista dei gruppi presenti nel dominio sincronizzato con focus operativo sui gruppi utili all’audit."
      breadcrumb="NAS Control"
    >
      {data.error ? <p className="text-sm text-red-600">{data.error}</p> : null}

      <div className="surface-grid">
        <MetricCard label="Gruppi operativi" value={data.operationalGroupCount} sub="Gruppi rilevanti per audit e dominio" />
        <MetricCard label="Gruppi di sistema" value={data.systemGroupCount} sub="Gruppi tecnici o di servizio NAS" variant="warning" />
        <MetricCard label="Con snapshot" value={data.snapshotGroupCount} sub="Visti almeno una volta" />
        <MetricCard
          label="Con descrizione"
          value={data.groups.filter((item) => Boolean(item.description)).length}
          sub="Gruppi con metadata descrittivi"
        />
        <MetricCard label="Senza snapshot" value={data.groups.length - data.snapshotGroupCount} sub="Da verificare nei cicli sync" />
      </div>

      <GroupFilters
        searchTerm={data.searchTerm}
        setSearchTerm={data.setSearchTerm}
        snapshotFilter={data.snapshotFilter}
        setSnapshotFilter={data.setSnapshotFilter}
        scopeFilter={data.scopeFilter}
        setScopeFilter={data.setScopeFilter}
        showSynologyServiceGroups={data.showSynologyServiceGroups}
        setShowSynologyServiceGroups={data.setShowSynologyServiceGroups}
      />

      <GroupList filteredGroups={data.filteredGroups} permissionStatsByGroup={data.permissionStatsByGroup} />
    </ProtectedPage>
  );
}
