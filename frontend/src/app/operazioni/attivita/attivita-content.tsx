"use client";

import Link from "next/link";

import {
  OperazioniCollectionPanel,
  OperazioniMetricStrip,
} from "@/components/operazioni/collection-layout";
import { MetricCard } from "@/components/ui/metric-card";

import { operatorDisplayName, type ScopeFilter } from "./attivita-presentation";
import { AttivitaFilters, AttivitaHero, AttivitaList } from "./attivita-sections";
import { useAttivitaActivitiesLoader, useAttivitaContentState } from "./use-attivita-content-state";

type AttivitaContentProps = {
  initialScopeFilter?: ScopeFilter;
  initialOperatorUserId?: string | null;
  title?: string;
  description?: string;
};

export function AttivitaContent({
  initialScopeFilter = "all",
  initialOperatorUserId = null,
  title = "Attività operative con stato di avanzamento, approvazioni e carico sul campo.",
  description = "La vista mette in primo piano il ritmo del lavoro operativo: aperture, invii, revisione caposervizio e chiusure approvate.",
}: AttivitaContentProps) {
  const state = useAttivitaContentState(initialScopeFilter, initialOperatorUserId);
  useAttivitaActivitiesLoader(state);

  const inProgressCount = state.activities.filter((a) => a.status === "in_progress").length;
  const submittedCount = state.activities.filter((a) => a.status === "submitted").length;
  const approvedCount = state.activities.filter((a) => a.status === "approved").length;
  const uniqueOperatorsCount = new Set(
    state.activities
      .map((activity) => activity.operator_user_id)
      .filter((value): value is number => typeof value === "number"),
  ).size;
  const selectedOperator = state.operators.find(
    (operator) => operator.gaia_user_id != null && String(operator.gaia_user_id) === state.operatorFilter,
  );

  function activityOperatorLabel(activity: Record<string, unknown>): string {
    const operatorUserId = typeof activity.operator_user_id === "number" ? activity.operator_user_id : null;
    if (operatorUserId == null) {
      return "Operatore non associato";
    }
    const match = state.operators.find((operator) => operator.gaia_user_id === operatorUserId);
    return match ? operatorDisplayName(match) : `Operatore ID ${operatorUserId}`;
  }

  return (
    <div className="page-stack">
      <AttivitaHero
        title={title}
        description={description}
        loadError={state.loadError}
        selectedOperator={selectedOperator}
        inProgressCount={inProgressCount}
        submittedCount={submittedCount}
        approvedCount={approvedCount}
        statusFilter={state.statusFilter}
        scopeFilter={state.scopeFilter}
        operatorFilter={state.operatorFilter}
      />

      <OperazioniMetricStrip>
        <MetricCard label="Attività totali" value={state.total} sub="Tutte le attività registrate" />
        <MetricCard label="In corso" value={inProgressCount} sub="Attività attualmente aperte" variant="warning" />
        <MetricCard label="In attesa approvazione" value={submittedCount} sub="Da revisionare" variant="warning" />
        <MetricCard
          label="Operatori visibili"
          value={uniqueOperatorsCount}
          sub={state.operatorFilter ? "Filtro operatore attivo" : "Operatori distinti nel risultato"}
          variant="success"
        />
      </OperazioniMetricStrip>

      <OperazioniCollectionPanel
        title="Coda attività"
        description="Lista ad alta leggibilità con stato workflow, operatore, ricerca testuale e intervallo temporale."
        count={state.activities.length}
        action={
          <Link href="/operazioni/operatori" className="btn-secondary">
            Apri cruscotto operatori
          </Link>
        }
      >
        <AttivitaFilters state={state} />

        <AttivitaList
          isLoading={state.isLoading}
          activities={state.activities}
          activityOperatorLabel={activityOperatorLabel}
        />
      </OperazioniCollectionPanel>
    </div>
  );
}
