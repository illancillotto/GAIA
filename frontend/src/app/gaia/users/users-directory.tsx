import type { ColumnDef } from "@tanstack/react-table";

import { GaiaUserIdentityCell } from "./operator-links";
import {
  directoryViews, emptyFilters, enabledModuleLabels, formatDateTime, formatRecency, hasModule, moduleLabel, roleLabel, roleTone, rowsInView,
  type DirectoryFilters, type ModuleOption, type UserPresence, type UserRow,
} from "./user-model";
import { DataTable } from "@/components/table/data-table";
import { Badge } from "@/components/ui/badge";
import { SearchIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

const VISIBLE_MODULES = 3;

function ModulesCell({ labels }: { labels: string[] }) {
  if (labels.length === 0) return <span className="text-sm text-gray-400">Nessuno</span>;
  const hidden = labels.slice(VISIBLE_MODULES);
  return (
    <div className="flex flex-wrap gap-1.5" title={labels.join(", ")}>
      {labels.slice(0, VISIBLE_MODULES).map((label) => <Badge key={label}>{label}</Badge>)}
      {hidden.length > 0 ? <Badge className="bg-[#EAF3E8] text-[#1D4E35]">+{hidden.length}</Badge> : null}
    </div>
  );
}

function StatusDot({ className }: { className: string }) {
  return <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", className)} />;
}

function OnlineStatus({ presence }: { presence: UserPresence }) {
  const place = presence.route_label || moduleLabel(presence.module_key);
  return (
    <div>
      <p className="flex items-center gap-2 font-medium text-green-700"><StatusDot className="bg-green-500" />Online</p>
      <p className="mt-0.5 max-w-44 truncate text-xs text-gray-500">
        {[place, formatRecency(presence.minutes_since_last_seen)].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}

function StatusCell({ row }: { row: UserRow }) {
  if (row.presence) return <OnlineStatus presence={row.presence} />;
  return row.user.is_active
    ? <p className="flex items-center gap-2 text-gray-700"><StatusDot className="bg-green-300" />Attivo</p>
    : <p className="flex items-center gap-2 text-gray-400"><StatusDot className="bg-gray-300" />Inattivo</p>;
}

const columns: ColumnDef<UserRow>[] = [
  { header: "Utente", accessorKey: "username", cell: ({ row }) => <GaiaUserIdentityCell user={row.original.user} /> },
  {
    header: "Ruolo",
    accessorKey: "roleLabel",
    cell: ({ row }) => <Badge variant={roleTone(row.original.user.role)} className="whitespace-nowrap">{row.original.roleLabel}</Badge>,
  },
  {
    header: "Moduli",
    id: "modules",
    accessorFn: ({ user }) => enabledModuleLabels(user).length,
    cell: ({ row }) => <ModulesCell labels={enabledModuleLabels(row.original.user)} />,
  },
  {
    header: "Ultimo accesso",
    accessorKey: "lastLoginAt",
    cell: ({ row }) => (
      <span className={cn("whitespace-nowrap", row.original.lastLoginAt ? "text-gray-700" : "text-gray-400")}>
        {formatDateTime(row.original.user.last_login_at)}
      </span>
    ),
  },
  {
    header: "Stato",
    id: "status",
    sortDescFirst: false,
    accessorFn: ({ user, presence }) => (presence ? 0 : user.is_active ? 1 : 2),
    cell: ({ row }) => <StatusCell row={row.original} />,
  },
];

type ToolbarProps = {
  rows: UserRow[];
  matches: UserRow[];
  modules: ModuleOption[];
  roles: { value: string; label: string }[];
  filters: DirectoryFilters;
  onChange: (filters: DirectoryFilters) => void;
};

function ViewFilters({ matches, filters, onChange }: Pick<ToolbarProps, "matches" | "filters" | "onChange">) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filtri rapidi">
      {directoryViews.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={filters.view === value}
          className={cn(
            "rounded-full border px-3 py-1.5 text-sm transition",
            filters.view === value
              ? "border-[#1D4E35] bg-[#1D4E35] font-medium text-white"
              : "border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50",
          )}
          onClick={() => onChange({ ...filters, view: value })}
        >
          {label} <span className={filters.view === value ? "text-white/75" : "text-gray-400"}>{rowsInView(matches, value).length}</span>
        </button>
      ))}
    </div>
  );
}

function DirectoryToolbar({ rows, matches, modules, roles, filters, onChange }: ToolbarProps) {
  const isFiltered = JSON.stringify(filters) !== JSON.stringify(emptyFilters);
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-60 flex-1">
          <span className="sr-only">Cerca utenti</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            className="form-control pl-9"
            type="search"
            value={filters.search}
            onChange={(event) => onChange({ ...filters, search: event.target.value })}
            placeholder="Cerca per nome, email o modulo"
          />
        </label>
        <select aria-label="Filtra per ruolo" className="form-control w-auto" value={filters.role} onChange={(event) => onChange({ ...filters, role: event.target.value })}>
          <option value="all">Tutti i ruoli</option>
          {roles.map((role) => <option key={role.value} value={role.value}>{roleLabel(role.value)}</option>)}
        </select>
        <select aria-label="Filtra per modulo" className="form-control w-auto" value={filters.module} onChange={(event) => onChange({ ...filters, module: event.target.value })}>
          <option value="all">Tutti i moduli</option>
          {modules.map(({ moduleKey, label }) => (
            <option key={moduleKey} value={moduleKey}>{label} ({rows.filter(({ user }) => hasModule(user, moduleKey)).length})</option>
          ))}
        </select>
        {isFiltered ? (
          <button type="button" className="text-sm font-medium text-[#1D4E35] hover:underline" onClick={() => onChange(emptyFilters)}>
            Azzera filtri
          </button>
        ) : null}
      </div>
      <ViewFilters matches={matches} filters={filters} onChange={onChange} />
    </div>
  );
}

export function UsersDirectory({ loading, onOpen, ...toolbar }: ToolbarProps & { loading: boolean; onOpen: (userId: number) => void }) {
  return (
    <article className="panel-card">
      <DirectoryToolbar {...toolbar} />
      {loading ? (
        <p className="py-10 text-center text-sm text-gray-500" role="status">Caricamento utenti...</p>
      ) : (
        <DataTable
          data={rowsInView(toolbar.matches, toolbar.filters.view)}
          columns={columns}
          initialPageSize={20}
          initialSorting={[{ id: "username", desc: false }]}
          onRowClick={({ user }) => onOpen(user.id)}
          emptyTitle="Nessun utente trovato"
          emptyDescription="Prova a cambiare la ricerca o ad azzerare i filtri."
        />
      )}
    </article>
  );
}
