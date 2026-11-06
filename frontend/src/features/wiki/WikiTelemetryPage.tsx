"use client";

import type { ReactNode } from "react";

import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { SearchIcon } from "@/components/ui/icons";
import type {
  WikiTelemetryRetention,
  WikiTelemetrySchedule,
  WikiTelemetrySeriesPoint,
  WikiTelemetrySummary,
} from "@/types/api";
import { buildWikiContextHref } from "./context-links";
import { createWikiTelemetryActions, DAY_OPTIONS, GRANULARITY_OPTIONS, useWikiTelemetryData } from "./useWikiTelemetryData";
import type { WikiTelemetryData } from "./useWikiTelemetryData";

const DAY_PILL_OPTIONS = DAY_OPTIONS.map((option) => ({ value: String(option), label: `${option}g` })) as ReadonlyArray<{
  value: string;
  label: string;
}>;

const GRANULARITY_PILL_OPTIONS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
] as const;

function formatLatency(value: number): string {
  return `${Math.round(value)} ms`;
}

function humanizeModule(moduleKey: string | null | undefined): string {
  if (!moduleKey || moduleKey === "n/d") return "Modulo non dichiarato";
  if (moduleKey === "rete") return "Rete";
  if (moduleKey === "accessi") return "Accessi";
  return moduleKey;
}

function humanizeFallback(value: string | null | undefined): string {
  if (!value || value === "n/d") return "Nessun fallback";
  if (value === "docs_only") return "Docs only";
  if (value === "docs_insufficient_context") return "Docs insufficient context";
  if (value === "unsupported_access_request") return "Access request blocked";
  if (value === "unsupported_action_request") return "Action request blocked";
  if (value === "unsupported_external_live") return "External live blocked";
  return value;
}

function humanizeMode(value: string | null | undefined): string {
  if (!value || value === "n/d") return "Mode non dichiarata";
  if (value === "docs_only") return "Docs";
  if (value === "live_data") return "Live";
  if (value === "logic") return "Logic";
  if (value === "hybrid") return "Hybrid";
  return value;
}

function formatPercent(numerator: number, denominator: number): string {
  if (!denominator) return "0%";
  return `${Math.round((numerator / denominator) * 100)}%`;
}

type TelemetryCountKey = keyof Omit<WikiTelemetrySummary, "top_tools" | "top_modules" | "top_modes" | "top_fallback_reasons">;

// Every summary count reads 0 until the first load completes (or after a failed load).
function summaryValue(summary: WikiTelemetrySummary | null, key: TelemetryCountKey): number {
  return summary?.[key] ?? 0;
}

function TrendList({
  title,
  items,
  valueKey,
  href,
}: {
  title: string;
  items: WikiTelemetrySeriesPoint[];
  valueKey: keyof Pick<
    WikiTelemetrySeriesPoint,
    "total" | "denied_count" | "no_match_count" | "docs_only_count" | "live_count" | "logic_count" | "hybrid_count"
  >;
  href?: string | null;
}) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">{title}</p>
        {href ? <a href={href} className="text-xs font-medium text-[#1D4E35] underline underline-offset-2">Apri contesto</a> : null}
      </div>
      <div className="mt-3 space-y-2">
        {items.length > 0 ? items.map((item) => (
          <div key={`${title}-${item.metric_date}`} className="flex items-center justify-between rounded-xl bg-[#f7f8f5] px-3 py-2 text-sm">
            <span className="font-medium text-[#1D4E35]">{item.period_label}</span>
            <span className="text-gray-500">{item[valueKey].toLocaleString("it-IT")}</span>
          </div>
        )) : <p className="text-sm text-gray-500">Nessun dato disponibile.</p>}
      </div>
    </article>
  );
}

function TopList({
  title,
  items,
  hrefBuilder,
  formatter = (key) => key,
}: {
  title: string;
  items: Array<{ key: string; count: number }>;
  hrefBuilder?: (key: string) => string | null;
  formatter?: (key: string) => string;
}) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">{title}</p>
      <div className="mt-3 space-y-2">
        {items.length > 0 ? items.map((item) => (
          <div key={`${title}-${item.key}`} className="flex items-center justify-between rounded-xl bg-[#f7f8f5] px-3 py-2 text-sm">
            {hrefBuilder?.(item.key) ? (
              <a href={/* non-null: the guard above just returned a truthy href */ hrefBuilder(item.key)!} className="truncate font-medium text-[#1D4E35] underline underline-offset-2">
                {formatter(item.key)}
              </a>
            ) : (
              <span className="truncate font-medium text-[#1D4E35]">{formatter(item.key)}</span>
            )}
            <span className="text-gray-500">{item.count}</span>
          </div>
        )) : <p className="text-sm text-gray-500">Nessun dato disponibile.</p>}
      </div>
    </article>
  );
}


