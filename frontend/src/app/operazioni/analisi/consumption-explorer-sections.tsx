interface FuelStationUsageItem { station_name: string; refuel_count: number; total_liters: number; total_cost: number }
interface FuelRelatedUsageItem { id: string; label: string; refuel_count: number; total_liters: number; total_cost: number; avg_price_per_liter?: number | null; avg_refuel_cost?: number | null; avg_liters_per_refuel?: number | null; [key: string]: unknown }
export interface FuelTopItem {
  id: string;
  label: string;
  total_liters: number;
  total_cost: number;
  refuel_count: number;
  total_km?: number | null;
  avg_consumption_l_per_100km?: number | null;
  consumption_coefficient?: number | null;
  consumption_judgement?: string | null;
  avg_price_per_liter?: number | null;
  avg_refuel_cost?: number | null;
  avg_liters_per_refuel?: number | null;
  top_stations?: FuelStationUsageItem[];
  related?: FuelRelatedUsageItem[];
  [key: string]: unknown
}

function InlineHelp({ text }: { text: string }) {
  return (
    <span
      title={text}
      className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-gray-300 bg-white text-[10px] font-semibold text-gray-500 cursor-help"
    >
      ?
    </span>
  );
}

export function formatLiters(value: number | null | undefined): string {
  return value == null ? "—" : `${Number(value).toLocaleString("it-IT", { maximumFractionDigits: 2 })} L`;
}

