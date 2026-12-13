"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { createPresenzeSquadreSupervisorActions, createPresenzeSquadreTeamActions } from "./presenze-squadre-actions";
import { SelectedTeamDetail, TeamOverviewSection, TeamPickersGrid } from "./team-sections";
import { TeamListPanel } from "./team-panels";
import { usePresenzeSquadreData } from "./use-presenze-squadre-data";

export default function PresenzeSquadrePage() {
  const squadre = usePresenzeSquadreData();
  const teamActions = createPresenzeSquadreTeamActions(squadre);
  const supervisorActions = createPresenzeSquadreSupervisorActions(squadre);

  return (
    <ProtectedPage
      title="Squadre Presenze"
      description="Gestione squadre operative usate da GATE Console Mobile per giornaliere, anomalie ed export."
      breadcrumb="Squadre"
      requiredModule="presenze"
    >
      <div className="space-y-6">
        <TeamOverviewSection
          teams={squadre.teams}
          collaborators={squadre.collaborators}
          supervisorCandidates={squadre.supervisorCandidates}
          handleCreateTeam={teamActions.handleCreateTeam}
          teamForm={squadre.teamForm}
          setTeamForm={squadre.setTeamForm}
          feedback={squadre.feedback}
          error={squadre.error}
        />

        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <TeamListPanel
            search={squadre.teamSearch}
            onSearchChange={squadre.setTeamSearch}
            teams={squadre.filteredTeams}
            selectedTeamId={squadre.selectedTeam?.id}
            onSelect={squadre.setSelectedTeamId}
          />

          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            {squadre.selectedTeam ? (
              <SelectedTeamDetail selectedTeam={squadre.selectedTeam} handleToggleTeamActive={teamActions.handleToggleTeamActive}>
                <TeamPickersGrid
                  filteredCollaborators={squadre.filteredCollaborators}
                  collaboratorSearch={squadre.collaboratorSearch}
                  setCollaboratorSearch={squadre.setCollaboratorSearch}
                  visibleCollaborators={squadre.visibleCollaborators}
                  handleAddMembership={teamActions.handleAddMembership}
                  filteredSupervisorCandidates={squadre.filteredSupervisorCandidates}
                  supervisorSearch={squadre.supervisorSearch}
                  setSupervisorSearch={squadre.setSupervisorSearch}
                  visibleSupervisorCandidates={squadre.visibleSupervisorCandidates}
                  handleAddSupervisor={supervisorActions.handleAddSupervisor}
                />
              </SelectedTeamDetail>
            ) : (
              <p className="text-sm text-slate-500">Crea una squadra per iniziare ad assegnare collaboratori e responsabili.</p>
            )}
          </section>
        </div>
      </div>
    </ProtectedPage>
  );
}
