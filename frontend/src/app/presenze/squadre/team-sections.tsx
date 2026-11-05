import type { Dispatch, FormEvent, ReactNode, SetStateAction } from "react";

import type { GatePresenzeTeam, PresenzeCollaborator } from "@/types/api";
import { TeamFormFields } from "./team-form-fields";
import type { TeamFormState } from "./team-form-fields";
import { TeamAssignedPanel, TeamPickerPanel } from "./team-panels";
import type { SupervisorCandidate } from "./use-presenze-squadre-data";

type TeamOverviewSectionProps = {
  teams: GatePresenzeTeam[];
  collaborators: PresenzeCollaborator[];
  supervisorCandidates: SupervisorCandidate[];
  handleCreateTeam: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  teamForm: TeamFormState;
  setTeamForm: Dispatch<SetStateAction<TeamFormState>>;
  feedback: string | null;
  error: string | null;
};

type SelectedTeamDetailProps = {
  selectedTeam: GatePresenzeTeam;
  handleToggleTeamActive: (team: GatePresenzeTeam) => Promise<void>;
  children: ReactNode;
};

type TeamPickersGridProps = {
  filteredCollaborators: PresenzeCollaborator[];
  collaboratorSearch: string;
  setCollaboratorSearch: (value: string) => void;
  visibleCollaborators: PresenzeCollaborator[];
  handleAddMembership: (collaboratorId: string) => Promise<void>;
  filteredSupervisorCandidates: SupervisorCandidate[];
  supervisorSearch: string;
  setSupervisorSearch: (value: string) => void;
  visibleSupervisorCandidates: SupervisorCandidate[];
  handleAddSupervisor: (collaboratorId: string) => Promise<void>;
};

export function TeamOverviewSection({
  teams,
  collaborators,
  supervisorCandidates,
  handleCreateTeam,
  teamForm,
  setTeamForm,
  feedback,
  error,
}: TeamOverviewSectionProps) {
  return (
    <section className="overflow-hidden rounded-[2rem] border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-stone-50 shadow-sm">
      <div className="grid gap-5 p-5 lg:grid-cols-[1fr_320px]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-700">Organizzazione GATE</p>
          <h2 className="mt-2 text-2xl font-semibold text-slate-950">Crea e assegna squadre operative</h2>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            Cerca rapidamente personale importato dalle giornaliere, assegna i collaboratori alla squadra e scegli i responsabili abilitati alla verifica.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/70 bg-white/75 p-3 text-center shadow-sm">
          <div>
            <span className="block text-2xl font-semibold text-slate-950">{teams.length}</span>
            <span className="text-[11px] uppercase tracking-widest text-slate-500">Squadre</span>
          </div>
          <div>
            <span className="block text-2xl font-semibold text-slate-950">{collaborators.length}</span>
            <span className="text-[11px] uppercase tracking-widest text-slate-500">Persone</span>
          </div>
          <div>
            <span className="block text-2xl font-semibold text-slate-950">{supervisorCandidates.filter((candidate) => candidate.applicationUserId).length}</span>
            <span className="text-[11px] uppercase tracking-widest text-slate-500">Abilitati</span>
          </div>
        </div>
      </div>

      <form className="grid gap-3 border-t border-emerald-100 bg-white/80 p-5 md:grid-cols-[1fr_180px_180px_auto]" onSubmit={handleCreateTeam}>
        <TeamFormFields value={teamForm} setValue={setTeamForm} />
        <button className="btn-primary self-end" type="submit">
          Crea squadra
        </button>
      </form>
      {feedback ? <p className="px-5 pb-2 text-sm font-medium text-emerald-700">{feedback}</p> : null}
      {error ? <p className="px-5 pb-2 text-sm font-medium text-red-700">{error}</p> : null}
    </section>
  );
}

