import type { FormEvent } from "react";

import {
  createGatePresenzeTeam,
  createGatePresenzeTeamMembership,
  createGatePresenzeTeamSupervisor,
  listGatePresenzeTeams,
  updateGatePresenzeTeam,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { GatePresenzeTeam } from "@/types/api";
import type { PresenzeSquadreData } from "./use-presenze-squadre-data";

function replaceTeam(teams: GatePresenzeTeam[], updatedTeam: GatePresenzeTeam): GatePresenzeTeam[] {
  return teams.map((team) => (team.id === updatedTeam.id ? updatedTeam : team));
}

export function createPresenzeSquadreTeamActions(squadre: PresenzeSquadreData) {
  async function runTeamAction(errorFallback: string, action: () => Promise<string>) {
    try {
      const successMessage = await action();
      squadre.setError(null);
      squadre.setFeedback(successMessage);
    } catch (actionError) {
      squadre.setError(errorMessageOr(actionError, errorFallback));
    }
  }

  async function handleCreateTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = getStoredAccessToken();
    if (!token) return;
    const formData = new FormData(event.currentTarget);
    const name = (formData.get("team_name") as string).trim();
    const code = (formData.get("team_code") as string).trim();
    if (!name) {
      squadre.setError("Inserisci un nome squadra.");
      return;
    }
    await runTeamAction("Errore creazione squadra.", async () => {
      const created = await createGatePresenzeTeam(token, {
        name,
        code: code || null,
        personnel_area: squadre.teamForm.personnelArea,
        active: true,
      });
      squadre.setTeams((current) => [...current, created]);
      squadre.setSelectedTeamId(created.id);
      squadre.setTeamForm({ name: "", code: "", personnelArea: "AGRARIO" });
      return "Squadra creata.";
    });
  }

  async function handleToggleTeamActive(team: GatePresenzeTeam) {
    const token = getStoredAccessToken();
    if (!token) return;
    await runTeamAction("Errore aggiornamento squadra.", async () => {
      const updated = await updateGatePresenzeTeam(token, team.id, { active: !team.active });
      squadre.setTeams((current) => replaceTeam(current, updated));
      return updated.active ? "Squadra riattivata." : "Squadra disattivata.";
    });
  }

  async function handleAddMembership(collaboratorId: string) {
    const token = getStoredAccessToken();
    const selectedTeam = squadre.selectedTeam;
    if (!token || !selectedTeam || !collaboratorId) return;
    await runTeamAction("Errore aggiunta collaboratore.", async () => {
      await createGatePresenzeTeamMembership(token, selectedTeam.id, {
        collaborator_id: collaboratorId,
        role: "member",
      });
      const refreshedTeams = await listGatePresenzeTeams(token);
      squadre.setTeams(refreshedTeams);
      squadre.setSelectedTeamId(selectedTeam.id);
      return "Collaboratore aggiunto alla squadra.";
    });
  }

  return {
    handleCreateTeam,
    handleToggleTeamActive,
    handleAddMembership,
  };
}

export function createPresenzeSquadreSupervisorActions(squadre: PresenzeSquadreData) {
  async function handleAddSupervisor(collaboratorId: string) {
    const token = getStoredAccessToken();
    const selectedTeam = squadre.selectedTeam;
    if (!token || !selectedTeam || !collaboratorId) return;
    const selectedSupervisor = squadre.supervisorCandidates.find((candidate) => candidate.collaboratorId === collaboratorId);
    if (!selectedSupervisor?.applicationUserId) {
      squadre.setError("Il collaboratore selezionato non e collegato a un utente GAIA/GATE. Collega prima il profilo utente.");
      return;
    }
    try {
      await createGatePresenzeTeamSupervisor(token, selectedTeam.id, {
        application_user_id: selectedSupervisor.applicationUserId,
        permission_scope: "validate",
      });
      const refreshedTeams = await listGatePresenzeTeams(token);
      squadre.setTeams(refreshedTeams);
      squadre.setSelectedTeamId(selectedTeam.id);
      squadre.setError(null);
      squadre.setFeedback("Responsabile assegnato alla squadra.");
    } catch (supervisorError) {
      squadre.setError(errorMessageOr(supervisorError, "Errore assegnazione responsabile."));
    }
  }

  return {
    handleAddSupervisor,
  };
}
