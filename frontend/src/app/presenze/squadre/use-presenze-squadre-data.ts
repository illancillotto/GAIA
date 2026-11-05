import { useEffect, useMemo, useState } from "react";

import { listAllPresenzeCollaborators, listGatePresenzeTeams, listPresenzeApplicationUsers } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { ApplicationUser, GatePresenzeTeam, PresenzeCollaborator } from "@/types/api";
import type { TeamFormState } from "./team-form-fields";

export type SupervisorCandidate = {
  collaboratorId: string;
  label: string;
  employeeCode: string;
  applicationUserId: number | null;
  userLabel: string | null;
};

function userLabel(user: ApplicationUser): string {
  return user.full_name || user.username;
}

function visibleResultsCount(query: string, total: number): number {
  return normalizeSearch(query) ? total : Math.min(total, 6);
}

function normalizeSearch(value: string): string {
  return value.trim().toLowerCase();
}

function filterBySearch<T>(items: T[], search: string, searchFields: (item: T) => string[]): T[] {
  const query = normalizeSearch(search);
  if (!query) return items;
  return items.filter((item) => searchFields(item).some((value) => value.toLowerCase().includes(query)));
}

function teamSearchFields(team: GatePresenzeTeam): string[] {
  return [team.name, team.code ?? ""];
}

function collaboratorSearchFields(collaborator: PresenzeCollaborator): string[] {
  return [collaborator.name, collaborator.employee_code];
}

function supervisorCandidateSearchFields(candidate: SupervisorCandidate): string[] {
  return [candidate.label, candidate.employeeCode, candidate.userLabel ?? ""];
}

type SquadreDerivedInput = {
  teams: GatePresenzeTeam[];
  selectedTeamId: string;
  users: ApplicationUser[];
  teamSearch: string;
  collaborators: PresenzeCollaborator[];
  collaboratorSearch: string;
  supervisorSearch: string;
};

function useSquadreDerived({
  teams,
  selectedTeamId,
  users,
  teamSearch,
  collaborators,
  collaboratorSearch,
  supervisorSearch,
}: SquadreDerivedInput) {
  const selectedTeam = useMemo(() => teams.find((team) => team.id === selectedTeamId) ?? teams[0] ?? null, [selectedTeamId, teams]);
  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const filteredTeams = useMemo(() => filterBySearch(teams, teamSearch, teamSearchFields), [teamSearch, teams]);
  const filteredCollaborators = useMemo(
    () => filterBySearch(collaborators, collaboratorSearch, collaboratorSearchFields),
    [collaboratorSearch, collaborators],
  );
  const visibleCollaborators = useMemo(
    () => filteredCollaborators.slice(0, visibleResultsCount(collaboratorSearch, filteredCollaborators.length)),
    [collaboratorSearch, filteredCollaborators],
  );
  const supervisorCandidates = useMemo<SupervisorCandidate[]>(() => {
    return collaborators.map((collaborator) => {
      const user = collaborator.application_user_id ? usersById.get(collaborator.application_user_id) ?? null : null;
      return {
        collaboratorId: collaborator.id,
        label: collaborator.name,
        employeeCode: collaborator.employee_code,
        applicationUserId: collaborator.application_user_id,
        userLabel: user ? userLabel(user) : null,
      };
    });
  }, [collaborators, usersById]);
  const filteredSupervisorCandidates = useMemo(
    () => filterBySearch(supervisorCandidates, supervisorSearch, supervisorCandidateSearchFields),
    [supervisorCandidates, supervisorSearch],
  );
  const visibleSupervisorCandidates = useMemo(
    () => filteredSupervisorCandidates.slice(0, visibleResultsCount(supervisorSearch, filteredSupervisorCandidates.length)),
    [filteredSupervisorCandidates, supervisorSearch],
  );

  return {
    selectedTeam,
    filteredTeams,
    filteredCollaborators,
    visibleCollaborators,
    supervisorCandidates,
    filteredSupervisorCandidates,
    visibleSupervisorCandidates,
  };
}

export function usePresenzeSquadreData() {
  const [teams, setTeams] = useState<GatePresenzeTeam[]>([]);
  const [collaborators, setCollaborators] = useState<PresenzeCollaborator[]>([]);
  const [users, setUsers] = useState<ApplicationUser[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [teamForm, setTeamForm] = useState<TeamFormState>({ name: "", code: "", personnelArea: "AGRARIO" });
  const [teamSearch, setTeamSearch] = useState("");
  const [collaboratorSearch, setCollaboratorSearch] = useState("");
  const [supervisorSearch, setSupervisorSearch] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const derived = useSquadreDerived({
    teams,
    selectedTeamId,
    users,
    teamSearch,
    collaborators,
    collaboratorSearch,
    supervisorSearch,
  });

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    Promise.all([listGatePresenzeTeams(token), listAllPresenzeCollaborators(token), listPresenzeApplicationUsers(token)])
      .then(([teamRows, collaboratorRows, userRows]) => {
        setTeams(teamRows);
        setCollaborators(collaboratorRows);
        setUsers(userRows);
        setSelectedTeamId(teamRows[0]?.id ?? "");
      })
      .catch((loadError) => setError(errorMessageOr(loadError, "Errore caricamento squadre Presenze")));
  }, []);

  return {
    teams,
    setTeams,
    collaborators,
    setSelectedTeamId,
    teamForm,
    setTeamForm,
    teamSearch,
    setTeamSearch,
    collaboratorSearch,
    setCollaboratorSearch,
    supervisorSearch,
    setSupervisorSearch,
    feedback,
    setFeedback,
    error,
    setError,
    selectedTeam: derived.selectedTeam,
    filteredTeams: derived.filteredTeams,
    filteredCollaborators: derived.filteredCollaborators,
    visibleCollaborators: derived.visibleCollaborators,
    supervisorCandidates: derived.supervisorCandidates,
    filteredSupervisorCandidates: derived.filteredSupervisorCandidates,
    visibleSupervisorCandidates: derived.visibleSupervisorCandidates,
  };
}

export type PresenzeSquadreData = ReturnType<typeof usePresenzeSquadreData>;
