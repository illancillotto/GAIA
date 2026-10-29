import {
  AlertTriangleIcon,
  TruckIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { MetricCard } from "@/components/ui/metric-card";

// ─── Period types ─────────────────────────────────────────────────────────────

interface QuarterPeriod { year: number; quarter: number; label: string; from_date: string; to_date: string }
interface MonthPeriod { year: number; month: number; label: string; from_date: string; to_date: string }
export interface AvailablePeriods { years: number[]; quarters: QuarterPeriod[]; months: MonthPeriod[] }

export interface Summary {
  period_label: string; total_km: number; total_liters: number;
  total_fuel_cost: number; total_work_hours: number; work_hours_source?: string;
  active_sessions: number; anomaly_count: number; avg_consumption_l_per_100km: number | null;
}

export type QuickFilterType = "year" | "quarter" | "month";
export interface ActiveQuickFilter { type: QuickFilterType; key: string }

type Granularity = "day" | "week" | "month";

interface QuickFilterChip { key: string; label: number | string; from: string; to: string; granularity: Granularity }

// One chip list per quick filter type: years cover the whole year, months switch the chart to daily points.
function quickFilterChips(periods: AvailablePeriods, type: QuickFilterType): QuickFilterChip[] {
  if (type === "year") {
    return periods.years.map((y) => ({ key: `year-${y}`, label: y, from: `${y}-01-01`, to: `${y}-12-31`, granularity: "month" }));
  }
  if (type === "quarter") {
    return periods.quarters.map((q) => ({ key: `q-${q.year}-${q.quarter}`, label: q.label, from: q.from_date, to: q.to_date, granularity: "month" }));
  }
  return periods.months.map((m) => ({ key: `m-${m.year}-${m.month}`, label: m.label, from: m.from_date, to: m.to_date, granularity: "day" }));
}

// ─── Quick filters row ────────────────────────────────────────────────────────

function QuickFilterBar({
  periods,
  quickFilterType,
  activeQuickFilter,
  onQuickFilterTypeChange,
  onApplyQuickFilter,
}: {
  periods: AvailablePeriods;
  quickFilterType: QuickFilterType;
  activeQuickFilter: ActiveQuickFilter | null;
  onQuickFilterTypeChange: (type: QuickFilterType) => void;
  onApplyQuickFilter: (from: string, to: string, key: string, type: QuickFilterType, gran: Granularity) => void;
}) {
  return (
    <div className="mt-4 border-t border-gray-100 pt-4">
      {/* Type selector */}
      <div className="mb-3 flex items-center gap-1">
        {(["year", "quarter", "month"] as QuickFilterType[]).map((t) => (
          <button
            key={t}
            onClick={() => onQuickFilterTypeChange(t)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              quickFilterType === t
                ? "bg-gray-800 text-white"
                : "text-gray-500 hover:text-gray-800"
            }`}
          >
            {t === "year" ? "Anno" : t === "quarter" ? "Trimestre" : "Mese"}
          </button>
        ))}
      </div>

      {/* Period chips */}
      <div className="flex flex-wrap gap-1.5">
        {quickFilterChips(periods, quickFilterType).map((chip) => {
          const isActive = activeQuickFilter?.key === chip.key;
          return (
            <button
              key={chip.key}
              onClick={() => onApplyQuickFilter(chip.from, chip.to, chip.key, quickFilterType, chip.granularity)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? "bg-blue-600 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Header / filters card ────────────────────────────────────────────────────

interface AnalisiFiltersCardProps {
  summary: Summary | null;
  summaryLoading: boolean;
  fromDate: string;
  toDate: string;
  granularity: Granularity;
  periods: AvailablePeriods | null;
  quickFilterType: QuickFilterType;
  activeQuickFilter: ActiveQuickFilter | null;
  onManualDateChange: (field: "from" | "to", value: string) => void;
  onGranularityChange: (value: Granularity) => void;
  onQuickFilterTypeChange: (type: QuickFilterType) => void;
  onApplyQuickFilter: (from: string, to: string, key: string, type: QuickFilterType, gran: Granularity) => void;
}

export function AnalisiFiltersCard({
  summary,
  summaryLoading,
  fromDate,
  toDate,
  granularity,
  periods,
  quickFilterType,
  activeQuickFilter,
  onManualDateChange,
  onGranularityChange,
  onQuickFilterTypeChange,
  onApplyQuickFilter,
}: AnalisiFiltersCardProps) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      {/* Row 1: title + date controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Analisi operazioni</h2>
          {summary && !summaryLoading && (
            <p className="mt-0.5 text-xs text-gray-500">{summary.period_label}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm">
            <label className="text-gray-500">Dal</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => onManualDateChange("from", e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <label className="text-gray-500">Al</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => onManualDateChange("to", e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <select
            value={granularity}
            onChange={(e) => onGranularityChange(e.target.value as Granularity)}
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="day">Giornaliero</option>
            <option value="week">Settimanale</option>
            <option value="month">Mensile</option>
          </select>
        </div>
      </div>

      {/* Row 2: quick filters */}
      {periods && (periods.years.length > 0 || periods.quarters.length > 0 || periods.months.length > 0) && (
        <QuickFilterBar
          periods={periods}
          quickFilterType={quickFilterType}
          activeQuickFilter={activeQuickFilter}
          onQuickFilterTypeChange={onQuickFilterTypeChange}
          onApplyQuickFilter={onApplyQuickFilter}
        />
      )}

    </div>
  );
}

// ─── KPI strip ────────────────────────────────────────────────────────────────

export function AnalisiKpiStrip({ summary, summaryLoading }: { summary: Summary | null; summaryLoading: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {summaryLoading ? (
        Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl border border-gray-200 bg-white" />
        ))
      ) : summary ? (
        <>
          <MetricCard label="Km totali" value={`${summary.total_km.toLocaleString("it-IT")} km`} />
          <MetricCard label="Litri totali" value={`${summary.total_liters.toLocaleString("it-IT")} L`} />
          <MetricCard label="Spesa carburante" value={`€ ${summary.total_fuel_cost.toLocaleString("it-IT", { minimumFractionDigits: 0 })}`} variant="info" />
          <MetricCard
            label="Ore lavoro"
            value={`${summary.total_work_hours.toLocaleString("it-IT")} h`}
            sub={summary.work_hours_source === "session" ? "Da sessioni veicolo" : undefined}
          />
          <MetricCard label="Sessioni attive" value={summary.active_sessions} variant={summary.active_sessions > 0 ? "warning" : "default"} />
          <MetricCard label="Anomalie" value={summary.anomaly_count} variant={summary.anomaly_count > 0 ? "danger" : "success"} />
          <MetricCard
            label="L/100km"
            value={summary.avg_consumption_l_per_100km !== null ? `${summary.avg_consumption_l_per_100km}` : "—"}
            sub="Consumo medio"
            variant="info"
          />
        </>
      ) : null}
    </div>
  );
}

// ─── Tab bar ──────────────────────────────────────────────────────────────────

export type Tab = "carburante" | "km" | "ore" | "anomalie";

const ANALISI_TABS: { id: Tab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: "carburante", label: "Carburante", icon: TruckIcon },
  { id: "km", label: "Chilometri", icon: TruckIcon },
  { id: "ore", label: "Ore lavoro", icon: UsersIcon },
  { id: "anomalie", label: "Anomalie", icon: AlertTriangleIcon },
];

export function AnalisiTabBar({
  activeTab,
  summary,
  onTabChange,
}: {
  activeTab: Tab;
  summary: Summary | null;
  onTabChange: (tab: Tab) => void;
}) {
  return (
    <div className="flex border-b border-gray-100">
      {ANALISI_TABS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => onTabChange(id)}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-medium transition-colors ${
            activeTab === id
              ? "border-b-2 border-blue-600 text-blue-600"
              : "text-gray-500 hover:text-gray-800"
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
          {label}
          {id === "anomalie" && summary && summary.anomaly_count > 0 && (
            <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
              {summary.anomaly_count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
