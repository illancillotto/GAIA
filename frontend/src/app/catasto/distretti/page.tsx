"use client";

import { useEffect, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CatastoPage } from "@/components/catasto/catasto-page";
import {
  DistrettiKpiGrid,
  DistrettiModal,
  DistrettiSpotlightPanel,
  DistrettiStatusPanel,
  PanelHeading,
  formatCompactNumber,
  formatEuro,
} from "@/components/catasto/distretti/distretti-overview-sections";
import { currentYear, getLatestImportedAnno } from "@/components/catasto/distretti/use-distretto-detail";
import {
  type DistrettoRow,
  useDistrettiAggregates,
  useDistrettiColumns,
  useDistrettiStatus,
} from "@/components/catasto/distretti/use-distretti-overview";
import { DataTable } from "@/components/table/data-table";
import { AlertBanner } from "@/components/ui/alert-banner";
import { catastoGetDistrettoKpi, catastoGetImportHistory, catastoListDistretti } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";

const DISTRETTO_COLORS = [
  "#2E7D32",
  "#1565C0",
  "#EF6C00",
  "#6A1B9A",
  "#00838F",
  "#C2185B",
  "#9E9D24",
  "#5D4037",
  "#1976D2",
  "#F9A825",
  "#455A64",
  "#AD1457",
];

const CHART_COLORS = DISTRETTO_COLORS;
const OPERATIONS_PRIMARY_COLORS = ["#14532d", "#166534", "#047857", "#0f766e", "#0369a1", "#1d4ed8"];
const OPERATIONS_ALERT_COLORS = ["#f97316", "#ea580c", "#ef4444", "#dc2626", "#fb7185", "#f43f5e"];
const VALUE_0648_COLORS = ["#1d4e35", "#2E7D32", "#1565C0", "#6A1B9A", "#00838F"];
const VALUE_0985_COLORS = ["#8cb39d", "#9fbda9", "#9bb8c7", "#b4a7c8", "#9dc7c3"];

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function renderDistrettoTick(props: {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string };
}) {
  const { x = 0, y = 0, payload } = props;
  const xPos = typeof x === "number" ? x : Number(x);
  const yPos = typeof y === "number" ? y : Number(y);
  const raw = String(payload?.value ?? "");
  const [short, ...restParts] = raw.split(" · ");
  const rest = restParts.join(" · ");

  return (
    <g transform={`translate(${xPos},${yPos})`}>
      <text textAnchor="middle" fill="#475569">
        <tspan x={0} dy="0" className="fill-slate-700 text-[11px] font-semibold">
          {short}
        </tspan>
        {rest ? (
          <tspan x={0} dy="14" className="fill-slate-400 text-[10px]">
            {rest.length > 18 ? `${rest.slice(0, 18)}…` : rest}
          </tspan>
        ) : null}
      </text>
    </g>
  );
}

const chartLabelFormatter: NonNullable<ComponentProps<typeof Tooltip>["labelFormatter"]> = (_, payload) => {
  const item = payload?.[0]?.payload as { fullName?: string } | undefined;
  return item?.fullName ?? "";
};

function renderBarCells(data: Array<{ name: string }>, suffix: string, colors: string[]) {
  return data.map((entry, index) => (
    <Cell key={`${entry.name}-${suffix}`} fill={colors[index % colors.length]} />
  ));
}

