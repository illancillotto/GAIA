import type { Dispatch, SetStateAction } from "react";

import { MetricCard } from "@/components/ui/metric-card";
import { cn } from "@/lib/cn";
import type { CatMeterReading } from "@/types/catasto";

import {
  OPERATIONAL_FILTERS,
  RECORD_TABS,
  VALIDATION_FILTERS,
  type OperationalFilterId,
} from "./meter-readings-filters";
import { RECORD_TAB_VIEWS } from "./meter-readings-record-tab-views";
import { MeterReadingConsumptionCell, MeterReadingLastActivityCell, MeterReadingStatusCell } from "./meter-readings-table-cells";
import type { MeterReadingsCounts, MeterReadingsState } from "./use-meter-readings-state";

export type RecordTabView = (typeof RECORD_TAB_VIEWS)[keyof typeof RECORD_TAB_VIEWS];

function formatRecordType(value: string | null, fallback: string | null): string {
  const normalized = value?.trim().toUpperCase();
  if (normalized === "CHIUSURA_IDRANTE") return "Chiusura idrante";
  if (normalized === "PREDISPOSIZIONE") return "Predisposizione";
  if (normalized === "CONT_NO_TES") return "Lettura contatore";
  if (normalized === "CONT_TESSER") return "Contatore tessera";
  if (normalized === "DIRAMATORE") return "Diramatore";
  if (normalized === "IDROVALVOLA") return "Idrovalvola";
  if (normalized === "SARACINESCA") return "Saracinesca";
  if (normalized === "DISMESSO") return "Dismesso";
  return value ?? fallback ?? "—";
}

function formatRecordKind(value: string | null): string {
  if (value === "meter_reading") return "Lettura";
  if (value === "operator_activity") return "Attività";
  if (value === "dismissed_point") return "Punto dismesso";
  return "—";
}

const RECORD_ROW_STYLES = {
  meter: { rowClassName: "border-slate-100", badgeClassName: "bg-emerald-100 text-emerald-800", badgeLabel: "Contatore" },
  census: { rowClassName: "border-amber-100 bg-amber-50/35", badgeClassName: "bg-amber-100 text-amber-800", badgeLabel: "Censimento" },
} as const;

type MeterReadingsMetricsProps = Pick<
  MeterReadingsState,
  "loading" | "isInitializing" | "data" | "page" | "recordTab" | "operationalFilter"
> &
  Pick<MeterReadingsCounts, "totalCount" | "totalPages" | "warningCount" | "linkedCount" | "operationalCounts"> & {
    subjectId?: string;
    tabView: RecordTabView;
    activityCount: number;
    dismissedCount: number;
  };

export function MeterReadingsMetrics({
  subjectId,
  tabView,
  loading,
  isInitializing,
  totalCount,
  data,
  page,
  totalPages,
  warningCount,
  recordTab,
  linkedCount,
  operationalFilter,
  operationalCounts,
  activityCount,
  dismissedCount,
}: MeterReadingsMetricsProps) {
  return (
    <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <MetricCard
        label={subjectId ? "Righe soggetto" : tabView.totalLabel}
        value={loading || isInitializing ? "…" : totalCount}
        sub={subjectId ? "Filtro sul soggetto corrente" : `Pagina ${data?.page ?? page} di ${totalPages} · ${data?.total ?? 0} server`}
        variant="default"
      />
      <MetricCard
        label="Con warning"
        value={loading ? "…" : warningCount}
        sub="Nella pagina corrente"
        variant="warning"
      />
      <MetricCard
        label={tabView.linkLabel}
        value={loading ? "…" : recordTab === "meter" ? linkedCount : operationalFilter === "unlinked" ? totalCount : operationalCounts.unlinked}
        sub={tabView.linkSub}
        variant={tabView.linkVariant}
      />
      <MetricCard
        label={tabView.volumeLabel}
        value={loading ? "…" : recordTab === "meter" ? `${totalCount} / ${operationalCounts.lowBattery}` : `${activityCount} / ${dismissedCount}`}
        sub={tabView.volumeSub}
        variant="info"
      />
    </section>
  );
}

