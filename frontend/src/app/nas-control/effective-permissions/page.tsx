"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import { ProtectedPage } from "@/components/app/protected-page";
import { DataTable } from "@/components/table/data-table";
import { TableFilters } from "@/components/table/table-filters";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { PermissionBadge } from "@/components/ui/permission-badge";
import { SourceTag } from "@/components/ui/source-tag";
import { SearchIcon } from "@/components/ui/icons";
import { getPermissionLevel } from "@/lib/presentation";

import {
  createEffectivePermissionsActions,
  subjectCandidatesFor,
  useEffectivePermissionsState,
  usePermissionRows,
  usePreviewFormDefaults,
  type AccessFilter,
  type EffectivePermissionsState,
  type PermissionRow,
} from "./use-effective-permissions-state";

type PreviewActions = ReturnType<typeof createEffectivePermissionsActions>;

type PreviewFormFieldsProps = Pick<
  EffectivePermissionsState,
  | "username" | "setUsername" | "users" | "groupsInput" | "setGroupsInput" | "shareName" | "setShareName" | "shares"
  | "subjectType" | "setSubjectType" | "subjectName" | "setSubjectName" | "groups" | "permissionLevel" | "setPermissionLevel"
>;

type PreviewPanelProps = PreviewFormFieldsProps &
  Pick<EffectivePermissionsState, "isDeny" | "setIsDeny" | "previewError" | "previewResults"> &
  Pick<PreviewActions, "handlePreview">;

function usePermissionColumns() {
  return useMemo<ColumnDef<PermissionRow>[]>(
    () => [
      {
        header: "Utente NAS",
        accessorKey: "nasUser",
      },
      {
        header: "Cartella",
        accessorKey: "share",
      },
      {
        header: "Permesso",
        accessorKey: "sourceSummary",
        cell: ({ row }) => (
          <PermissionBadge
            level={row.original.isDenied ? "deny" : row.original.canWrite ? "rw" : row.original.canRead ? "read" : "none"}
          />
        ),
      },
      {
        header: "Read",
        accessorKey: "canRead",
        cell: ({ row }) => (
          row.original.canRead ? <span className="font-medium text-green-600">✓</span> : <span className="text-gray-300">—</span>
        ),
      },
      {
        header: "Write",
        accessorKey: "canWrite",
        cell: ({ row }) => (
          row.original.canWrite ? <span className="font-medium text-green-600">✓</span> : <span className="text-gray-300">—</span>
        ),
      },
      {
        header: "Deny",
        accessorKey: "isDenied",
        cell: ({ row }) => (
          row.original.isDenied ? <span className="font-medium text-red-500">✗</span> : <span className="text-gray-300">—</span>
        ),
      },
      {
        header: "Origine",
        accessorKey: "sourceSummary",
        cell: ({ row }) => <SourceTag source={row.original.sourceSummary} />,
      },
    ],
    [],
  );
}

function PermissionFilters({
  searchTerm,
  setSearchTerm,
  accessFilter,
  setAccessFilter,
}: Pick<EffectivePermissionsState, "searchTerm" | "setSearchTerm" | "accessFilter" | "setAccessFilter">) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Filtri</p>
        <p className="section-copy">Ricerca su utente, cartella e origine con filtro sul tipo di accesso.</p>
      </div>
      <TableFilters>
        <label className="text-sm font-medium text-gray-700">
          Cerca
          <input
            className="form-control mt-1"
            type="text"
            placeholder="Es. administrators, EmailSaver, deny"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </label>
        <label className="text-sm font-medium text-gray-700">
          Accesso
          <select
            className="form-control mt-1"
            value={accessFilter}
            onChange={(event) => setAccessFilter(event.target.value as AccessFilter)}
          >
            <option value="all">Tutti</option>
            <option value="read">Solo lettura</option>
            <option value="write">Con scrittura</option>
            <option value="denied">Solo deny</option>
          </select>
        </label>
      </TableFilters>
    </article>
  );
}

function PreviewFormFields({
  username,
  setUsername,
  users,
  groupsInput,
  setGroupsInput,
  shareName,
  setShareName,
  shares,
  subjectType,
  setSubjectType,
  subjectName,
  setSubjectName,
  groups,
  permissionLevel,
  setPermissionLevel,
}: PreviewFormFieldsProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <label className="text-sm font-medium text-gray-700">
        Utente
        <select className="form-control mt-1" value={username} onChange={(event) => setUsername(event.target.value)}>
          {users.map((user) => (
            <option key={user.id} value={user.username}>
              {user.username}
            </option>
          ))}
        </select>
      </label>

      <label className="text-sm font-medium text-gray-700">
        Gruppi utente
        <input
          className="form-control mt-1"
          list="available-groups"
          value={groupsInput}
          onChange={(event) => setGroupsInput(event.target.value)}
        />
      </label>

      <label className="text-sm font-medium text-gray-700">
        Cartella
        <select className="form-control mt-1" value={shareName} onChange={(event) => setShareName(event.target.value)}>
          {shares.map((share) => (
            <option key={share.id} value={share.name}>
              {share.name}
            </option>
          ))}
        </select>
      </label>

      <label className="text-sm font-medium text-gray-700">
        Tipo soggetto
        <select className="form-control mt-1" value={subjectType} onChange={(event) => setSubjectType(event.target.value)}>
          <option value="group">Gruppo</option>
          <option value="user">Utente</option>
        </select>
      </label>

      <label className="text-sm font-medium text-gray-700">
        Soggetto
        <select className="form-control mt-1" value={subjectName} onChange={(event) => setSubjectName(event.target.value)}>
          {subjectCandidatesFor(subjectType, groups, users).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>

      <label className="text-sm font-medium text-gray-700">
        Livello permesso
        <select className="form-control mt-1" value={permissionLevel} onChange={(event) => setPermissionLevel(event.target.value)}>
          <option value="read">Lettura</option>
          <option value="write">Read + Write</option>
        </select>
      </label>
    </div>
  );
}

