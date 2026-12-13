import type { ColumnDef } from "@tanstack/react-table";

import { ResetFiltersButton, SearchField, StatusDot, ViewFilters } from "../directory-ui";
import {
  emptyFilters, hasFuelCard, linkFilters, operatorsInView, operatorViews,
  type LinkFilter, type OperatorFilters, type OperatorRow,
} from "./operator-model";
import { DataTable } from "@/components/table/data-table";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

function IdentityCell({ row: { operator, name } }: { row: OperatorRow }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar label={name} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-[#1D4E35]">
          <button type="button" className="hover:underline" aria-label={`Apri la scheda di ${name}`}>{name}</button>
        </p>
        <p className="truncate text-xs text-gray-400">{[operator.username?.trim(), operator.email].filter(Boolean).join(" · ") || `WhiteCompany ${operator.wc_id}`}</p>
      </div>
    </div>
  );
}

function linkLabels({ operator, collaborator, devices }: OperatorRow): string[] {
  return [
    operator.gaia_user_id === null ? null : "GAIA",
    collaborator ? "Giornaliere" : null,
    devices.length > 0 ? "Rete" : null,
    hasFuelCard(operator) ? "Carta carburante" : null,
  ].filter((label) => label !== null);
}

function LinksCell({ labels }: { labels: string[] }) {
  if (labels.length === 0) return <span className="text-sm text-gray-400">Nessuno</span>;
  return <div className="flex flex-wrap gap-1.5">{labels.map((label) => <Badge key={label} className="whitespace-nowrap">{label}</Badge>)}</div>;
}

function IssuesCell({ issues }: { issues: string[] }) {
  if (issues.length === 0) return <span className="text-sm text-gray-400">Niente</span>;
  return (
    <div className="flex flex-wrap gap-1.5" title={issues.join(", ")}>
      <Badge variant="warning" className="whitespace-nowrap">{issues[0]}</Badge>
      {issues.length > 1 ? <Badge variant="warning">+{issues.length - 1}</Badge> : null}
    </div>
  );
}

const columns: ColumnDef<OperatorRow>[] = [
  {
    header: "Operatore",
    accessorKey: "name",
    sortingFn: (a, b) => a.original.name.localeCompare(b.original.name, "it"),
    cell: ({ row }) => <IdentityCell row={row.original} />,
  },
  { header: "Ruolo", accessorKey: "role", cell: ({ row }) => <span className="text-gray-700">{row.original.role}</span> },
  { header: "Collegamenti", id: "links", accessorFn: (row) => linkLabels(row).length, cell: ({ row }) => <LinksCell labels={linkLabels(row.original)} /> },
  { header: "Da verificare", id: "issues", accessorFn: ({ issues }) => issues.length, cell: ({ row }) => <IssuesCell issues={row.original.issues} /> },
  {
    header: "Stato",
    id: "status",
    sortDescFirst: false,
    accessorFn: ({ operator }) => (operator.enabled ? 0 : 1),
    cell: ({ row }) => (row.original.operator.enabled
      ? <p className="flex items-center gap-2 text-gray-700"><StatusDot className="bg-green-500" />Attivo</p>
      : <p className="flex items-center gap-2 text-gray-400"><StatusDot className="bg-gray-300" />Disabilitato</p>),
  },
];

type DirectoryProps = {
  rows: OperatorRow[];
  matches: OperatorRow[];
  filters: OperatorFilters;
  onChange: (filters: OperatorFilters) => void;
};

function DirectoryToolbar({ rows, matches, filters, onChange }: DirectoryProps) {
  const isFiltered = JSON.stringify(filters) !== JSON.stringify(emptyFilters);
  const roles = [...new Set(rows.map(({ role }) => role))].sort((a, b) => a.localeCompare(b, "it"));
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField label="Cerca operatori" placeholder="Cerca per nome, email, matricola o codice fiscale" value={filters.search} onChange={(search) => onChange({ ...filters, search })} />
        <select aria-label="Filtra per ruolo" className="form-control w-auto" value={filters.role} onChange={(event) => onChange({ ...filters, role: event.target.value })}>
          <option value="all">Tutti i ruoli</option>
          {roles.map((role) => <option key={role} value={role}>{role}</option>)}
        </select>
        <select aria-label="Filtra per collegamento" className="form-control w-auto" value={filters.link} onChange={(event) => onChange({ ...filters, link: event.target.value as LinkFilter })}>
          <option value="all">Tutti i collegamenti</option>
          {linkFilters.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
        {isFiltered ? <ResetFiltersButton onClick={() => onChange(emptyFilters)} /> : null}
      </div>
      <ViewFilters
        views={operatorViews}
        active={filters.view}
        count={(view) => operatorsInView(matches, view).length}
        onSelect={(view) => onChange({ ...filters, view })}
      />
    </div>
  );
}

export function OperatorsDirectory({ loading, onOpen, ...toolbar }: DirectoryProps & { loading: boolean; onOpen: (operatorId: string) => void }) {
  return (
    <article className="panel-card">
      <DirectoryToolbar {...toolbar} />
      {loading ? (
        <p className="py-10 text-center text-sm text-gray-500" role="status">Caricamento operatori...</p>
      ) : (
        <DataTable
          data={operatorsInView(toolbar.matches, toolbar.filters.view)}
          columns={columns}
          initialPageSize={20}
          initialSorting={[{ id: "name", desc: false }]}
          onRowClick={({ operator }) => onOpen(operator.id)}
          emptyTitle="Nessun operatore trovato"
          emptyDescription="Prova a cambiare la ricerca o ad azzerare i filtri."
        />
      )}
    </article>
  );
}
