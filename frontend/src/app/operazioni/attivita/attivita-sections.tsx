"use client";

import {
  OperazioniCollectionHero,
  OperazioniHeroNotice,
  OperazioniList,
  OperazioniListLink,
  OperazioniToolbar,
} from "@/components/operazioni/collection-layout";
import { EmptyState } from "@/components/ui/empty-state";
import { RefreshIcon } from "@/components/ui/icons";

import {
  operatorDisplayName,
  scopeOptions,
  statusLabels,
  type OperatorOption,
  type ScopeFilter,
} from "./attivita-presentation";
import type { AttivitaContentState } from "./use-attivita-content-state";

const statusTone: Record<string, string> = {
  draft: "bg-gray-100 text-gray-600",
  in_progress: "bg-sky-50 text-sky-700",
  submitted: "bg-amber-50 text-amber-700",
  under_review: "bg-purple-50 text-purple-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-rose-50 text-rose-700",
};

type LinkedMeterReadingSummary = {
  id: string;
  punto_consegna: string;
  matricola: string | null;
  lettura_finale: string | null;
  data_lettura: string | null;
  photo_url: string | null;
  source: string;
  record_kind: string | null;
};

function asLinkedMeterReading(value: unknown): LinkedMeterReadingSummary | null {
  if (!value || typeof value !== "object") return null;
  if (typeof (value as { id?: unknown }).id !== "string") return null;
  if (typeof (value as { punto_consegna?: unknown }).punto_consegna !== "string") return null;
  return value as LinkedMeterReadingSummary;
}

type AttivitaHeroProps = {
  title: string;
  description: string;
  loadError: string | null;
  selectedOperator: OperatorOption | undefined;
  inProgressCount: number;
  submittedCount: number;
  approvedCount: number;
  statusFilter: string;
  scopeFilter: ScopeFilter;
  operatorFilter: string;
};

export function AttivitaHero({
  title,
  description,
  loadError,
  selectedOperator,
  inProgressCount,
  submittedCount,
  approvedCount,
  statusFilter,
  scopeFilter,
  operatorFilter,
}: AttivitaHeroProps) {
  return (
    <OperazioniCollectionHero
      eyebrow="Workflow operatori"
      icon={<RefreshIcon className="h-3.5 w-3.5" />}
      title={title}
      description={description}
    >
      {loadError ? (
        <OperazioniHeroNotice title="Caricamento non riuscito" description={loadError} tone="danger" />
      ) : (
        <OperazioniHeroNotice
          title="Lettura rapida del flusso"
          description={
            selectedOperator
              ? `${operatorDisplayName(selectedOperator)}: ${inProgressCount} attività in corso, ${submittedCount} in attesa revisione, ${approvedCount} approvate.`
              : `${inProgressCount} attività in corso, ${submittedCount} in attesa revisione, ${approvedCount} approvate.`
          }
        />
      )}
      <div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500">Stato osservato</p>
        <p className="mt-2 text-sm font-medium text-gray-900">{statusFilter ? statusLabels[statusFilter] : "Tutti gli stati"}</p>
        <p className="mt-1 text-sm text-gray-600">
          {scopeFilter === "mobile_meter"
            ? "Vista focalizzata sulle attività mobile che hanno generato una lettura contatore in Catasto."
            : operatorFilter && selectedOperator
              ? `Filtro operatore attivo su ${operatorDisplayName(selectedOperator)}.`
              : "Usa i filtri per isolare operatore, stato, data o testo libero."}
        </p>
      </div>
    </OperazioniCollectionHero>
  );
}

