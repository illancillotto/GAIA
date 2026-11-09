import { useMemo, type ChangeEventHandler } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import { DataTable } from "@/components/table/data-table";
import { FilterPillGroup } from "@/components/network/filter-pill-group";
import { Badge } from "@/components/ui/badge";
import { MetricCard } from "@/components/ui/metric-card";
import type { WikiToolAuditLog } from "@/types/api";
import { WikiAuditCountList } from "./WikiAuditCountList";
import { formatWikiAuditBoolean, formatWikiAuditCreatedAt, formatWikiAuditLatency } from "./audit-utils";
import type { WikiAuditPageData } from "./useWikiAuditPageData";
import {
  humanizeIntent,
  humanizeMode,
  humanizeModule,
  intentOptions,
  modeBadgeVariant,
  modeOptions,
  quickModeOptions,
  quickSuccessOptions,
  successBadgeVariant,
  successOptions,
  type AuditIntentFilter,
  type AuditModeFilter,
  type AuditSuccessFilter,
} from "./wiki-audit-format";

const FILTER_CONTROL_CLASS_NAME =
  "w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10";

type WikiAuditTopEntry = { key: string; count: number } | undefined;

function WikiAuditHeroStat({ label, value, description }: { label: string; value: string; description: string }) {
  return (
    <div className="rounded-2xl border border-white/70 bg-white/80 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">{label}</p>
      <p className="mt-3 text-2xl font-semibold text-gray-950">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{description}</p>
    </div>
  );
}

function WikiAuditTopMetricCard({ label, summaryEntry, pageEntry }: { label: string; summaryEntry: WikiAuditTopEntry; pageEntry: WikiAuditTopEntry }) {
  return <MetricCard label={label} value={summaryEntry?.key ?? pageEntry?.key ?? "n/d"} sub={`Ricorrenze ${summaryEntry?.count ?? pageEntry?.count ?? 0}`} />;
}

function WikiAuditFilterInput({ label, value, onChange, placeholder }: { label: string; value: string; onChange: ChangeEventHandler<HTMLInputElement>; placeholder: string }) {
  return (
    <label className="space-y-1">
      <span className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</span>
      <input
        className={FILTER_CONTROL_CLASS_NAME}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
      />
    </label>
  );
}

function WikiAuditFilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: ChangeEventHandler<HTMLSelectElement>; options: ReadonlyArray<{ value: string; label: string }> }) {
  return (
    <label className="space-y-1">
      <span className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</span>
      <select
        className={FILTER_CONTROL_CLASS_NAME}
        value={value}
        onChange={onChange}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function WikiAuditDominantTile({ label, value, backgroundClassName, valueClassName }: { label: string; value: string; backgroundClassName: string; valueClassName: string }) {
  return (
    <div className={`rounded-2xl border border-gray-100 ${backgroundClassName} p-3`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">{label}</p>
      <p className={`mt-2 truncate text-sm font-semibold ${valueClassName}`}>{value}</p>
    </div>
  );
}

type WikiAuditHeroProps = Pick<
  WikiAuditPageData,
  "summary" | "total" | "docsOnlyCount" | "noMatchCount" | "avgLatencyMs" | "topTools" | "topModules" | "topIntents" | "topDeniedTools"
>;

export function WikiAuditHero({ summary, total, docsOnlyCount, noMatchCount, avgLatencyMs, topTools, topModules, topIntents, topDeniedTools }: WikiAuditHeroProps) {
  return (
    <section className="rounded-[2rem] border border-[#d9dfd4] bg-[radial-gradient(circle_at_top_left,_rgba(220,239,227,0.9),_rgba(255,255,255,0.98)_58%)] p-6 shadow-sm">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_26rem]">
        <div className="space-y-4">
          <div>
            <p className="inline-flex items-center rounded-full border border-white/70 bg-white/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#1D4E35]">
              Audit operativo Wiki
            </p>
            <h2 className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight text-gray-950">
              Traccia tool call, fallback e tempi di risposta del Wiki Agent.
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-gray-600">
              Questa vista serve a capire se il router sta instradando bene, quali moduli vengono interrogati e dove il Wiki
              cade in fallback documentale o blocco strutturale.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <WikiAuditHeroStat
              label="Tasso successo"
              value={summary?.total ? `${Math.round((summary.success_count / summary.total) * 100)}%` : "0%"}
              description="Tool call andate a buon fine nel filtro corrente."
            />
            <WikiAuditHeroStat label="Fallback docs" value={docsOnlyCount.toLocaleString("it-IT")} description="Risposte documentali pure senza lettura live." />
            <WikiAuditHeroStat label="No match" value={noMatchCount.toLocaleString("it-IT")} description="Dialoghi in cui il contesto non era abbastanza forte." />
            <WikiAuditHeroStat label="Latenza media" value={formatWikiAuditLatency(avgLatencyMs)} description="Tempo medio risposta sul dataset filtrato." />
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-emerald-200 bg-white/90 p-4">
            <p className="text-sm font-semibold text-[#1D4E35]">Perimetro osservato</p>
            <p className="mt-2 text-sm text-gray-600">
              {total.toLocaleString("it-IT")} record filtrati. Focus principale su{" "}
              <span className="font-medium text-gray-900">{topTools[0]?.key ?? "n/d"}</span> e modulo{" "}
              <span className="font-medium text-gray-900">{humanizeModule(topModules[0]?.key)}</span>.
            </p>
          </div>
          <div className="rounded-2xl border border-sky-200 bg-white/90 p-4">
            <p className="text-sm font-semibold text-sky-900">Segnale rapido</p>
            <p className="mt-2 text-sm text-gray-600">
              {topDeniedTools.length > 0
                ? `Il tool più problematico è ${topDeniedTools[0].key} con ${topDeniedTools[0].count} denied.`
                : "Non ci sono denied nel dataset filtrato."}
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-white/90 p-4">
            <p className="text-sm font-semibold text-amber-900">Composizione query</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {topIntents.slice(0, 3).map((item) => (
                <span key={item.key} className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                  {humanizeIntent(item.key)} · {item.count}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

type WikiAuditKpiSectionsProps = Pick<
  WikiAuditPageData,
  | "summary"
  | "total"
  | "items"
  | "page"
  | "pageCount"
  | "pageStats"
  | "docsOnlyCount"
  | "noMatchCount"
  | "avgLatencyMs"
  | "topTools"
  | "topModules"
  | "topIntents"
  | "topDeniedTools"
>;

export function WikiAuditKpiSections({
  summary,
  total,
  items,
  page,
  pageCount,
  pageStats,
  docsOnlyCount,
  noMatchCount,
  avgLatencyMs,
  topTools,
  topModules,
  topIntents,
  topDeniedTools,
}: WikiAuditKpiSectionsProps) {
  const latencyByMode = summary?.latency_by_mode ?? [];
  const dailyCounts = summary?.daily_counts ?? [];
  return (
    <>
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Record totali" value={(summary?.total ?? total).toLocaleString("it-IT")} sub="Filtri server-side correnti" />
        <MetricCard label="Righe caricate" value={items.length.toLocaleString("it-IT")} sub={`Pagina ${page} di ${pageCount}`} />
        <MetricCard label="Successi" value={(summary?.success_count ?? pageStats.successCount).toLocaleString("it-IT")} sub="Nel dataset filtrato" variant="success" />
        <MetricCard label="Denied" value={(summary?.denied_count ?? pageStats.deniedCount).toLocaleString("it-IT")} sub="Tool negati o falliti" variant="danger" />
        <MetricCard
          label="Live / Logic / Hybrid"
          value={`${summary?.live_count ?? pageStats.liveCount} / ${summary?.logic_count ?? pageStats.logicCount} / ${summary?.hybrid_count ?? pageStats.hybridCount}`}
          sub={`Latenza media ${formatWikiAuditLatency(avgLatencyMs)}`}
          variant="info"
        />
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="No match" value={noMatchCount.toLocaleString("it-IT")} sub="Risposte senza match utile" variant="warning" />
        <MetricCard label="Docs only" value={docsOnlyCount.toLocaleString("it-IT")} sub="Fallback documentali puri" />
        <WikiAuditTopMetricCard label="Top intent" summaryEntry={summary?.top_intents[0]} pageEntry={pageStats.topIntents[0]} />
        <WikiAuditTopMetricCard label="Top tool" summaryEntry={summary?.top_tools[0]} pageEntry={pageStats.topTools[0]} />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <WikiAuditCountList title="Top tool" items={topTools} emptyText="Nessun dato nella pagina corrente." tone="neutral" />
        <WikiAuditCountList title="Top moduli" items={topModules} emptyText="Nessun dato nella pagina corrente." tone="neutral" />
        <WikiAuditCountList title="Top intent" items={topIntents} emptyText="Nessun dato nel dataset filtrato." tone="neutral" />
        <WikiAuditCountList title="Denied frequenti" items={topDeniedTools} emptyText="Nessun denied nel dataset filtrato." tone="danger" />
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <WikiAuditCountList
          title="Latenza per mode"
          items={latencyByMode.map((item) => ({ key: item.mode, count: formatWikiAuditLatency(item.avg_latency_ms) }))}
          emptyText="Nessuna aggregazione disponibile."
          tone="neutral"
        />
        <WikiAuditCountList
          title="Trend ultimi 7 giorni"
          items={dailyCounts.map((item) => ({ key: item.day, count: <>Tot {item.total} / Denied {item.denied}</> }))}
          emptyText="Nessun trend disponibile."
          tone="neutral"
        />
      </section>
    </>
  );
}

type WikiAuditFiltersPanelProps = Pick<
  WikiAuditPageData,
  | "usernameFilter"
  | "setUsernameFilter"
  | "toolFilter"
  | "setToolFilter"
  | "moduleFilter"
  | "setModuleFilter"
  | "intentFilter"
  | "setIntentFilter"
  | "modeFilter"
  | "setModeFilter"
  | "successFilter"
  | "setSuccessFilter"
  | "activeFilters"
>;

function WikiAuditFiltersPanel({
  usernameFilter,
  setUsernameFilter,
  toolFilter,
  setToolFilter,
  moduleFilter,
  setModuleFilter,
  intentFilter,
  setIntentFilter,
  modeFilter,
  setModeFilter,
  successFilter,
  setSuccessFilter,
  activeFilters,
}: WikiAuditFiltersPanelProps) {
  return (
    <>
      {activeFilters.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-[#dfe7df] bg-[#fbfcfa] px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Perimetro attivo</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {activeFilters.map((item) => (
              <span
                key={item}
                className="rounded-full border border-[#d7e5db] bg-white px-3 py-1 text-xs font-medium text-[#1D4E35]"
              >
                {item}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[#dfe7df] bg-[#f8fbf8] px-4 py-3">
        <div className="min-w-[12rem] flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Quick filter mode</p>
          <div className="mt-2">
            <FilterPillGroup options={quickModeOptions} value={modeFilter} onChange={setModeFilter} />
          </div>
        </div>
        <div className="min-w-[11rem] flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Quick filter esito</p>
          <div className="mt-2">
            <FilterPillGroup options={quickSuccessOptions} value={successFilter} onChange={setSuccessFilter} />
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        <WikiAuditFilterInput label="Utente" value={usernameFilter} onChange={(event) => setUsernameFilter(event.target.value)} placeholder="username esatto" />
        <WikiAuditFilterInput label="Tool" value={toolFilter} onChange={(event) => setToolFilter(event.target.value)} placeholder="find_nas_user" />
        <WikiAuditFilterInput label="Modulo" value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)} placeholder="accessi" />
        <WikiAuditFilterSelect label="Intent" value={intentFilter} onChange={(event) => setIntentFilter(event.target.value as AuditIntentFilter)} options={intentOptions} />
        <WikiAuditFilterSelect label="Mode" value={modeFilter} onChange={(event) => setModeFilter(event.target.value as AuditModeFilter)} options={modeOptions} />
        <WikiAuditFilterSelect label="Esito" value={successFilter} onChange={(event) => setSuccessFilter(event.target.value as AuditSuccessFilter)} options={successOptions} />
      </div>
    </>
  );
}

type WikiAuditRegistryPanelProps = WikiAuditFiltersPanelProps &
  Pick<
    WikiAuditPageData,
    | "items"
    | "isLoading"
    | "page"
    | "setPage"
    | "pageCount"
    | "setRefreshTick"
    | "setSelectedLog"
    | "handleExportAudit"
    | "topTools"
    | "topModules"
    | "topIntents"
    | "topDeniedTools"
  > & { columns: ColumnDef<WikiToolAuditLog>[] };

export function WikiAuditRegistryPanel({
  items,
  isLoading,
  page,
  setPage,
  pageCount,
  setRefreshTick,
  setSelectedLog,
  handleExportAudit,
  topTools,
  topModules,
  topIntents,
  topDeniedTools,
  columns,
  ...filters
}: WikiAuditRegistryPanelProps) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Audit tool call</p>
          <h3 className="mt-1 text-lg font-semibold text-gray-900">Registro operativo Wiki Agent</h3>
          <p className="mt-1 text-sm text-gray-500">
            Filtri esatti lato backend su utente, tool e modulo. La preview domanda resta redatta e troncata.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-secondary"
            type="button"
            onClick={() => setRefreshTick((current) => current + 1)}
            disabled={isLoading}
          >
            Aggiorna
          </button>
          <button className="btn-secondary" type="button" onClick={() => void handleExportAudit()}>
            Export CSV
          </button>
        </div>
      </div>

      <WikiAuditFiltersPanel {...filters} />

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <WikiAuditDominantTile label="Tool più usato" value={topTools[0]?.key ?? "n/d"} backgroundClassName="bg-[#fafcf9]" valueClassName="text-[#1D4E35]" />
        <WikiAuditDominantTile label="Modulo dominante" value={humanizeModule(topModules[0]?.key)} backgroundClassName="bg-[#fafcf9]" valueClassName="text-[#1D4E35]" />
        <WikiAuditDominantTile label="Intent dominante" value={humanizeIntent(topIntents[0]?.key ?? "n/d")} backgroundClassName="bg-[#fafcf9]" valueClassName="text-[#1D4E35]" />
        <WikiAuditDominantTile label="Denied più frequente" value={topDeniedTools[0]?.key ?? "nessuno"} backgroundClassName="bg-[#fff8f6]" valueClassName="text-rose-700" />
      </div>

      <div className="mt-5">
        <DataTable
          data={items}
          columns={columns}
          disableSorting={false}
          onRowClick={(row) => setSelectedLog(row)}
          pagination={{
            pageIndex: page - 1,
            pageCount,
            canPreviousPage: page > 1,
            canNextPage: page < pageCount,
            onPreviousPage: () => setPage((current) => Math.max(1, current - 1)),
            onNextPage: () => setPage((current) => Math.min(pageCount, current + 1)),
          }}
        />
      </div>
    </div>
  );
}

export function useWikiAuditColumns() {
  const columns = useMemo<ColumnDef<WikiToolAuditLog>[]>(
    () => [
      {
        header: "Quando",
        accessorKey: "created_at",
        cell: ({ row }) => <span className="text-sm text-gray-700">{formatWikiAuditCreatedAt(row.original.created_at)}</span>,
      },
      {
        header: "Utente",
        accessorKey: "username",
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-gray-900">{row.original.username}</p>
            <p className="truncate text-xs text-gray-400">{row.original.role}</p>
          </div>
        ),
      },
      {
        header: "Tool",
        accessorKey: "tool_name",
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-[#1D4E35]">{row.original.tool_name}</p>
            <p className="truncate text-xs text-gray-400">{humanizeModule(row.original.module_key)}</p>
          </div>
        ),
      },
      {
        header: "Intent / Mode",
        accessorKey: "intent",
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{humanizeIntent(row.original.intent)}</Badge>
            <Badge variant={modeBadgeVariant(row.original.mode)}>{humanizeMode(row.original.mode)}</Badge>
          </div>
        ),
      },
      {
        header: "Esito",
        accessorKey: "success",
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={successBadgeVariant(row.original.success)}>
              {formatWikiAuditBoolean(row.original.success, "Successo", "Denied")}
            </Badge>
            <Badge variant={row.original.found ? "info" : "warning"}>
              {formatWikiAuditBoolean(row.original.found, "Found", "No match")}
            </Badge>
          </div>
        ),
      },
      {
        header: "Domanda",
        accessorKey: "question_preview",
        cell: ({ row }) => (
          <div className="min-w-[16rem] max-w-[28rem]">
            <p className="line-clamp-2 text-sm text-gray-700">{row.original.question_preview}</p>
            <p className="mt-1 truncate font-mono text-[11px] text-gray-400">{row.original.question_hash}</p>
          </div>
        ),
      },
      {
        header: "Latenza",
        accessorKey: "latency_ms",
        cell: ({ row }) => <span className="text-sm text-gray-700">{formatWikiAuditLatency(row.original.latency_ms)}</span>,
      },
    ],
    [],
  );

  return columns;
}