function PreviewResults({ previewResults }: Pick<EffectivePermissionsState, "previewResults">) {
  return (
    <div className="mt-5">
      {previewResults.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          title="Nessuna preview disponibile"
          description="Compila il form e avvia il calcolo per simulare una regola puntuale."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100">
          <table className="data-table">
            <thead>
              <tr>
                <th>Utente</th>
                <th>Cartella</th>
                <th>Permesso</th>
                <th>Origine</th>
              </tr>
            </thead>
            <tbody>
              {previewResults.map((result) => (
                <tr key={`${result.username}-${result.share_name}-${result.source_summary}`}>
                  <td>{result.username}</td>
                  <td>{result.share_name}</td>
                  <td>
                    <PermissionBadge level={getPermissionLevel(result)} />
                  </td>
                  <td>
                    <SourceTag source={result.source_summary} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PreviewPanel({
  handlePreview,
  isDeny,
  setIsDeny,
  previewError,
  previewResults,
  groups,
  ...fields
}: PreviewPanelProps) {
  return (
    <article className="panel-card">
      <div className="mb-4">
        <p className="section-title">Preview guidata</p>
        <p className="section-copy">Simula una regola puntuale senza scrivere nulla nel backend.</p>
      </div>
      <form className="space-y-4" onSubmit={(event) => void handlePreview(event)}>
        <PreviewFormFields {...fields} groups={groups} />

        <label className="inline-flex items-center gap-2 text-sm text-gray-700">
          <input checked={isDeny} onChange={(event) => setIsDeny(event.target.checked)} type="checkbox" />
          Applica come deny
        </label>

        <datalist id="available-groups">
          {groups.map((group) => (
            <option key={group.id} value={group.name} />
          ))}
        </datalist>

        {previewError ? <p className="text-sm text-red-600">{previewError}</p> : null}

        <button className="btn-primary" type="submit">
          Calcola preview
        </button>
      </form>

      <PreviewResults previewResults={previewResults} />
    </article>
  );
}

export default function EffectivePermissionsPage() {
  const state = useEffectivePermissionsState();
  usePreviewFormDefaults(state);
  const filteredRows = usePermissionRows(state);
  const actions = createEffectivePermissionsActions(state);
  const columns = usePermissionColumns();

  return (
    <ProtectedPage
      title="Permessi effettivi"
      description="Ultimo snapshot persistito e simulazione guidata del motore di calcolo permessi."
      breadcrumb="NAS Control"
    >
      {state.error || state.domainError ? <p className="text-sm text-red-600">{state.error ?? state.domainError}</p> : null}

      <div className="surface-grid">
        <MetricCard label="Permessi totali" value={state.permissions.length} sub="Record persistiti nell’ultimo snapshot" />
        <MetricCard label="Con lettura" value={state.permissions.filter((item) => item.can_read).length} sub="Utenti con accesso in lettura" variant="info" />
        <MetricCard
          label="Con scrittura"
          value={state.permissions.filter((item) => item.can_write).length}
          sub="Utenti con accesso in scrittura"
          variant="success"
        />
        <MetricCard label="Negati" value={state.permissions.filter((item) => item.is_denied).length} sub="Record con deny esplicito" variant="danger" />
      </div>

      <PermissionFilters
        searchTerm={state.searchTerm}
        setSearchTerm={state.setSearchTerm}
        accessFilter={state.accessFilter}
        setAccessFilter={state.setAccessFilter}
      />

      <article className="panel-card">
        <div className="mb-4">
          <p className="section-title">Permessi persistiti</p>
          <p className="section-copy">Tabella filtrabile dei permessi effettivi calcolati e persistiti nel backend.</p>
        </div>
        <DataTable
          data={filteredRows}
          columns={columns}
          emptyTitle="Nessun permesso trovato"
          emptyDescription="Nessun permesso effettivo corrisponde ai filtri selezionati."
          initialPageSize={12}
        />
      </article>

      <PreviewPanel
        handlePreview={actions.handlePreview}
        isDeny={state.isDeny}
        setIsDeny={state.setIsDeny}
        previewError={state.previewError}
        previewResults={state.previewResults}
        username={state.username}
        setUsername={state.setUsername}
        users={state.users}
        groupsInput={state.groupsInput}
        setGroupsInput={state.setGroupsInput}
        shareName={state.shareName}
        setShareName={state.setShareName}
        shares={state.shares}
        subjectType={state.subjectType}
        setSubjectType={state.setSubjectType}
        subjectName={state.subjectName}
        setSubjectName={state.setSubjectName}
        groups={state.groups}
        permissionLevel={state.permissionLevel}
        setPermissionLevel={state.setPermissionLevel}
      />
    </ProtectedPage>
  );
}
