import Link from "next/link";

import type { UserPresenceModuleBucket, UserPresenceSummary, UserPresenceSummaryItem } from "@/types/api";

export type ActivityRouteBucket = { label: string; count: number };

export type ActivityFilterOption = { value: string; label: string };

type RouteLabelSource = { route_label: string | null; path: string };

export function routeLabelOrPath(source: RouteLabelSource): string {
  return source.route_label || source.path;
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatRelativeLabel(minutes: number): string {
  if (minutes <= 0) return "adesso";
  if (minutes === 1) return "1 min fa";
  return `${minutes} min fa`;
}

function normalizeInternalPath(path: string): string {
  if (!path.startsWith("/")) {
    return "/";
  }
  return path;
}

function canOpenOperazioniDetail(item: UserPresenceSummaryItem): boolean {
  return item.module_key === "operazioni";
}

type ActivitySummaryCardsProps = {
  summary: UserPresenceSummary;
  routeBuckets: ActivityRouteBucket[];
};

export function ActivitySummaryCards({ summary, routeBuckets }: ActivitySummaryCardsProps) {
  // Without noUncheckedIndexedAccess the index type omits `undefined`: the annotation keeps the empty-array case explicit.
  const topRoute: ActivityRouteBucket | undefined = routeBuckets[0];
  const topModule: UserPresenceModuleBucket | undefined = summary.by_module[0];

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <article className="rounded-[24px] border border-gray-200 bg-white p-5 shadow-sm">
        <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Attivi finestra corrente</p>
        <p className="mt-2 text-4xl font-semibold text-[#1D4E35]">{summary.active_users}</p>
      </article>
      <article className="rounded-[24px] border border-gray-200 bg-white p-5 shadow-sm">
        <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Schede visibili</p>
        <p className="mt-2 text-4xl font-semibold text-[#1D4E35]">{summary.visible_users}</p>
      </article>
      <article className="rounded-[24px] border border-gray-200 bg-white p-5 shadow-sm">
        <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Moduli con attività</p>
        <p className="mt-2 text-4xl font-semibold text-[#1D4E35]">{summary.by_module.length}</p>
        <p className="mt-2 text-xs text-gray-500">{topModule ? `Più usato: ${topModule.module_key}` : "Nessun modulo rilevato"}</p>
      </article>
      <article className="rounded-[24px] border border-gray-200 bg-white p-5 shadow-sm">
        <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Percorso più frequente</p>
        <p className="mt-2 text-lg font-semibold text-[#1D4E35]">{topRoute?.label ?? "n/d"}</p>
        <p className="mt-2 text-xs text-gray-500">{topRoute ? `${topRoute.count} utenti nella finestra corrente` : "Nessun percorso rilevato"}</p>
      </article>
    </div>
  );
}

type ActivityFiltersPanelProps = {
  searchTerm: string;
  moduleFilter: string;
  routeFilter: string;
  visibilityFilter: string;
  moduleOptions: ActivityFilterOption[];
  routeOptions: ActivityFilterOption[];
  onSearchTermChange: (value: string) => void;
  onModuleFilterChange: (value: string) => void;
  onRouteFilterChange: (value: string) => void;
  onVisibilityFilterChange: (value: string) => void;
};

