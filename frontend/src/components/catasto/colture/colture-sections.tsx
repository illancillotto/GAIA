import type { ComponentProps, Dispatch, ReactNode, SetStateAction } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import {
  formatDecimal,
  formatEuro,
  formatEuroOrDash,
  formatMaybe,
} from "@/components/catasto/colture/colture-format";
import { DataTable } from "@/components/table/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { SearchIcon } from "@/components/ui/icons";
import type { CatColturaBreakdownItem, CatColturaOverview, CatColturaSummary } from "@/types/catasto";

const BREAKDOWN_SECTIONS: { key: "distretti" | "indici" | "comuni"; title: string; emptyDescription: string }[] = [
  { key: "distretti", title: "Incrocio distretto", emptyDescription: "Seleziona una coltura per vedere il breakdown per distretto." },
  { key: "indici", title: "Incrocio indice", emptyDescription: "Seleziona una coltura per vedere il breakdown per indice." },
  { key: "comuni", title: "Incrocio comune", emptyDescription: "Seleziona una coltura per vedere il breakdown per comune." },
];

const QUALITY_STYLES: Record<string, string> = {
  misto: "border-[#1d4e35] bg-[#1d4e35] text-white",
  reale: "border-[#1d4ed8] bg-[#eff6ff] text-[#1d4ed8]",
  stimato: "border-[#b45309] bg-[#fff7ed] text-[#b45309]",
};

function topBreakdowns(items: CatColturaBreakdownItem[]): CatColturaBreakdownItem[] {
  return items.slice(0, 8);
}

type ChartPoint = { importo: number; consumo: number };

function chartTooltipFormatter(importoLabel: string, consumoLabel: string): NonNullable<ComponentProps<typeof Tooltip>["formatter"]> {
  return (value, name) => [name === "importo" ? formatEuro(Number(value)) : `${formatDecimal(Number(value))} mc`, name === "importo" ? importoLabel : consumoLabel];
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label>
      <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{label}</span>
      {children}
    </label>
  );
}

export function PanelHeading({ eyebrow, title, description }: { eyebrow: string; title: ReactNode; description: string }) {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5f7d68]">{eyebrow}</p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{title}</h2>
      <p className="mt-2 text-sm text-slate-500">{description}</p>
    </>
  );
}