function HeroStatCard({
  label,
  valueSize,
  value,
  detail,
}: {
  label: string;
  valueSize: "text-3xl" | "text-xl";
  value: ReactNode;
  detail: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/70 bg-white/82 px-4 py-4 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#6b7f74]">{label}</p>
      <p className={`mt-3 ${valueSize} font-semibold text-[#183126]`}>{value}</p>
      <p className="mt-1 text-sm text-[#61756a]">{detail}</p>
    </div>
  );
}

type WikiTelemetryHeroProps = {
  telemetry: WikiTelemetryData;
  granularityLabel: string;
  topModuleLabel: string;
  topFallbackLabel: string;
  handleManualRefresh: () => Promise<void>;
  handleExportSeries: () => Promise<void>;
  handlePruneTelemetry: () => Promise<void>;
};

function WikiTelemetryHero({
  telemetry,
  granularityLabel,
  topModuleLabel,
  topFallbackLabel,
  handleManualRefresh,
  handleExportSeries,
  handlePruneTelemetry,
}: WikiTelemetryHeroProps) {
  const successRate = formatPercent(summaryValue(telemetry.summary, "success_count"), summaryValue(telemetry.summary, "total"));
  const noMatchRate = formatPercent(summaryValue(telemetry.summary, "no_match_count"), summaryValue(telemetry.summary, "total"));
  const docsOnlyRate = formatPercent(summaryValue(telemetry.summary, "docs_only_count"), summaryValue(telemetry.summary, "total"));
  const topModeKey = telemetry.summary?.top_modes[0]?.key;
  // humanizeMode maps the same declared keys; only the undeclared label differs here.
  const topModeLabel = !topModeKey || topModeKey === "n/d" ? "Nessuna mode dominante" : humanizeMode(topModeKey);
  const dominantFallbackCount = telemetry.summary?.top_fallback_reasons[0]?.count ?? 0;
  const dominantModuleCount = telemetry.summary?.top_modules[0]?.count ?? 0;
  const schedulerStatus = telemetry.schedule?.enabled ? "Job attivo" : "Job disattivo";

  return (
    <section className="overflow-hidden rounded-[28px] border border-[#d7dfd6] bg-[radial-gradient(circle_at_top_left,_rgba(221,238,227,0.95),_rgba(248,246,239,0.98)_55%,_rgba(255,255,255,0.99))] p-6 shadow-sm">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(340px,0.95fr)]">
        <div className="space-y-5">
          <div className="inline-flex items-center rounded-full border border-white/70 bg-white/75 px-4 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#1D4E35] shadow-sm">
            Osservabilità Wiki
          </div>
          <div className="space-y-3">
            <h2 className="max-w-3xl text-3xl font-semibold tracking-tight text-[#1b3126]">
              Telemetria operativa su volumi, fallback e qualità delle risposte del Wiki Agent.
            </h2>
            <p className="max-w-3xl text-sm leading-7 text-[#3f5a4d]">
              Vista storica per capire dove il Wiki risponde bene, dove degrada su docs only o no match e come si muovono
              moduli, mode operative e latenza percepita.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <HeroStatCard label="Success rate" valueSize="text-3xl" value={successRate} detail={<>{summaryValue(telemetry.summary, "success_count").toLocaleString("it-IT")} risposte utili</>} />
            <HeroStatCard label="Top modulo" valueSize="text-xl" value={topModuleLabel} detail={<>{dominantModuleCount.toLocaleString("it-IT")} ricorrenze osservate</>} />
            <HeroStatCard label="Fallback docs" valueSize="text-3xl" value={docsOnlyRate} detail={<>{summaryValue(telemetry.summary, "docs_only_count").toLocaleString("it-IT")} casi docs only</>} />
            <HeroStatCard label="No match" valueSize="text-3xl" value={noMatchRate} detail={<>latenza media {formatLatency(summaryValue(telemetry.summary, "avg_latency_ms"))}</>} />
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-3xl border border-sky-200 bg-sky-50/70 p-4">
            <p className="text-sm font-semibold text-sky-900">Finestra osservazione</p>
            <p className="mt-2 text-sm text-sky-800">
              Perimetro corrente: ultimi <span className="font-semibold">{telemetry.days}</span> giorni con granularità{" "}
              <span className="font-semibold">
                {granularityLabel.toLowerCase()}
              </span>.
            </p>
          </div>
          <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-4">
            <p className="text-sm font-semibold text-emerald-900">Segnale rapido</p>
            <div className="mt-2 space-y-2 text-sm text-emerald-900">
              <p>{schedulerStatus}{telemetry.schedule ? ` · ${telemetry.schedule.cron} · ${telemetry.schedule.timezone}` : ""}</p>
              <p>Mode dominante: <span className="font-semibold">{topModeLabel}</span></p>
              <p>Fallback prevalente: <span className="font-semibold">{topFallbackLabel}</span>{dominantFallbackCount ? ` · ${dominantFallbackCount} casi` : ""}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void handleManualRefresh()}
              disabled={telemetry.refreshing}
            >
              {telemetry.refreshing ? "Refresh..." : "Refresh metriche"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => void handleExportSeries()}>
              Export CSV
            </button>
            <button type="button" className="btn-secondary" onClick={() => void handlePruneTelemetry()} disabled={telemetry.refreshing}>
              Prune retention
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