function formatKilometers(value: number | null | undefined): string {
  return value == null
    ? "—"
    : `${Number(value).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

export function formatEuro(value: number | null | undefined, digits = 2): string {
  return value == null ? "—" : `€ ${Number(value).toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function formatConsumption(value: number | null | undefined): string {
  return value == null ? "—" : Number(value).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function consumptionTone(judgement: string | null | undefined): string {
  if (judgement === "OK") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (judgement === "Alto") return "border-amber-200 bg-amber-50 text-amber-700";
  if (judgement) return "border-rose-200 bg-rose-50 text-rose-700";
  return "border-gray-200 bg-white text-gray-500";
}

function asNumber(value: number | null | undefined): number {
  return value ?? Number.NEGATIVE_INFINITY;
}

interface ConsumptionExplorerCopy {
  intro: string;
  introHelp: string;
  searchLabel: string;
  searchPlaceholder: string;
  noMatchText: string;
  badgeClassName: string;
  litersTitle: string;
  kmTitle: string;
  consumptionTitle: string;
  refuelsTitle: string;
  priceHelp: string;
  refuelCostHelp: string;
  extraStatLabel: string;
  extraStatHelp: string;
  detailTitle: string;
  detailHelp: string;
  detailUnit: string;
  detailEmptyText: string;
}

export const VEHICLE_EXPLORER_COPY: ConsumptionExplorerCopy = {
  intro: "Ogni riga mostra il riepilogo consumo; espandi per vedere le stazioni più usate.",
  introHelp: "L/100km indica i litri consumati ogni 100 km. Consumo confronta il valore rilevato con un riferimento atteso per quel tipo di mezzo. €/L è il costo medio per litro, € medio il costo medio per rifornimento, L medi i litri medi per rifornimento.",
  searchLabel: "Cerca veicolo",
  searchPlaceholder: "Cerca targa o mezzo",
  noMatchText: "Nessun veicolo trovato con il filtro corrente.",
  badgeClassName: "bg-[#edf5f0] px-1.5 text-[10px] font-semibold text-[#1D4E35]",
  litersTitle: "Litri totali riforniti dal mezzo nel periodo selezionato.",
  kmTitle: "Chilometri percorsi dal mezzo nel periodo, stimati dalle sessioni chiuse.",
  consumptionTitle: "Consumo medio espresso in litri ogni 100 chilometri.",
  refuelsTitle: "Numero totale di rifornimenti registrati per il mezzo nel periodo.",
  priceHelp: "Costo medio per litro calcolato sui rifornimenti del mezzo nel periodo.",
  refuelCostHelp: "Costo medio di ciascun rifornimento del mezzo nel periodo.",
  extraStatLabel: "L medi",
  extraStatHelp: "Litri medi caricati per ogni rifornimento del mezzo nel periodo.",
  detailTitle: "Stazioni di servizio più usate",
  detailHelp: "Mostra i distributori più frequenti per il mezzo selezionato, ordinati per utilizzo nel periodo.",
  detailUnit: "stazioni",
  detailEmptyText: "Nessuna stazione associata nel periodo.",
};

export const OPERATOR_EXPLORER_COPY: ConsumptionExplorerCopy = {
  intro: "Righe espandibili con il riepilogo consumo e il dettaglio mezzi usati per ciascun operatore.",
  introHelp: "Relazioni uso mostra i mezzi associati all'operatore nel periodo e i relativi consumi. Le metriche L/100km, €/L, € medio e L medi sono calcolate sui rifornimenti attribuiti all'operatore.",
  searchLabel: "Cerca operatore",
  searchPlaceholder: "Cerca operatore",
  noMatchText: "Nessun operatore trovato con il filtro corrente.",
  badgeClassName: "bg-[#eef2ff] px-1.5 text-[10px] font-semibold text-[#3650a6]",
  litersTitle: "Litri totali attribuiti all'operatore nel periodo selezionato.",
  kmTitle: "Chilometri associati all'operatore nel periodo, stimati dalle sessioni chiuse.",
  consumptionTitle: "Consumo medio espresso in litri ogni 100 chilometri per l'operatore.",
  refuelsTitle: "Numero totale di rifornimenti attribuiti all'operatore nel periodo.",
  priceHelp: "Costo medio per litro dei rifornimenti attribuiti all'operatore.",
  refuelCostHelp: "Costo medio per rifornimento attribuito all'operatore nel periodo.",
  extraStatLabel: "Mezzi",
  extraStatHelp: "Numero di mezzi associati all'operatore nel dettaglio espandibile.",
  detailTitle: "Relazioni uso (operatore → mezzi)",
  detailHelp: "Dettaglio dei mezzi usati dall'operatore con consumi, prezzo medio e frequenza rifornimenti nel periodo.",
  detailUnit: "mezzi",
  detailEmptyText: "Nessun mezzo associabile nel periodo.",
};

export function selectConsumptionRows(rows: FuelTopItem[], search: string, sortBy: string, showAll: boolean) {
  const normalizedSearch = search.trim().toLowerCase();
  const filteredRows = normalizedSearch
    ? rows.filter((row) => row.label.toLowerCase().includes(normalizedSearch))
    : rows;
  const sortedRows = [...filteredRows].sort((a, b) => {
    switch (sortBy) {
      case "name_asc":
        return a.label.localeCompare(b.label, "it");
      case "km_desc":
        return asNumber(b.total_km) - asNumber(a.total_km);
      case "cost_desc":
        return asNumber(b.total_cost) - asNumber(a.total_cost);
      case "refuels_desc":
        return b.refuel_count - a.refuel_count;
      case "consumption_desc":
        return asNumber(b.avg_consumption_l_per_100km) - asNumber(a.avg_consumption_l_per_100km);
      case "liters_desc":
      default:
        return asNumber(b.total_liters) - asNumber(a.total_liters);
    }
  });
  const visibleRows = showAll || normalizedSearch ? sortedRows : sortedRows.slice(0, 6);
  return { filteredRows, visibleRows };
}

function ConsumptionExplorerFilters({
  copy,
  search,
  onSearchChange,
  sortBy,
  onSortChange,
  resultCount,
}: {
  copy: ConsumptionExplorerCopy;
  search: string;
  onSearchChange: (value: string) => void;
  sortBy: string;
  onSortChange: (value: string) => void;
  resultCount: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#e8ede7] bg-[#f8faf8] px-3 py-3">
      <label className="min-w-[220px] flex-1">
        <span className="sr-only">{copy.searchLabel}</span>
        <input
          type="text"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={copy.searchPlaceholder}
          className="w-full rounded-full border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#9db7a5] focus:ring-2 focus:ring-[#dbe9de]"
        />
      </label>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-gray-500">
          <span>Ordina</span>
          <select
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value)}
            className="rounded-full border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700 outline-none transition focus:border-[#9db7a5] focus:ring-2 focus:ring-[#dbe9de]"
          >
            <option value="liters_desc">Litri ↓</option>
            <option value="km_desc">Km ↓</option>
            <option value="consumption_desc">L/100km ↓</option>
            <option value="cost_desc">Costo ↓</option>
            <option value="refuels_desc">Rifornimenti ↓</option>
            <option value="name_asc">Nome A-Z</option>
          </select>
        </label>
        <span className="text-xs text-gray-500">
          {resultCount} risultati
        </span>
      </div>
    </div>
  );
}

export function ConsumptionExplorerLayout({
  copy,
  totalCount,
  showAll,
  onToggleShowAll,
  search,
  onSearchChange,
  sortBy,
  onSortChange,
  resultCount,
  visibleCount,
  children,
}: {
  copy: ConsumptionExplorerCopy;
  totalCount: number;
  showAll: boolean;
  onToggleShowAll: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  sortBy: string;
  onSortChange: (value: string) => void;
  resultCount: number;
  visibleCount: number;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs text-gray-500">
          <span>{copy.intro}</span>
          <InlineHelp text={copy.introHelp} />
        </p>
        {totalCount > 6 ? (
          <button
            type="button"
            onClick={onToggleShowAll}
            className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700 transition hover:bg-gray-200"
          >
            {showAll ? "Mostra meno" : `Mostra tutti (${totalCount})`}
          </button>
        ) : null}
      </div>

      <ConsumptionExplorerFilters
        copy={copy}
        search={search}
        onSearchChange={onSearchChange}
        sortBy={sortBy}
        onSortChange={onSortChange}
        resultCount={resultCount}
      />

      <div className="space-y-2">
        {children}
        {visibleCount === 0 ? (
          <div className="rounded-[18px] border border-dashed border-[#d8dfd8] bg-[#f8faf8] px-4 py-6 text-center text-sm text-gray-500">
            {copy.noMatchText}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ConsumptionRowDetail({
  copy,
  detailCount,
  detailTable,
}: {
  copy: ConsumptionExplorerCopy;
  detailCount: number;
  detailTable: React.ReactNode;
}) {
  return (
    <div className="border-t border-[#eef2ec] bg-[#f8fbf8] px-4 py-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">
          <span>{copy.detailTitle}</span>
          <InlineHelp text={copy.detailHelp} />
        </p>
        <span className="text-xs text-gray-500">{detailCount} {copy.detailUnit}</span>
      </div>
      {detailCount === 0 ? (
        <p className="text-sm text-gray-400">{copy.detailEmptyText}</p>
      ) : (
        detailTable
      )}
    </div>
  );
}

export function ConsumptionRowCard({
  copy,
  row,
  index,
  isExpanded,
  onToggle,
  labelContent,
  extraStatValue,
  detailCount,
  detailTable,
}: {
  copy: ConsumptionExplorerCopy;
  row: FuelTopItem;
  index: number;
  isExpanded: boolean;
  onToggle: () => void;
  labelContent: React.ReactNode;
  extraStatValue: React.ReactNode;
  detailCount: number;
  detailTable: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-[20px] border border-[#e4e8e2] bg-[linear-gradient(180deg,_#ffffff,_#fafcf9)] shadow-sm">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-3.5 py-2.5 text-left transition hover:bg-[#f7faf7]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full ${copy.badgeClassName}`}>
                {index + 1}
              </span>
              {labelContent}
              <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${consumptionTone(row.consumption_judgement)}`}>
                {row.consumption_judgement ?? "—"}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] text-gray-500">
              <span title={copy.litersTitle} className="rounded-full border border-gray-200 bg-white px-1.5 py-0.5">{formatLiters(row.total_liters)}</span>
              <span title={copy.kmTitle} className="rounded-full border border-gray-200 bg-white px-1.5 py-0.5">{formatKilometers(row.total_km)}</span>
              <span title={copy.consumptionTitle} className="rounded-full border border-gray-200 bg-white px-1.5 py-0.5">L/100km {formatConsumption(row.avg_consumption_l_per_100km)}</span>
              <span className="rounded-full border border-gray-200 bg-white px-1.5 py-0.5">{formatEuro(row.total_cost)}</span>
              <span title={copy.refuelsTitle} className="rounded-full border border-gray-200 bg-white px-1.5 py-0.5">{row.refuel_count} riforn.</span>
            </div>
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-1 text-right text-[10px] text-gray-500 sm:grid-cols-3">
            <div className="rounded-lg border border-[#eef2ec] bg-white px-2 py-1">
              <p className="flex items-center justify-end gap-1">€/L <InlineHelp text={copy.priceHelp} /></p>
              <p className="mt-0.5 font-semibold text-gray-900">{formatEuro(row.avg_price_per_liter, 3)}</p>
            </div>
            <div className="rounded-lg border border-[#eef2ec] bg-white px-2 py-1">
              <p className="flex items-center justify-end gap-1">€ medio <InlineHelp text={copy.refuelCostHelp} /></p>
              <p className="mt-0.5 font-semibold text-gray-900">{formatEuro(row.avg_refuel_cost)}</p>
            </div>
            <div className="col-span-2 rounded-lg border border-[#eef2ec] bg-white px-2 py-1 sm:col-span-1">
              <p className="flex items-center justify-end gap-1">{copy.extraStatLabel} <InlineHelp text={copy.extraStatHelp} /></p>
              <p className="mt-0.5 font-semibold text-gray-900">{extraStatValue}</p>
            </div>
          </div>
        </div>
      </button>

      {isExpanded ? <ConsumptionRowDetail copy={copy} detailCount={detailCount} detailTable={detailTable} /> : null}
    </div>
  );
}

export function UnknownOperatorLabel({ onResolveClick }: { onResolveClick: () => void }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1.5">
      <span className="text-sm font-semibold italic text-gray-500">Non identificato</span>
      <span
        role="button"
        tabIndex={0}
        onClick={(event) => {
          event.stopPropagation();
          onResolveClick();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            onResolveClick();
          }
        }}
        className="text-[11px] text-amber-600 underline underline-offset-2 hover:text-amber-800"
      >
        risolvi anomalie
      </span>
    </span>
  );
}
