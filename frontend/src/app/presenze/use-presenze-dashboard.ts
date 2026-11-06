import { useEffect, useMemo, useState } from "react";

import { currentMonthBounds, formatMonthLabelFromIso, hasJobProgress } from "@/components/presenze/dashboard/dashboard-format";
import { getPresenzeDashboardWorkspace } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type {
  PresenzeDashboardCollaborator,
  PresenzeDashboardSummaryResponse,
  PresenzeDashboardWorkspaceResponse,
  PresenzeSyncJob,
} from "@/types/api";

import { useDashboardCollaborators } from "./use-dashboard-collaborators";

const EMPTY_DASHBOARD_COLLABORATORS: PresenzeDashboardCollaborator[] = [];

export function usePresenzeDashboardData() {
  const [workspace, setWorkspace] = useState<PresenzeDashboardWorkspaceResponse | null>(null);
  const [selectedCollaborator, setSelectedCollaborator] = useState<PresenzeDashboardCollaborator | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { collaboratorSearch, isCollaboratorsLoading, recentCollaborators, setCollaboratorSearch } =
    useDashboardCollaborators(workspace?.recent_collaborators ?? EMPTY_DASHBOARD_COLLABORATORS, setError);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    const { start, end } = currentMonthBounds();
    getPresenzeDashboardWorkspace(token, { periodStart: start, periodEnd: end })
      .then(setWorkspace)
      .catch((loadError) => setError(errorMessageOr(loadError, "Errore caricamento modulo Giornaliere")));
  }, []);

  return {
    workspace,
    selectedCollaborator,
    setSelectedCollaborator,
    error,
    collaboratorSearch,
    isCollaboratorsLoading,
    recentCollaborators,
    setCollaboratorSearch,
  };
}

export function usePresenzeDashboardView(workspace: PresenzeDashboardWorkspaceResponse | null) {
  const summary = workspace?.summary ?? null;
  const reviewCases = workspace?.review_cases ?? [];
  const jobs = workspace?.sync_jobs ?? [];
  const mappedCount = summary?.mapped_collaborators_total ?? 0;
  const dashboardMonthLabel = useMemo(() => formatMonthLabelFromIso(currentMonthBounds().start), []);
  const causeStats = summary?.cause_stats ?? {};
  const scheduleStats = useMemo(
    () => (summary?.schedule_stats ?? []).map((item) => [item.code, item.count] as const),
    [summary],
  );

  return {
    summary,
    reviewCases,
    jobs,
    mappedCount,
    dashboardMonthLabel,
    causeStats,
    scheduleStats,
  };
}

export function getPresenzeMonthHours(summary: PresenzeDashboardSummaryResponse | null) {
  const ordinaryMinutes = summary?.ordinary_minutes_total ?? 0;
  const absenceMinutes = summary?.absence_minutes_total ?? 0;
  const extraMinutes = summary?.extra_minutes_total ?? 0;
  const straordinarioMinutes = summary?.straordinario_minutes_total ?? 0;
  const maggiorPresenzaMinutes = summary?.maggior_presenza_minutes_total ?? 0;
  const trasfertaMinutes = summary?.trasferta_minutes_total ?? 0;

  return {
    ordinaryMinutes,
    absenceMinutes,
    extraMinutes,
    straordinarioMinutes,
    maggiorPresenzaMinutes,
    trasfertaMinutes,
  };
}

export function getPresenzeMonthCounts(summary: PresenzeDashboardSummaryResponse | null) {
  const trasfertaDays = summary?.trasferta_days_total ?? 0;
  const trasfertaMontanoDays = summary?.trasferta_montano_days_total ?? 0;
  const anomalyCount = summary?.anomaly_total ?? 0;
  const specialDayCount = summary?.special_day_total ?? 0;
  const recoveryDaysMatured = summary?.recovery_days_matured_total ?? 0;
  const recoveryDaysUsed = summary?.recovery_days_used_total ?? 0;
  const recoveryDaysBalance = summary?.recovery_days_balance_total ?? 0;
  const workedDaysCount = summary?.worked_days_total ?? 0;
  const absenceDaysCount = summary?.absence_days_total ?? 0;
  const justifiedDaysCount = summary?.justified_days_total ?? 0;
  const activeCollaboratorsCount = summary?.active_collaborators_total ?? 0;

  return {
    trasfertaDays,
    trasfertaMontanoDays,
    anomalyCount,
    specialDayCount,
    recoveryDaysMatured,
    recoveryDaysUsed,
    recoveryDaysBalance,
    workedDaysCount,
    absenceDaysCount,
    justifiedDaysCount,
    activeCollaboratorsCount,
  };
}

export function describeLatestSyncJob(jobs: PresenzeSyncJob[]) {
  const latestJob = jobs[0] ?? null;
  const latestJobProgress = latestJob?.params_json?.progress;
  const latestJobTitle = latestJob
    ? latestJob.status === "running"
      ? "Sync in esecuzione"
      : latestJob.status === "completed"
        ? "Ultima sync completata"
        : `Ultima sync: ${latestJob.status}`
    : "Nessuna sync registrata";
  const latestJobDescription = latestJob
    ? hasJobProgress(latestJobProgress)
      ? `Avanzamento ${latestJobProgress.index}/${latestJobProgress.total} · completati ${latestJobProgress.completed_collaborators ?? 0} · falliti ${latestJobProgress.failed_collaborators ?? latestJob.records_errors}`
      : `Periodo ${latestJob.period_start} / ${latestJob.period_end} · importati ${latestJob.records_imported} · errori ${latestJob.records_errors}`
    : "Avvia una sync giornaliere per popolare il modulo.";

  return {
    latestJob,
    latestJobTitle,
    latestJobDescription,
  };
}