function MeterReadingFilterChips<Id extends string>({
  className,
  filters,
  counts,
  activeFilter,
  onSelect,
  activeClassName,
  idleClassName,
}: {
  className: string;
  filters: readonly { id: Id; label: string }[];
  counts: Record<Id, number>;
  activeFilter: Id;
  onSelect: Dispatch<SetStateAction<Id>>;
  activeClassName: string;
  idleClassName: string;
}) {
  return (
    <div className={className}>
      {filters.map((filter) => (
        <button
          key={filter.id}
          type="button"
          onClick={() => onSelect(filter.id)}
          className={cn(
            "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
            activeFilter === filter.id ? activeClassName : idleClassName,
          )}
        >
          {filter.label} · {counts[filter.id]}
        </button>
      ))}
    </div>
  );
}

type MeterReadingsFilterBarProps = Pick<
  MeterReadingsState,
  | "recordTab"
  | "setRecordTab"
  | "operationalFilter"
  | "setOperationalFilter"
  | "validationFilter"
  | "setValidationFilter"
> &
  Pick<MeterReadingsCounts, "totalMeterCount" | "totalOtherCount" | "operationalCounts" | "validationCounts"> & {
    subjectId?: string;
    tabView: RecordTabView;
  };

export function MeterReadingsFilterBar({
  subjectId,
  tabView,
  recordTab,
  setRecordTab,
  operationalFilter,
  setOperationalFilter,
  validationFilter,
  setValidationFilter,
  totalMeterCount,
  totalOtherCount,
  operationalCounts,
  validationCounts,
}: MeterReadingsFilterBarProps) {
  const tabOperationalFilterIds: readonly OperationalFilterId[] = tabView.operationalFilterIds;
  const tabOperationalFilters = OPERATIONAL_FILTERS.filter((filter) => tabOperationalFilterIds.includes(filter.id));
  return !subjectId ? (
    <>
      <div className="mt-4 grid gap-2 lg:grid-cols-3">
        {RECORD_TABS.map((tab) => {
          const count = tab.id === "meter" ? totalMeterCount : totalOtherCount;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setRecordTab(tab.id);
                setOperationalFilter("all");
              }}
              className={cn(
                "rounded-2xl border px-4 py-3 text-left transition",
                recordTab === tab.id
                  ? tab.id === "meter"
                    ? "border-emerald-300 bg-emerald-50"
                    : "border-amber-300 bg-amber-50"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
              )}
            >
              <p className="text-sm font-semibold text-slate-900">{tab.label}</p>
              <p className="mt-1 text-xs text-slate-500">{tab.description}</p>
              <p className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{count} righe in pagina</p>
            </button>
          );
        })}
      </div>
      <MeterReadingFilterChips
        className="mt-4 flex flex-wrap gap-2"
        filters={tabOperationalFilters}
        counts={operationalCounts}
        activeFilter={operationalFilter}
        onSelect={setOperationalFilter}
        activeClassName="border-slate-900 bg-slate-900 text-white"
        idleClassName="border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
      />
      <MeterReadingFilterChips
        className="mt-3 flex flex-wrap gap-2"
        filters={VALIDATION_FILTERS}
        counts={validationCounts}
        activeFilter={validationFilter}
        onSelect={setValidationFilter}
        activeClassName="border-amber-700 bg-amber-700 text-white"
        idleClassName="border-amber-200 bg-white text-amber-900 hover:border-amber-300 hover:bg-amber-50"
      />
    </>
  ) : null;
}