function DistrettiChartPanel({
  eyebrow,
  title,
  data,
  children,
}: {
  eyebrow: string;
  title: string;
  data: Array<{ name: string }>;
  children: ReactNode;
}) {
  return (
    <article className="overflow-hidden rounded-[1.75rem] border border-[#e7efe8] bg-white shadow-[0_16px_45px_rgba(15,23,42,0.07)]">
      <PanelHeading eyebrow={eyebrow} title={title} />
      <div className="h-[320px] bg-[linear-gradient(180deg,#f8fbf9_0%,#ffffff_55%)] px-4 py-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 28 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dfe7e2" />
            <XAxis dataKey="name" tickLine={false} axisLine={false} interval={0} height={44} tick={renderDistrettoTick} />
            {children}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}

function DistrettiNotice({
  message,
  variant,
  title,
}: {
  message: string | null;
  variant: "warning" | "danger";
  title: string;
}) {
  return message ? (
    <AlertBanner variant={variant} title={title}>
      {message}
    </AlertBanner>
  ) : null;
}

export default function CatastoDistrettiPage() {
  const [anno, setAnno] = useState<number>(currentYear());
  const [rows, setRows] = useState<DistrettoRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [annoNotice, setAnnoNotice] = useState<string | null>(null);
  const [selectedDistretto, setSelectedDistretto] = useState<DistrettoRow | null>(null);

  useEffect(() => {
    async function load(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;

      setIsLoading(true);
      try {
        const [distretti, importHistory] = await Promise.all([
          catastoListDistretti(token),
          catastoGetImportHistory(token),
        ]);
        const relevantDistretti = distretti.filter((distretto) => distretto.num_distretto !== "FD");

        const latestImportedAnno = getLatestImportedAnno(importHistory);
        const nowYear = currentYear();
        const notice =
          latestImportedAnno != null && latestImportedAnno < nowYear
            ? `L'anno corrente (${nowYear}) non risulta ancora caricato. Mostro i dati dell'anno ${latestImportedAnno}.`
            : null;
        if (latestImportedAnno != null && latestImportedAnno !== anno) {
          setAnno(latestImportedAnno);
          setAnnoNotice(notice);
          return;
        }
        setAnnoNotice(notice);

        const kpis = await Promise.all(
          relevantDistretti.map(async (d) => {
            try {
              const kpi = await catastoGetDistrettoKpi(token, d.id, anno);
              return { distrettoId: d.id, kpi } as const;
            } catch {
              return { distrettoId: d.id, kpi: null } as const;
            }
          }),
        );
        const kpiIndex = Object.fromEntries(kpis.map((k) => [k.distrettoId, k.kpi]));
        setRows(
          relevantDistretti.map((d) => {
            const kpi = kpiIndex[d.id] ?? null;
            const superficieHa = kpi ? Number(kpi.superficie_irrigabile_mq || 0) / 10_000 : 0;
            const importoTotale = kpi ? Number(kpi.importo_totale_0648 || 0) + Number(kpi.importo_totale_0985 || 0) : 0;
            const priorityScore = kpi
              ? (kpi.anomalie_error ?? 0) * 1000 + (kpi.totale_anomalie ?? 0) * 25 + (kpi.totale_utenze ?? 0)
              : 0;
            return { ...d, kpi, superficieHa, importoTotale, priorityScore };
          }),
        );
        setLoadError(null);
      } catch (error) {
        setLoadError(errorMessageOr(error, "Errore caricamento distretti"));
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, [anno]);

  const aggregates = useDistrettiAggregates(rows);
  const status = useDistrettiStatus(rows, aggregates.rankedRows);
  const columns = useDistrettiColumns();

  return (
    <CatastoPage
      title="Distretti"
      description="Vista operativa dei distretti catastali con priorità, carico anomalie e peso economico per anno campagna."
      breadcrumb="Catasto / Distretti"
      requiredModule="catasto"
    >
      <div className="page-stack">
        <section className="overflow-hidden rounded-[2rem] border border-[#d8efe1] bg-[radial-gradient(circle_at_top_left,_rgba(34,197,94,0.18),_transparent_36%),linear-gradient(135deg,#f7fcf8_0%,#eef7f2_52%,#fdfdfb_100%)] shadow-[0_20px_60px_rgba(15,23,42,0.08)]">
          <div className="flex flex-col gap-6 p-6 md:p-7 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#b9dfc8] bg-white/80 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#1d4e35]">
                Distretto intelligence
                <span className="rounded-full bg-[#e3f4e8] px-2 py-0.5 text-[11px] normal-case tracking-normal text-[#2d6b47]">
                  {isLoading ? "aggiornamento" : `anno ${anno}`}
                </span>
              </div>
              <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 md:text-4xl">Cruscotto distretti più leggibile e operativo</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
                Riepilogo immediato di copertura, valore economico e aree da seguire prima. La classifica combina errori, anomalie e volume utenze.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Anno campagna</span>
                <select className="form-control mt-1 w-[170px] bg-white" value={String(anno)} onChange={(e) => setAnno(Number(e.target.value))}>
                  {[currentYear() + 1, currentYear(), currentYear() - 1, currentYear() - 2].map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </section>

        <DistrettiNotice message={loadError} variant="danger" title="Errore caricamento" />
        <DistrettiNotice message={annoNotice} variant="warning" title="Anno campagna" />

        <DistrettiKpiGrid isLoading={isLoading} totals={aggregates.totals} />

        <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
          <DistrettiSpotlightPanel isLoading={isLoading} spotlightRows={status.spotlightRows} setSelectedDistretto={setSelectedDistretto} />
          <DistrettiStatusPanel isLoading={isLoading} totals={aggregates.totals} statusBreakdown={status.statusBreakdown} rows={rows} />
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <DistrettiChartPanel eyebrow="Chart anomalie" title="Top distretti per carico operativo" data={aggregates.topOperationalData}>
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip labelFormatter={chartLabelFormatter} />
            <Bar dataKey="anomalie" name="Anomalie" radius={[8, 8, 0, 0]}>
              {renderBarCells(aggregates.topOperationalData, "anomalie", OPERATIONS_PRIMARY_COLORS)}
            </Bar>
            <Bar dataKey="errori" name="Errori" radius={[8, 8, 0, 0]}>
              {renderBarCells(aggregates.topOperationalData, "errori", OPERATIONS_ALERT_COLORS)}
            </Bar>
          </DistrettiChartPanel>

          <DistrettiChartPanel eyebrow="Chart valore" title="Dove si concentra il valore economico" data={aggregates.economicData}>
            <YAxis tickLine={false} axisLine={false} tickFormatter={(value) => formatCompactNumber(Number(value))} />
            <Tooltip
              labelFormatter={chartLabelFormatter}
              formatter={(value) => formatEuro(asNumber(value))}
            />
            <Bar dataKey="importo0648" name="Importo 0648" radius={[8, 8, 0, 0]}>
              {renderBarCells(aggregates.economicData, "0648", VALUE_0648_COLORS)}
            </Bar>
            <Bar dataKey="importo0985" name="Importo 0985" radius={[8, 8, 0, 0]}>
              {renderBarCells(aggregates.economicData, "0985", VALUE_0985_COLORS)}
            </Bar>
          </DistrettiChartPanel>
        </div>

        <article className="rounded-[1.75rem] border border-[#e7efe8] bg-white shadow-[0_16px_45px_rgba(15,23,42,0.07)]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
            <div>
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-[#5f7d68]">Lista completa</p>
              <h2 className="mt-1 text-xl font-semibold text-slate-950">Tabella distretti</h2>
              <p className="mt-1 text-sm text-slate-500">Click sulla riga per aprire il dettaglio operativo del distretto.</p>
            </div>
            <p className="text-sm text-slate-500">{isLoading ? "Caricamento…" : `${rows.length} distretti`}</p>
          </div>

          <div className="px-6 py-5">
            <DataTable
              data={aggregates.rankedRows}
              columns={columns}
              initialPageSize={12}
              emptyTitle={isLoading ? "Caricamento…" : "Nessun distretto"}
              emptyDescription={isLoading ? "Sto caricando i distretti dal backend." : "Non risultano distretti disponibili."}
              onRowClick={(row) => setSelectedDistretto(row)}
              initialSorting={[{ id: "priority", desc: true }]}
            />
          </div>
        </article>

        <DistrettiModal selectedDistretto={selectedDistretto} setSelectedDistretto={setSelectedDistretto} />
      </div>
    </CatastoPage>
  );
}
