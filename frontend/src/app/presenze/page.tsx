"use client";

import { ProtectedPage } from "@/components/app/protected-page";
import { ModuleWorkspaceMiniStat } from "@/components/layout/module-workspace-hero";
import { formatHours, formatMontanoSuffix } from "@/components/presenze/dashboard/dashboard-format";
import {
  PresenzeCollaboratorModal,
  PresenzeCollaboratorsPanel,
  PresenzeDashboardHero,
  PresenzeMonthOverview,
  PresenzeReviewCasesPanel,
  PresenzeSyncFlowsPanel,
} from "@/components/presenze/dashboard/dashboard-sections";

import {
  describeLatestSyncJob,
  getPresenzeMonthCounts,
  getPresenzeMonthHours,
  usePresenzeDashboardData,
  usePresenzeDashboardView,
} from "./use-presenze-dashboard";

export default function PresenzePage() {
  const dashboard = usePresenzeDashboardData();
  const view = usePresenzeDashboardView(dashboard.workspace);
  const hours = getPresenzeMonthHours(view.summary);
  const counts = getPresenzeMonthCounts(view.summary);
  const latestSync = describeLatestSyncJob(view.jobs);

  return (
    <ProtectedPage title="GAIA Giornaliere" description="Collaboratori, giornaliere e riepiloghi eventi del portale presenze." breadcrumb="Giornaliere" requiredModule="presenze">
      <div className="space-y-8">
        <PresenzeDashboardHero {...latestSync} {...view} {...hours} {...counts} />

        {dashboard.error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{dashboard.error}</div> : null}

        <div className="grid gap-6 xl:grid-cols-4">
          <ModuleWorkspaceMiniStat eyebrow="Presenze" value={counts.workedDaysCount} description="Giornate con ore ordinarie registrate nel mese." tone="success" />
          <ModuleWorkspaceMiniStat eyebrow="Assenze" value={counts.absenceDaysCount} description={`Totale ore assenza ${formatHours(hours.absenceMinutes)}.`} tone="warning" />
          <ModuleWorkspaceMiniStat eyebrow="Trasferte" value={counts.trasfertaDays} description={`Ore ${formatHours(hours.trasfertaMinutes)}${formatMontanoSuffix(counts.trasfertaMontanoDays)}.`} />
          <ModuleWorkspaceMiniStat eyebrow="Anomalie" value={counts.anomalyCount} description="Giornate con stato anomalo o rilievi nel dettaglio giornaliero." tone="warning" />
          <ModuleWorkspaceMiniStat eyebrow="Recuperi" value={counts.recoveryDaysBalance} description={`Maturati ${counts.recoveryDaysMatured}, fruiti ${counts.recoveryDaysUsed}.`} />
        </div>

        <PresenzeMonthOverview {...view} {...hours} {...counts} />

        <div className="grid gap-6 xl:grid-cols-3">
          <PresenzeReviewCasesPanel reviewCases={view.reviewCases} />

          <PresenzeCollaboratorsPanel
            collaboratorSearch={dashboard.collaboratorSearch}
            setCollaboratorSearch={dashboard.setCollaboratorSearch}
            isCollaboratorsLoading={dashboard.isCollaboratorsLoading}
            recentCollaborators={dashboard.recentCollaborators}
            setSelectedCollaborator={dashboard.setSelectedCollaborator}
          />

          <PresenzeSyncFlowsPanel jobs={view.jobs} />
        </div>

        {dashboard.selectedCollaborator ? (
          <PresenzeCollaboratorModal
            selectedCollaborator={dashboard.selectedCollaborator}
            setSelectedCollaborator={dashboard.setSelectedCollaborator}
          />
        ) : null}
      </div>
    </ProtectedPage>
  );
}