export function MeterReadingRow({ item, openDetail }: { item: CatMeterReading; openDetail: (id: string) => Promise<void> }) {
  const isMeterReading = item.record_kind === "meter_reading";
  const rowStyle = isMeterReading ? RECORD_ROW_STYLES.meter : RECORD_ROW_STYLES.census;
  const isMobileReading = item.source === "mobile";
  return (
    <tr
      className={cn("cursor-pointer border-t align-top transition hover:bg-slate-50", rowStyle.rowClassName)}
      onClick={() => void openDetail(item.id)}
    >
      <td className="px-4 py-3">
        <div className="min-w-[220px]">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-slate-950">{item.punto_consegna}</p>
            <span
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]",
                rowStyle.badgeClassName,
              )}
            >
              {rowStyle.badgeLabel}
            </span>
            {isMobileReading ? (
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-800">
                GaTe Mobile
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500">
            <span>Anno {item.anno}</span>
            <span>•</span>
            <span>Matr. {item.matricola ?? "—"}</span>
            {item.sigillo ? (
              <>
                <span>•</span>
                <span>Sigillo {item.sigillo}</span>
              </>
            ) : null}
          </div>
          {item.tipologia_idrante ? <p className="mt-2 text-xs text-slate-500">{item.tipologia_idrante}</p> : null}
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="min-w-[220px]">
          <p className="font-medium text-slate-900">{item.subject_display_name ?? "Non collegato"}</p>
          <p className="mt-1 text-xs text-slate-500">{item.codice_fiscale_normalizzato ?? item.codice_fiscale ?? "CF assente"}</p>
          {item.dui ? <p className="mt-2 text-xs text-slate-500">DUI {item.dui}</p> : null}
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="flex min-w-[190px] flex-wrap gap-2">
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            {formatRecordKind(item.record_kind)}
          </span>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            {formatRecordType(item.record_type, item.tipologia_idrante)}
          </span>
        </div>
      </td>
      <MeterReadingConsumptionCell item={item} isMeterReading={isMeterReading} />
      <MeterReadingStatusCell item={item} />
      <MeterReadingLastActivityCell item={item} />
    </tr>
  );
}

type MeterReadingsResultsProps = Pick<MeterReadingsState, "data" | "loading" | "page" | "setPage"> &
  Pick<MeterReadingsCounts, "totalPages"> & {
    subjectId?: string;
    tabView: RecordTabView;
    openDetail: (id: string) => Promise<void>;
  };

export function MeterReadingsResults({
  subjectId,
  tabView,
  data,
  loading,
  page,
  setPage,
  totalPages,
  openDetail,
}: MeterReadingsResultsProps) {
  const items = data?.items ?? [];
  const sortedItems = [...items].sort((left, right) => {
    const leftRank = left.record_kind === "meter_reading" ? 0 : 1;
    const rightRank = right.record_kind === "meter_reading" ? 0 : 1;
    if (leftRank !== rightRank) return leftRank - rightRank;
    return left.punto_consegna.localeCompare(right.punto_consegna, "it");
  });
  return (
    <>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-4 py-3 font-medium">Punto / contatore</th>
              <th className="px-4 py-3 font-medium">Soggetto</th>
              <th className="px-4 py-3 font-medium">Classe</th>
              <th className="px-4 py-3 font-medium">Consumo</th>
              <th className="px-4 py-3 font-medium">Stato</th>
              <th className="px-4 py-3 font-medium">{tabView.lastColumnTitle}</th>
            </tr>
          </thead>
          <tbody>
            {sortedItems.map((item) => (
              <MeterReadingRow key={item.id} item={item} openDetail={openDetail} />
            ))}

            {!loading && sortedItems.length === 0 ? (
              <tr>
                <td className="px-4 py-8 text-center text-slate-500" colSpan={6}>
                  Nessuna lettura trovata con i filtri correnti.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {!subjectId && data ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
          <p className="text-sm text-slate-500">
            Pagina {data.page} di {totalPages} · {data.total} righe totali
          </p>
          <div className="flex gap-2">
            <button className="btn-secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))} type="button">
              Precedente
            </button>
            <button
              className="btn-secondary"
              disabled={loading || page >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              type="button"
            >
              Successiva
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
