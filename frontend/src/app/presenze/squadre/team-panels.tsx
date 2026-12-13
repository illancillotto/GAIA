import type { ReactNode } from "react";

import type { GatePresenzeTeam } from "@/types/api";

type TeamListPanelProps = {
  search: string;
  onSearchChange: (value: string) => void;
  teams: GatePresenzeTeam[];
  selectedTeamId: string | undefined;
  onSelect: (teamId: string) => void;
};

type TeamPickerPanelProps = {
  className: string;
  title: string;
  description: string;
  countClassName: string;
  count: number;
  searchLabel: string;
  inputClassName: string;
  search: string;
  onSearchChange: (value: string) => void;
  visibleCount: number;
  emptyMessage: string;
  children: ReactNode;
};

type TeamAssignedPanelProps = {
  title: string;
  count: number;
  emptyMessage: string;
  children: ReactNode;
};

export function TeamListPanel({ search, onSearchChange, teams, selectedTeamId, onSelect }: TeamListPanelProps) {
  return (
    <aside className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
      <div>
        <label className="text-xs font-semibold uppercase tracking-widest text-slate-400" htmlFor="team_search">
          Cerca squadra
        </label>
        <div className="mt-2 flex overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
          <input
            id="team_search"
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Nome o codice"
          />
          {search ? (
            <button className="px-3 text-sm font-semibold text-slate-500" type="button" onClick={() => onSearchChange("")}>
              X
            </button>
          ) : null}
        </div>
      </div>
      {teams.map((team) => (
        <button
          key={team.id}
          className={`w-full rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${selectedTeamId === team.id ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"}`}
          type="button"
          onClick={() => onSelect(team.id)}
        >
          <span className="block font-semibold text-slate-950">{team.name}</span>
          <span className="mt-1 block text-xs text-slate-500">{team.code || "Senza codice"} · {team.active ? "Attiva" : "Disattiva"}</span>
          <span className="mt-2 block text-xs text-slate-500">
            {team.memberships.length} collaboratori · {team.supervisors.length} responsabili
          </span>
        </button>
      ))}
      {teams.length === 0 ? <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">Nessuna squadra trovata.</p> : null}
    </aside>
  );
}

export function TeamPickerPanel({
  className,
  title,
  description,
  countClassName,
  count,
  searchLabel,
  inputClassName,
  search,
  onSearchChange,
  visibleCount,
  emptyMessage,
  children,
}: TeamPickerPanelProps) {
  return (
    <div className={className}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{description}</p>
        </div>
        <span className={countClassName}>{count}</span>
      </div>
      <label className="mt-3 block">
        <span className="sr-only">{searchLabel}</span>
        <input
          className={inputClassName}
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchLabel}
        />
      </label>
      <div className="mt-3 space-y-2">
        {visibleCount === 0 ? <p className="rounded-2xl bg-white px-4 py-3 text-sm text-slate-500">{emptyMessage}</p> : children}
        {count > visibleCount ? (
          <p className="px-1 text-xs text-slate-500">Mostrati i primi {visibleCount}. Raffina la ricerca per altri risultati.</p>
        ) : null}
      </div>
    </div>
  );
}

export function TeamAssignedPanel({ title, count, emptyMessage, children }: TeamAssignedPanelProps) {
  return (
    <div className="rounded-2xl border border-slate-100 p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">{title}</h3>
        <span className="text-xs font-semibold text-slate-400">{count}</span>
      </div>
      <div className="mt-3 space-y-2">
        {count === 0 ? <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-500">{emptyMessage}</p> : children}
      </div>
    </div>
  );
}