export function AttivitaFilters({ state }: { state: AttivitaContentState }) {
  return (
    <>
      <OperazioniToolbar
        search={state.searchTerm}
        onSearchChange={state.setSearchTerm}
        searchPlaceholder="Cerca per catalogo, note, stato o ID"
        filterValue={state.statusFilter}
        onFilterChange={state.setStatusFilter}
        filterOptions={[
          { value: "", label: "Tutti gli stati" },
          { value: "in_progress", label: "In corso" },
          { value: "submitted", label: "Inviata" },
          { value: "under_review", label: "In revisione" },
          { value: "approved", label: "Approvata" },
          { value: "rejected", label: "Respinta" },
        ]}
      />
      <div className="mt-4 grid gap-3 rounded-[24px] border border-[#e4e8e2] bg-[#fcfcf9] p-3 md:grid-cols-3">
        <label className="block">
          <span className="label-caption">Operatore</span>
          <select
            className="form-control mt-2"
            value={state.operatorFilter}
            onChange={(event) => state.setOperatorFilter(event.target.value)}
          >
            <option value="">Tutti gli operatori</option>
            {state.operators
              .filter((operator) => operator.gaia_user_id != null)
              .map((operator) => (
                <option key={operator.id} value={String(operator.gaia_user_id)}>
                  {operatorDisplayName(operator)}
                </option>
              ))}
          </select>
        </label>
        <label className="block">
          <span className="label-caption">Da data</span>
          <input
            className="form-control mt-2"
            type="date"
            value={state.dateFrom}
            onChange={(event) => state.setDateFrom(event.target.value)}
          />
        </label>
        <label className="block">
          <span className="label-caption">A data</span>
          <input
            className="form-control mt-2"
            type="date"
            value={state.dateTo}
            onChange={(event) => state.setDateTo(event.target.value)}
          />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {scopeOptions.map((option) => (
          <button
            key={option.id}
            type="button"
            className={
              state.scopeFilter === option.id
                ? "rounded-full bg-[#1D4E35] px-4 py-2 text-sm font-semibold text-white"
                : "rounded-full border border-[#d5ddd6] bg-white px-4 py-2 text-sm font-semibold text-gray-700 transition hover:border-[#1D4E35] hover:text-[#1D4E35]"
            }
            onClick={() => state.setScopeFilter(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </>
  );
}

type AttivitaListProps = {
  isLoading: boolean;
  activities: Record<string, unknown>[];
  activityOperatorLabel: (activity: Record<string, unknown>) => string;
};

export function AttivitaList({ isLoading, activities, activityOperatorLabel }: AttivitaListProps) {
  return (
    <div className="mt-4">
      {isLoading ? (
        <p className="text-sm text-gray-500">Caricamento attività in corso.</p>
      ) : activities.length === 0 ? (
        <EmptyState
          icon={RefreshIcon}
          title="Nessuna attività trovata"
          description="Non risultano attività con i filtri correnti."
        />
      ) : (
        <OperazioniList>
          {activities.map((activity) => {
              const linkedMeterReading = asLinkedMeterReading(activity.linked_meter_reading);
              const titleValue = typeof activity.catalog_name === "string" && activity.catalog_name
                ? activity.catalog_name
                : `Attività ${String(activity.id).substring(0, 8)}…`;
              const metaParts = [
                activityOperatorLabel(activity),
                activity.started_at ? new Date(activity.started_at as string).toLocaleDateString("it-IT") : null,
                activity.ended_at ? `Chiusa ${new Date(activity.ended_at as string).toLocaleDateString("it-IT")}` : null,
                linkedMeterReading ? `Contatore ${linkedMeterReading.punto_consegna}` : null,
                linkedMeterReading?.lettura_finale ? `Lettura ${linkedMeterReading.lettura_finale}` : null,
              ].filter(Boolean);
              return (
                <OperazioniListLink
                  key={String(activity.id)}
                  href={`/operazioni/attivita/${activity.id as string}`}
                  title={titleValue}
                  meta={metaParts.join(" · ")}
                  status={statusLabels[String(activity.status)] || String(activity.status)}
                  statusTone={statusTone[String(activity.status)] || "bg-gray-100 text-gray-600"}
                  aside={
                    linkedMeterReading ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-800">
                        Contatore mobile
                      </span>
                    ) : undefined
                  }
                />
              );
          })}
        </OperazioniList>
      )}
    </div>
  );
}