export function ActivityFiltersPanel({
  searchTerm,
  moduleFilter,
  routeFilter,
  visibilityFilter,
  moduleOptions,
  routeOptions,
  onSearchTermChange,
  onModuleFilterChange,
  onRouteFilterChange,
  onVisibilityFilterChange,
}: ActivityFiltersPanelProps) {
  return (
    <div className="mt-5 grid gap-3 rounded-[24px] border border-[#e4e8e2] bg-[#fcfcf9] p-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <label className="block">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Ricerca</span>
        <input
          className="mt-2 w-full rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
          placeholder="Utente, ruolo, modulo o path"
          value={searchTerm}
          onChange={(event) => onSearchTermChange(event.target.value)}
        />
      </label>
      <label className="block">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Modulo</span>
        <select
          className="mt-2 w-full rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
          value={moduleFilter}
          onChange={(event) => onModuleFilterChange(event.target.value)}
        >
          {moduleOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Percorso</span>
        <select
          className="mt-2 w-full rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
          value={routeFilter}
          onChange={(event) => onRouteFilterChange(event.target.value)}
        >
          {routeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Visibilità scheda</span>
        <select
          className="mt-2 w-full rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
          value={visibilityFilter}
          onChange={(event) => onVisibilityFilterChange(event.target.value)}
        >
          <option value="all">Tutte</option>
          <option value="visible">Solo visibili</option>
          <option value="hidden">Solo non visibili</option>
        </select>
      </label>
    </div>
  );
}

function ActivityUserRow({ item }: { item: UserPresenceSummaryItem }) {
  return (
    <tr>
      <td className="py-4 pr-4">
        <p className="font-medium text-gray-900">{item.full_name || item.username}</p>
        <p className="text-xs text-gray-500">{item.username} · {item.role}</p>
      </td>
      <td className="py-4 pr-4 text-gray-700">{item.module_key || "n/d"}</td>
      <td className="py-4 pr-4">
        <p className="font-medium text-gray-900">{routeLabelOrPath(item)}</p>
        <p className="text-xs text-gray-500">{item.path}</p>
        {item.recent_routes.length > 1 ? (
          <div className="mt-2 space-y-1">
            {item.recent_routes.slice(1, 4).map((route) => (
              <p key={`${route.path}-${route.seen_at}`} className="truncate text-xs text-gray-400">
                {routeLabelOrPath(route)}
              </p>
            ))}
          </div>
        ) : null}
      </td>
      <td className="py-4 pr-4">
        <p className="font-medium text-gray-900">{item.action_label || "Nessuna azione esplicita"}</p>
        {item.recent_actions.length > 1 ? (
          <div className="mt-2 space-y-1">
            {item.recent_actions.slice(1, 3).map((action) => (
              <p key={`${action.action_label}-${action.occurred_at}`} className="truncate text-xs text-gray-400">
                {action.action_label}
              </p>
            ))}
          </div>
        ) : null}
      </td>
      <td className="py-4 pr-4 text-gray-700">{item.visible ? "Si" : "No"}</td>
      <td className="py-4 pr-4">
        <p className="font-medium text-gray-900">{formatDateTime(item.last_seen_at)}</p>
        <p className="text-xs text-gray-500">{formatRelativeLabel(item.minutes_since_last_seen)}</p>
      </td>
      <td className="py-4 pr-4">
        <div className="flex flex-wrap gap-2">
          <Link
            href={normalizeInternalPath(item.path)}
            className="inline-flex items-center rounded-full border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:border-[#1D4E35] hover:text-[#1D4E35]"
          >
            Apri pagina
          </Link>
          {canOpenOperazioniDetail(item) ? (
            <Link
              href={`/operazioni/attivita?operator_user_id=${item.user_id}`}
              className="inline-flex items-center rounded-full border border-[#1D4E35]/20 px-3 py-1.5 text-xs font-medium text-[#1D4E35] transition hover:bg-[#EAF3E8]"
            >
              Vedi attività operatore
            </Link>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

type ActivityUsersTableProps = {
  items: UserPresenceSummaryItem[];
  totalCount: number;
};

export function ActivityUsersTable({ items, totalCount }: ActivityUsersTableProps) {
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-[0.16em] text-gray-500">
            <th className="py-3 pr-4">Utente</th>
            <th className="py-3 pr-4">Modulo</th>
            <th className="py-3 pr-4">Pagina</th>
            <th className="py-3 pr-4">Azione</th>
            <th className="py-3 pr-4">Visibile</th>
            <th className="py-3 pr-4">Ultimo segnale</th>
            <th className="py-3 pr-4">Azioni</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {items.length === 0 ? (
            <tr>
              <td className="py-6 text-sm text-gray-500" colSpan={7}>
                {totalCount === 0
                  ? "Nessuna attività registrata nella finestra corrente."
                  : "Nessun utente corrisponde ai filtri correnti."}
              </td>
            </tr>
          ) : (
            items.map((item) => <ActivityUserRow key={item.user_id} item={item} />)
          )}
        </tbody>
      </table>
    </div>
  );
}