type WikiTelemetryFiltersProps = {
  days: (typeof DAY_OPTIONS)[number];
  setDays: (value: (typeof DAY_OPTIONS)[number]) => void;
  granularity: (typeof GRANULARITY_OPTIONS)[number]["value"];
  setGranularity: (value: (typeof GRANULARITY_OPTIONS)[number]["value"]) => void;
};

function WikiTelemetryFilters({
  days,
  setDays,
  granularity,
  setGranularity,
}: WikiTelemetryFiltersProps) {
  return (
    <section className="rounded-[28px] border border-[#e3e6dc] bg-white p-5 shadow-sm">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[#223d30]">Contesto analisi</p>
        <p className="text-sm text-[#5f6e67]">Scegli finestra e granularità per rileggere trend, moduli dominanti e breakdown fallback.</p>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <label className="space-y-2">
            <span className="text-xs font-medium uppercase tracking-wide text-gray-400">Finestra</span>
            <select
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
              value={days}
              onChange={(event) => setDays(Number(event.target.value) as (typeof DAY_OPTIONS)[number])}
            >
              {DAY_OPTIONS.map((option) => (
                <option key={option} value={option}>{option} giorni</option>
              ))}
            </select>
          </label>
          <FilterPillGroup
            options={DAY_PILL_OPTIONS}
            value={String(days)}
            onChange={(value) => setDays(Number(value) as (typeof DAY_OPTIONS)[number])}
          />
        </div>
        <div className="space-y-3">
          <label className="space-y-2">
            <span className="text-xs font-medium uppercase tracking-wide text-gray-400">Granularità</span>
            <select
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
              value={granularity}
              onChange={(event) => setGranularity(event.target.value as (typeof GRANULARITY_OPTIONS)[number]["value"])}
            >
              {GRANULARITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <FilterPillGroup options={GRANULARITY_PILL_OPTIONS} value={granularity} onChange={setGranularity} />
        </div>
      </div>
    </section>
  );
}

type WikiTelemetryMetricCardsProps = {
  summary: WikiTelemetrySummary | null;
  schedule: WikiTelemetrySchedule | null;
  retention: WikiTelemetryRetention | null;
  latest: WikiTelemetrySeriesPoint | null;
  days: (typeof DAY_OPTIONS)[number];
  granularityLabel: string;
  topModuleLabel: string;
  topModuleHref: string | null;
  topFallbackLabel: string;
};

function WikiTelemetryMetricCards({
  summary,
  schedule,
  retention,
  latest,
  days,
  granularityLabel,
  topModuleLabel,
  topModuleHref,
  topFallbackLabel,
}: WikiTelemetryMetricCardsProps) {
  return (
    <>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Scheduler" value={schedule?.enabled ? "Attivo" : "Disattivo"} sub={schedule ? `${schedule.cron} · ${schedule.timezone}` : "Config non disponibile"} />
        <MetricCard label="Lookback job" value={(schedule?.lookback_days ?? 0).toLocaleString("it-IT")} sub="Giorni ricostruiti dal job" />
        <MetricCard label="Granularità" value={granularityLabel} sub="Serie corrente" />
        <MetricCard label="Contesto dominante" value={topModuleLabel} sub={topModuleHref ?? "Nessun contesto"} />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <MetricCard label="Retention audit" value={(retention?.audit_retention_days ?? 0).toLocaleString("it-IT")} sub="Giorni audit raw" />
        <MetricCard label="Retention daily" value={(retention?.daily_retention_days ?? 0).toLocaleString("it-IT")} sub="Snapshot giornalieri" />
        <MetricCard label="Retention period" value={(retention?.period_retention_days ?? 0).toLocaleString("it-IT")} sub="Aggregati week/month" />
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Richieste" value={summaryValue(summary, "total").toLocaleString("it-IT")} sub={`Ultimi ${days} giorni`} />
        <MetricCard label="Successi" value={summaryValue(summary, "success_count").toLocaleString("it-IT")} sub="Tool/docs riusciti" variant="success" />
        <MetricCard label="Denied" value={summaryValue(summary, "denied_count").toLocaleString("it-IT")} sub="Policy o failure" variant="danger" />
        <MetricCard label="No match" value={summaryValue(summary, "no_match_count").toLocaleString("it-IT")} sub="Nessun dato utile" variant="warning" />
        <MetricCard
          label="Latenza media"
          value={formatLatency(summaryValue(summary, "avg_latency_ms"))}
          sub={latest ? `Ultimo periodo ${latest.period_label}` : "Nessun punto storico"}
          variant="info"
        />
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Docs only" value={summaryValue(summary, "docs_only_count").toLocaleString("it-IT")} sub="Fallback puri" />
        <MetricCard label="Live / Logic / Hybrid" value={`${summaryValue(summary, "live_count")} / ${summaryValue(summary, "logic_count")} / ${summaryValue(summary, "hybrid_count")}`} sub="Distribuzione mode" />
        <MetricCard label="Top modulo" value={topModuleLabel} sub={`Ricorrenze ${summary?.top_modules[0]?.count ?? 0}`} />
        <MetricCard label="Top fallback" value={topFallbackLabel} sub={`Ricorrenze ${summary?.top_fallback_reasons[0]?.count ?? 0}`} />
      </section>
    </>
  );
}

export function WikiTelemetryPage() {
  const telemetry = useWikiTelemetryData();
  const actions = createWikiTelemetryActions(telemetry);

  const topModuleHref = buildWikiContextHref(null, telemetry.summary?.top_modules[0]?.key ?? null);
  const topModuleLabel = humanizeModule(telemetry.summary?.top_modules[0]?.key);
  const topFallbackLabel = humanizeFallback(telemetry.summary?.top_fallback_reasons[0]?.key);
  // `granularity` is typed as one of GRANULARITY_OPTIONS' values and only set from those options, so find() always matches.
  const granularityLabel = GRANULARITY_OPTIONS.find((item) => item.value === telemetry.granularity)!.label;

  if (telemetry.error && !telemetry.loading && !telemetry.summary) {
    return <EmptyState icon={SearchIcon} title="Telemetria Wiki non disponibile" description={telemetry.error} />;
  }

  return (
    <div className="space-y-6">
      <WikiTelemetryHero
        telemetry={telemetry}
        granularityLabel={granularityLabel}
        topModuleLabel={topModuleLabel}
        topFallbackLabel={topFallbackLabel}
        handleManualRefresh={actions.handleManualRefresh}
        handleExportSeries={actions.handleExportSeries}
        handlePruneTelemetry={actions.handlePruneTelemetry}
      />

      <WikiTelemetryFilters
        days={telemetry.days}
        setDays={telemetry.setDays}
        granularity={telemetry.granularity}
        setGranularity={telemetry.setGranularity}
      />

      <WikiTelemetryMetricCards
        summary={telemetry.summary}
        schedule={telemetry.schedule}
        retention={telemetry.retention}
        latest={telemetry.latest}
        days={telemetry.days}
        granularityLabel={granularityLabel}
        topModuleLabel={topModuleLabel}
        topModuleHref={topModuleHref}
        topFallbackLabel={topFallbackLabel}
      />

      <section className="grid gap-4 xl:grid-cols-4">
        <TopList title="Top tool" items={telemetry.summary?.top_tools ?? []} />
        <TopList title="Top moduli" items={telemetry.summary?.top_modules ?? []} hrefBuilder={(key) => buildWikiContextHref(null, key)} formatter={humanizeModule} />
        <TopList title="Top mode" items={telemetry.summary?.top_modes ?? []} formatter={humanizeMode} />
        <TopList title="Top fallback" items={telemetry.summary?.top_fallback_reasons ?? []} formatter={humanizeFallback} />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <TrendList title="Trend richieste" items={telemetry.globalSeries} valueKey="total" />
        <TrendList title="Trend denied" items={telemetry.globalSeries} valueKey="denied_count" />
        <TrendList title="Trend no match" items={telemetry.globalSeries} valueKey="no_match_count" />
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <TrendList title="Trend docs only" items={telemetry.globalSeries} valueKey="docs_only_count" />
        <TrendList
          title={`Trend top modulo${telemetry.summary?.top_modules[0]?.key ? `: ${humanizeModule(telemetry.summary.top_modules[0].key)}` : ""}`}
          items={telemetry.moduleSeries}
          valueKey="total"
          href={topModuleHref}
        />
      </section>

      {telemetry.error ? (
        <article className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{telemetry.error}</article>
      ) : null}
    </div>
  );
}