export function ColtureFiltersPanel({
  overview,
  selectedAnno,
  setSelectedAnno,
  groupFilter,
  setGroupFilter,
  qualityFilter,
  setQualityFilter,
  search,
  setSearch,
}: {
  overview: CatColturaOverview | null;
  selectedAnno: number | null;
  setSelectedAnno: Dispatch<SetStateAction<number | null>>;
  groupFilter: string;
  setGroupFilter: Dispatch<SetStateAction<string>>;
  qualityFilter: string;
  setQualityFilter: Dispatch<SetStateAction<string>>;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
}) {
  return (
    <section className="panel-card">
      <div className="grid gap-4 lg:grid-cols-[180px_220px_220px_1fr]">
        <FilterField label="Anno">
          <select
            className="form-control"
            value={selectedAnno ?? ""}
            onChange={(event) => setSelectedAnno(event.target.value ? Number(event.target.value) : null)}
          >
            {(overview?.available_years ?? []).map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Gruppo coltura">
          <select className="form-control" value={groupFilter} onChange={(event) => setGroupFilter(event.target.value)}>
            <option value="">Tutti i gruppi</option>
            {(overview?.available_groups ?? []).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Qualita dato">
          <select className="form-control" value={qualityFilter} onChange={(event) => setQualityFilter(event.target.value)}>
            <option value="">Tutte</option>
            <option value="misto">Misto</option>
            <option value="reale">Reale</option>
            <option value="stimato">Stimato</option>
          </select>
        </FilterField>
        <FilterField label="Ricerca">
          <input className="form-control" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Es. mais, medica, ortive" />
        </FilterField>
      </div>
    </section>
  );
}

export function ColtureMatrixPanel({
  filteredItems,
  selectedColtura,
  setSelectedColtura,
  overviewChartData,
}: {
  filteredItems: CatColturaSummary[];
  selectedColtura: string;
  setSelectedColtura: Dispatch<SetStateAction<string>>;
  overviewChartData: (ChartPoint & { coltura: string })[];
}) {
  return (
    <article className="panel-card">
      <PanelHeading
        eyebrow="Matrice colture"
        title="Ruolo, consumi e rapporto costo/consumo"
        description="Seleziona una coltura per aprire gli incroci per distretto, indice, comune e serie storica annuale."
      />
      <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filteredItems.map((item) => (
          <button
            key={item.coltura}
            type="button"
            onClick={() => setSelectedColtura(item.coltura)}
            className={
              selectedColtura === item.coltura
                ? "rounded-3xl border border-[#1d4e35] bg-[#1d4e35] p-4 text-left text-white shadow-lg"
                : "rounded-3xl border border-[#d7e4da] bg-white p-4 text-left text-slate-800 shadow-sm transition hover:border-[#1d4e35]"
            }
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{item.coltura}</p>
                <p className="mt-1 text-xs opacity-80">{item.gruppo_coltura ?? "Gruppo non dedotto"}</p>
              </div>
              <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${QUALITY_STYLES[item.quality_badge] ?? QUALITY_STYLES.stimato}`}>
                {item.quality_badge}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="opacity-70">Importo</p>
                <p className="mt-1 font-semibold">{formatEuro(item.importo_totale)}</p>
              </div>
              <div>
                <p className="opacity-70">Consumo</p>
                <p className="mt-1 font-semibold">{formatMaybe(item.consumo_reale_mc, "mc")}</p>
              </div>
              <div>
                <p className="opacity-70">Sup. irrigata</p>
                <p className="mt-1 font-semibold">{formatMaybe(item.superficie_irrigata_ha, "ha")}</p>
              </div>
              <div>
                <p className="opacity-70">€/mc</p>
                <p className="mt-1 font-semibold">{formatEuroOrDash(item.euro_per_mc)}</p>
              </div>
            </div>
          </button>
        ))}
      </div>
      <div className="mt-6 h-[320px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={overviewChartData} margin={{ top: 8, right: 12, left: 0, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="coltura" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip formatter={chartTooltipFormatter("Importo ruolo", "Consumo reale")} />
            <Bar dataKey="importo" radius={[12, 12, 0, 0]}>
              {overviewChartData.map((entry) => (
                <Cell key={`${entry.coltura}-importo`} fill="#1d4e35" />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}

export function ColtureDetailPanel({
  selectedItem,
  yearSeriesData,
}: {
  selectedItem: CatColturaSummary | null;
  yearSeriesData: (ChartPoint & { anno: string })[];
}) {
  return (
    <article className="panel-card">
      <PanelHeading
        eyebrow="Dettaglio coltura"
        title={selectedItem?.coltura ?? "Seleziona una coltura"}
        description="Sintesi operativa per calcolo ruolo, consumi e copertura dati reali disponibili."
      />

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <MetricCard label="Particelle ruolo" value={selectedItem?.role_particelle_count ?? 0} sub="Particelle collegate alla coltura nell'anno" />
        <MetricCard label="Letture contatori" value={selectedItem?.meter_readings_count ?? 0} sub="Letture con coltura e consumo effettivo" />
        <MetricCard label="Importo" value={formatEuro(selectedItem?.importo_totale)} sub="Peso economico della coltura nel ruolo" />
        <MetricCard label="Consumo" value={formatMaybe(selectedItem?.consumo_reale_mc, "mc")} sub="Consumo idrico reale associato alle letture" />
        <MetricCard label="mc/ha" value={selectedItem?.mc_per_ha ? formatDecimal(selectedItem.mc_per_ha, 2) : "—"} sub="Rapporto consumo su superficie irrigata" />
        <MetricCard label="€/mc" value={formatEuroOrDash(selectedItem?.euro_per_mc)} sub="Rapporto costo/consumo dell'aggregato" />
      </div>

      <div className="mt-6 h-[240px] rounded-3xl border border-[#d7e4da] bg-[#f7fbf8] p-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={yearSeriesData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="anno" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip formatter={chartTooltipFormatter("Importo", "Consumo")} />
            <Bar dataKey="consumo" fill="#1d4ed8" radius={[12, 12, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}

export function ColtureBreakdownSection({
  selectedItem,
  breakdownColumns,
}: {
  selectedItem: CatColturaSummary | null;
  breakdownColumns: ColumnDef<CatColturaBreakdownItem>[];
}) {
  return (
    <section className="grid gap-6 xl:grid-cols-3">
      {BREAKDOWN_SECTIONS.map((section) => (
        <article key={section.key} className="panel-card">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5f7d68]">{section.title}</p>
          {selectedItem ? <DataTable data={topBreakdowns(selectedItem[section.key])} columns={breakdownColumns} initialPageSize={8} /> : <EmptyState icon={SearchIcon} title="Nessun dettaglio" description={section.emptyDescription} />}
        </article>
      ))}
    </section>
  );
}
