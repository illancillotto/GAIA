import type { Dispatch, SetStateAction } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { MetricCard } from "@/components/ui/metric-card";
import type { CatIndiceOverview } from "@/types/catasto";

import { formatInteger } from "./indici-format";
import type { useIndiciInsights, useIndiciSelection } from "./use-indici-data";

type IndiciSelection = ReturnType<typeof useIndiciSelection>;
type IndiciInsights = ReturnType<typeof useIndiciInsights>;

const INDEX_COLORS: Record<string, string> = {
  alta_pressione: "#14532d",
  bassa_pressione: "#1d4ed8",
  canaletta: "#ea580c",
  non_classificato: "#64748b",
};

function RankingList({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle: string;
  items: Array<{
    key: string;
    label: string;
    value: string;
    detail: string;
  }>;
}) {
  return (
    <div className="rounded-3xl border border-[#d7e4da] bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        <span className="rounded-full border border-[#d7e4da] bg-[#f7fbf8] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5f7d68]">
          Top {Math.min(items.length, 5)}
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#d7e4da] bg-[#f7fbf8] px-4 py-6 text-sm text-slate-500">Nessun dato disponibile.</p>
        ) : (
          items.slice(0, 5).map((item, index) => (
            <div key={item.key} className="flex items-center justify-between gap-4 rounded-2xl border border-[#eef4ef] bg-[#fbfdfb] px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  {index + 1}. {item.label}
                </p>
                <p className="truncate text-xs text-slate-500">{item.detail}</p>
              </div>
              <p className="shrink-0 text-sm font-semibold text-[#1d4e35]">{item.value}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function IndiciQuadroPanel({
  overview,
  selectedIndice,
  setSelectedIndice,
  chartData,
}: {
  overview: CatIndiceOverview | null;
  selectedIndice: string;
  setSelectedIndice: Dispatch<SetStateAction<string>>;
  chartData: IndiciSelection["chartData"];
}) {
  return (
    <article className="panel-card">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5f7d68]">Quadro indici</p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Distribuzione particelle per indice operativo</h2>
      <p className="mt-2 text-sm text-slate-500">La vista unisce classificazione distretti, superfici e colture ruolo per offrire un ingresso analitico dedicato.</p>

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {(overview?.items ?? []).map((item) => (
          <button
            key={item.indice_key}
            type="button"
            className={
              selectedIndice === item.indice_key
                ? "rounded-3xl border border-[#1d4e35] bg-[#1d4e35] p-4 text-left text-white shadow-lg"
                : "rounded-3xl border border-[#d7e4da] bg-white p-4 text-left text-slate-800 shadow-sm transition hover:border-[#1d4e35]"
            }
            onClick={() => setSelectedIndice(item.indice_key)}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.16em] opacity-80">{item.indice_label}</p>
            <p className="mt-3 text-2xl font-semibold">{formatInteger(item.particelle_count)}</p>
            <p className="mt-1 text-sm opacity-80">{item.distretti_count} distretti</p>
          </button>
        ))}
      </div>

      <div className="mt-6 h-[320px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip formatter={(value) => [formatInteger(Number(value)), "Particelle"]} />
            <Bar dataKey="particelle" radius={[12, 12, 0, 0]}>
              {chartData.map((entry) => (
                <Cell key={entry.key} fill={INDEX_COLORS[entry.key] ?? INDEX_COLORS.non_classificato} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}

export function IndiciInsightsSection({
  cropChartData,
  selectedIndice,
  qualityCards,
  topComuni,
  topDistretti,
  topColtureByImporto,
}: {
  cropChartData: IndiciSelection["cropChartData"];
  selectedIndice: string;
  qualityCards: IndiciInsights["qualityCards"];
  topComuni: IndiciInsights["topComuni"];
  topDistretti: IndiciInsights["topDistretti"];
  topColtureByImporto: IndiciInsights["topColtureByImporto"];
}) {
  return (
    <section className="grid gap-6 xl:grid-cols-2">
      <article className="panel-card">
        <div>
          <p className="text-sm font-semibold text-slate-900">Colture prevalenti</p>
          <p className="text-xs text-slate-500">Top colture dell&apos;ultima annualita ruolo disponibile per l&apos;indice selezionato.</p>
        </div>
        <div className="mt-4 h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={cropChartData} layout="vertical" margin={{ top: 8, right: 8, left: 12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" tickLine={false} axisLine={false} />
              <YAxis dataKey="coltura" type="category" tickLine={false} axisLine={false} width={120} />
              <Tooltip formatter={(value) => [formatInteger(Number(value)), "Particelle"]} />
              <Bar dataKey="particelle" fill={INDEX_COLORS[selectedIndice] ?? INDEX_COLORS.non_classificato} radius={[0, 12, 12, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </article>

      <article className="panel-card">
        <div>
          <p className="text-sm font-semibold text-slate-900">Approfondimenti operativi</p>
          <p className="text-xs text-slate-500">Ranking economici e segnali di qualita dati per decidere dove intervenire prima.</p>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {qualityCards.map((item) => (
            <MetricCard key={item.label} label={item.label} value={item.value} sub={item.sub} />
          ))}
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <RankingList title="Top comuni" subtitle="Ordinati per importo ruolo" items={topComuni} />
          <RankingList title="Top distretti" subtitle="Distretti dell'indice per peso economico" items={topDistretti} />
          <RankingList title="Top colture" subtitle="Colture ordinate per importo ruolo" items={topColtureByImporto} />
        </div>
      </article>
    </section>
  );
}