export function SelectedTeamDetail({ selectedTeam, handleToggleTeamActive, children }: SelectedTeamDetailProps) {
  return (
  <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">Squadra selezionata</p>
        <h2 className="mt-1 text-2xl font-semibold text-slate-950">{selectedTeam.name}</h2>
        <p className="mt-1 text-sm text-slate-500">Codice {selectedTeam.code || "n/d"} · Area {selectedTeam.personnel_area}</p>
      </div>
      <button className="btn-secondary" type="button" onClick={() => handleToggleTeamActive(selectedTeam)}>
        {selectedTeam.active ? "Disattiva" : "Riattiva"}
      </button>
    </div>

      {children}

    <div className="grid gap-4 md:grid-cols-2">
      <TeamAssignedPanel
        title="Collaboratori assegnati"
        count={selectedTeam.memberships.length}
        emptyMessage="Nessun collaboratore assegnato."
      >
        {selectedTeam.memberships.map((membership) => (
          <div key={membership.id} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <span className="font-medium">{membership.collaborator_name || membership.collaborator_id}</span>
            <span className="block text-xs text-slate-500">Matricola {membership.employee_code || "n/d"} · ruolo {membership.role}</span>
          </div>
        ))}
      </TeamAssignedPanel>
      <TeamAssignedPanel
        title="Responsabili assegnati"
        count={selectedTeam.supervisors.length}
        emptyMessage="Nessun responsabile assegnato."
      >
        {selectedTeam.supervisors.map((supervisor) => (
          <div key={supervisor.id} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <span className="font-medium">{supervisor.user_label || supervisor.username || supervisor.application_user_id}</span>
            <span className="block text-xs text-slate-500">Permesso {supervisor.permission_scope}</span>
          </div>
        ))}
      </TeamAssignedPanel>
    </div>
  </div>
  );
}

export function TeamPickersGrid({
  filteredCollaborators,
  collaboratorSearch,
  setCollaboratorSearch,
  visibleCollaborators,
  handleAddMembership,
  filteredSupervisorCandidates,
  supervisorSearch,
  setSupervisorSearch,
  visibleSupervisorCandidates,
  handleAddSupervisor,
}: TeamPickersGridProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <TeamPickerPanel
        className="rounded-[1.75rem] border border-slate-100 bg-slate-50/60 p-4"
        title="Aggiungi collaboratore"
        description="Digita e seleziona direttamente il risultato."
        countClassName="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600"
        count={filteredCollaborators.length}
        searchLabel="Cerca collaboratore o matricola"
        inputClassName="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-emerald-400"
        search={collaboratorSearch}
        onSearchChange={setCollaboratorSearch}
        visibleCount={visibleCollaborators.length}
        emptyMessage="Nessun collaboratore trovato."
      >
        {visibleCollaborators.map((collaborator) => (
          <button
            key={collaborator.id}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white bg-white px-4 py-3 text-left shadow-sm transition hover:border-emerald-200 hover:bg-emerald-50"
            type="button"
            onClick={() => handleAddMembership(collaborator.id)}
          >
            <span>
              <span className="block text-sm font-semibold text-slate-950">{collaborator.name}</span>
              <span className="mt-0.5 block text-xs text-slate-500">Matricola {collaborator.employee_code} · {collaborator.contract_kind ?? "contratto n/d"}</span>
            </span>
            <span className="rounded-full bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">Aggiungi</span>
          </button>
        ))}
      </TeamPickerPanel>

      <TeamPickerPanel
        className="rounded-[1.75rem] border border-emerald-100 bg-emerald-50/50 p-4"
        title="Assegna responsabile"
        description="Personale dalle giornaliere, con stato profilo GAIA/GATE."
        countClassName="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700"
        count={filteredSupervisorCandidates.length}
        searchLabel="Cerca responsabile, matricola o utente"
        inputClassName="w-full rounded-2xl border border-emerald-100 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-emerald-400"
        search={supervisorSearch}
        onSearchChange={setSupervisorSearch}
        visibleCount={visibleSupervisorCandidates.length}
        emptyMessage="Nessun responsabile trovato."
      >
        {visibleSupervisorCandidates.map((candidate) => (
          <button
            key={candidate.collaboratorId}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white bg-white px-4 py-3 text-left shadow-sm transition hover:border-emerald-300 hover:bg-white"
            type="button"
            onClick={() => handleAddSupervisor(candidate.collaboratorId)}
          >
            <span>
              <span className="block text-sm font-semibold text-slate-950">{candidate.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">Matricola {candidate.employeeCode} · {candidate.userLabel ?? "profilo utente mancante"}</span>
            </span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${candidate.applicationUserId ? "bg-emerald-700 text-white" : "bg-amber-100 text-amber-800"}`}>
              {candidate.applicationUserId ? "Assegna" : "Da collegare"}
            </span>
          </button>
        ))}
      </TeamPickerPanel>
    </div>
  );
}
