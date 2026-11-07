"use client";

import { Fragment, type ChangeEvent, type ReactNode } from "react";

import { OperazioniCollectionPanel, OperazioniMetricStrip } from "@/components/operazioni/collection-layout";
import { MetricCard } from "@/components/ui/metric-card";

import type { CruscottoActions } from "./cruscotto-actions";
import { formatDate, ReportExpandedRow } from "./report-expanded-row";
import type { CruscottoState, DashboardItem, SortKey } from "./use-cruscotto-state";

type FilterChangeHandler = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;

function formatStatusLabel(value: string): string {
  if (value === "open") return "Non presa in carico";
  if (value === "in_progress") return "In lavorazione";
  if (value === "resolved") return "Completata";
  if (value === "archived") return "Archiviata";
  return value;
}

function statusTone(value: string): string {
  if (value === "open") return "bg-red-50 text-red-700 border-red-100";
  if (value === "in_progress") return "bg-sky-50 text-sky-700 border-sky-100";
  if (value === "resolved") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  return "bg-gray-100 text-gray-700 border-gray-200";
}

function splitResponsibles(value: string | null): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

// Colonne ordinabili nello stesso ordine delle otto intestazioni dell originale, prima scritte una per una.
const SORT_COLUMNS: [SortKey, string][] = [
  ["code", "Codice"],
  ["status", "Stato"],
  ["title", "Titolo / categoria"],
  ["area", "Area"],
  ["reporter", "Segnalatore"],
  ["created_at", "Data"],
  ["events_count", "Azioni"],
  ["completion_time_minutes", "Tempo"],
];

function SortButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`text-left text-[11px] font-semibold uppercase tracking-[0.18em] ${
        active ? "text-[#1D4E35]" : "text-[#667267]"
      }`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

// Card con etichetta condivisa dai campi filtro (prima la stessa label/span ripetuta cinque volte).
function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="rounded-2xl border border-[#e4e8e2] bg-[#fbfcfa] p-4">
      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">{label}</span>
      {children}
    </label>
  );
}

// Campo testo/data condiviso da Dal, Al e Ricerca: type e placeholder assenti non producono attributi.
function TextFilterField({
  label,
  type,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: FilterChangeHandler;
  placeholder?: string;
}) {
  return (
    <FilterField label={label}>
      <input className="form-control mt-3" type={type} value={value} onChange={onChange} placeholder={placeholder} />
    </FilterField>
  );
}

// Opzioni condivise dalla select delle aree e dalla datalist dei segnalatori.
function FilterOptions({ options }: { options: { value: string; label: string }[] }) {
  return (
    <>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </>
  );
}

function ViewModeButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
        active ? "border-[#1D4E35] bg-[#edf5f0] text-[#1D4E35]" : "border-[#d9dfd6] bg-white text-gray-600"
      }`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

type CruscottoMetricStripProps = Pick<CruscottoState, "data" | "setSelectedStatuses"> &
  Pick<CruscottoActions, "applySingleStatus">;

export function CruscottoMetricStrip({ data, setSelectedStatuses, applySingleStatus }: CruscottoMetricStripProps) {
  return (
    <OperazioniMetricStrip>
      <button type="button" className="text-left" onClick={() => setSelectedStatuses([])}>
        <MetricCard label="Totale segnalazioni" value={data?.total ?? 0} sub="Dataset filtrato corrente" />
      </button>
      <button type="button" className="text-left" onClick={() => applySingleStatus("open")}>
        <MetricCard
          label="Non prese in carico"
          value={data?.aggregates.by_status.open ?? 0}
          sub="Click per filtrare la lista"
          variant="danger"
        />
      </button>
      <button type="button" className="text-left" onClick={() => applySingleStatus("in_progress")}>
        <MetricCard
          label="In lavorazione"
          value={data?.aggregates.by_status.in_progress ?? 0}
          sub="Segnalazioni in gestione"
          variant="info"
        />
      </button>
      <button type="button" className="text-left" onClick={() => applySingleStatus("resolved")}>
        <MetricCard
          label="Completate"
          value={data?.aggregates.by_status.resolved ?? 0}
          sub="Segnalazioni concluse"
          variant="success"
        />
      </button>
    </OperazioniMetricStrip>
  );
}

function StatusFilterCard({
  selectedStatuses,
  toggleStatus,
}: Pick<CruscottoState, "selectedStatuses"> & Pick<CruscottoActions, "toggleStatus">) {
  return (
    <div className="rounded-2xl border border-[#e4e8e2] bg-[#fbfcfa] p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Filtro stato</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[
          ["open", "Non presa in carico"],
          ["in_progress", "In lavorazione"],
          ["resolved", "Completata"],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
              selectedStatuses.includes(value)
                ? "border-[#1D4E35] bg-[#edf5f0] text-[#1D4E35]"
                : "border-[#d9dfd6] bg-white text-gray-600"
            }`}
            onClick={() => toggleStatus(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

type CruscottoFiltersPanelProps = Pick<
  CruscottoState,
  | "data"
  | "selectedStatuses"
  | "areaCode"
  | "setAreaCode"
  | "reporterName"
  | "setReporterName"
  | "dateFrom"
  | "setDateFrom"
  | "dateTo"
  | "setDateTo"
  | "search"
  | "setSearch"
  | "viewMode"
  | "setViewMode"
> &
  Pick<CruscottoActions, "toggleStatus" | "clearFilters" | "updateFilter"> & {
    items: DashboardItem[];
  };

export function CruscottoFiltersPanel({
  data,
  items,
  selectedStatuses,
  toggleStatus,
  areaCode,
  setAreaCode,
  reporterName,
  setReporterName,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  search,
  setSearch,
  viewMode,
  setViewMode,
  clearFilters,
  updateFilter,
}: CruscottoFiltersPanelProps) {
  const areaOptions = (data?.aggregates.by_area ?? []).map((item) => ({
    value: item.area ?? "",
    label: `${item.area ?? "Area non definita"} (${item.count})`,
  }));
  const reporterOptions = (data?.aggregates.by_reporter ?? []).map((item) => ({
    value: item.name ?? "",
    label: `${item.name ?? "Segnalatore non definito"} (${item.count})`,
  }));

  return (
    <OperazioniCollectionPanel
      title="Filtri e azioni"
      description="Stato, area, segnalatore, periodo e ricerca testuale sul dataset importato o nativo."
      count={items.length}
    >
      <div className="grid gap-4 lg:grid-cols-[1.3fr,1fr,1fr,0.8fr,0.8fr,1.2fr]">
        <StatusFilterCard selectedStatuses={selectedStatuses} toggleStatus={toggleStatus} />

        <FilterField label="Area">
          <select className="form-control mt-3" value={areaCode} onChange={updateFilter(setAreaCode)}>
            <option value="">Tutte le aree</option>
            <FilterOptions options={areaOptions} />
          </select>
        </FilterField>

        <FilterField label="Segnalatore">
          <input
            className="form-control mt-3"
            list="reporter-options"
            value={reporterName}
            onChange={updateFilter(setReporterName)}
            placeholder="Cerca per nome"
          />
          <datalist id="reporter-options">
            <FilterOptions options={reporterOptions} />
          </datalist>
        </FilterField>

        <TextFilterField label="Dal" type="date" value={dateFrom} onChange={updateFilter(setDateFrom)} />
        <TextFilterField label="Al" type="date" value={dateTo} onChange={updateFilter(setDateTo)} />
        <TextFilterField label="Ricerca" value={search} onChange={updateFilter(setSearch)} placeholder="Note, codice, segnalatore" />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <ViewModeButton active={viewMode === "list"} label="Vista lista" onClick={() => setViewMode("list")} />
          <ViewModeButton active={viewMode === "map"} label="Vista mappa" onClick={() => setViewMode("map")} />
        </div>
        <button className="btn-secondary" type="button" onClick={clearFilters}>
          Azzera filtri
        </button>
      </div>
    </OperazioniCollectionPanel>
  );
}

function CruscottoReportRow({
  item,
  expandedRows,
  setExpandedRows,
}: Pick<CruscottoState, "expandedRows" | "setExpandedRows"> & { item: DashboardItem }) {
  const responsibles = splitResponsibles(item.assigned_responsibles);
  const expanded = Boolean(expandedRows[item.id]);
  return (
    <Fragment>
      <tr
        className="cursor-pointer transition hover:bg-[#fbfcfa]"
        onClick={() =>
          setExpandedRows((current) => ({
            ...current,
            [item.id]: !current[item.id],
          }))
        }
      >
        <td className="px-4 py-4 font-semibold text-[#183325]">{item.external_code ?? item.report_number}</td>
        <td className="px-4 py-4">
          <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone(item.status)}`}>
            {formatStatusLabel(item.status)}
          </span>
        </td>
        <td className="px-4 py-4">
          <p className="font-medium text-gray-900">{item.title}</p>
          <p className="mt-1 text-xs text-gray-500">{item.source_system === "white" ? "Import White" : "Segnalazione GAIA"}</p>
        </td>
        <td className="max-w-[220px] px-4 py-4 text-gray-600">
          <span className="line-clamp-2">{item.area_code ?? "—"}</span>
        </td>
        <td className="px-4 py-4 text-gray-600">{item.reporter_name ?? "—"}</td>
        <td className="px-4 py-4 text-gray-600">{formatDate(item.created_at)}</td>
        <td className="px-4 py-4 text-gray-600">{item.events_count} azioni</td>
        <td className="px-4 py-4 text-gray-600">{item.completion_time_text ?? "—"}</td>
        <td className="px-4 py-4 text-gray-600">
          <div className="flex flex-wrap gap-1">
            {responsibles.slice(0, 2).map((name) => (
              <span key={name} className="rounded-full border border-[#d9dfd6] bg-[#fbfcfa] px-2.5 py-1 text-xs">
                {name}
              </span>
            ))}
            {responsibles.length > 2 ? (
              <span className="rounded-full border border-[#d9dfd6] bg-[#edf5f0] px-2.5 py-1 text-xs font-semibold text-[#1D4E35]">
                +{responsibles.length - 2}
              </span>
            ) : null}
          </div>
        </td>
      </tr>
      {expanded ? <ReportExpandedRow item={item} responsibles={responsibles} /> : null}
    </Fragment>
  );
}

type CruscottoListPanelProps = Pick<
  CruscottoState,
  "data" | "loading" | "viewMode" | "sortKey" | "expandedRows" | "setExpandedRows" | "setPage"
> &
  Pick<CruscottoActions, "toggleSort"> & {
    items: DashboardItem[];
  };

export function CruscottoListPanel({
  data,
  loading,
  viewMode,
  items,
  sortKey,
  toggleSort,
  expandedRows,
  setExpandedRows,
  setPage,
}: CruscottoListPanelProps) {
  return (
    <OperazioniCollectionPanel
      title={viewMode === "list" ? "Vista lista" : "Vista mappa"}
      description={
        viewMode === "list"
          ? "Righe ordinabili con espansione inline su note, timeline, coordinate e responsabili."
          : "Vista geografica delle segnalazioni con marker per stato."
      }
      count={items.length}
    >
      {loading ? (
        <p className="text-sm text-gray-500">Caricamento cruscotto in corso.</p>
      ) : viewMode === "map" ? (
        <div className="rounded-[24px] border border-[#e4e8e2] bg-[linear-gradient(135deg,_rgba(236,244,238,0.96),_rgba(249,247,240,0.96))] p-8 text-center">
          <p className="text-lg font-semibold text-[#183325]">Vista mappa in arrivo</p>
          <p className="mt-2 text-sm leading-6 text-gray-600">
            Il primo rilascio del cruscotto copre la vista lista completa. Le coordinate GPS sono già disponibili nell&apos;espansione di riga.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[24px] border border-[#e6ebe5]">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#edf1eb] text-sm">
              <thead className="bg-[#f7faf7]">
                <tr>
                  {SORT_COLUMNS.map(([key, label]) => (
                    <th key={key} className="px-4 py-3"><SortButton active={sortKey === key} label={label} onClick={() => toggleSort(key)} /></th>
                  ))}
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Responsabili</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1eb] bg-white">
                {items.map((item) => (
                  <CruscottoReportRow key={item.id} item={item} expandedRows={expandedRows} setExpandedRows={setExpandedRows} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-[#edf1eb] bg-[#f7faf7] px-4 py-4">
            <p className="text-sm text-gray-500">
              Pagina {data?.page ?? 1} di {data?.total_pages ?? 1}
            </p>
            <div className="flex gap-2">
              <button className="btn-secondary" type="button" disabled={(data?.page ?? 1) <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                Precedente
              </button>
              <button
                className="btn-secondary"
                type="button"
                disabled={(data?.page ?? 1) >= (data?.total_pages ?? 1)}
                onClick={() => setPage((current) => current + 1)}
              >
                Successiva
              </button>
            </div>
          </div>
        </div>
      )}
    </OperazioniCollectionPanel>
  );
}

export function CruscottoStatsPanel({ data }: Pick<CruscottoState, "data">) {
  return (
    <OperazioniCollectionPanel
      title="Statistiche"
      description="Sintesi delle concentrazioni per area, segnalatore e tempo medio di completamento."
      count={(data?.aggregates.by_area.length ?? 0) + (data?.aggregates.by_reporter.length ?? 0)}
    >
      <div className="space-y-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Top aree</p>
          <div className="mt-3 space-y-3">
            {(data?.aggregates.by_area ?? []).slice(0, 10).map((item) => (
              <div key={item.area} className="space-y-1">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate text-gray-700">{item.area}</span>
                  <span className="font-semibold text-[#183325]">{item.count}</span>
                </div>
                <div className="h-2 rounded-full bg-[#edf1eb]">
                  <div
                    className="h-2 rounded-full bg-[#1D4E35]"
                    style={{ width: `${Math.max(10, ((item.count ?? 0) / Math.max((data?.aggregates.by_area[0]?.count ?? 1), 1)) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Top segnalatori</p>
          <div className="mt-3 space-y-3">
            {(data?.aggregates.by_reporter ?? []).slice(0, 10).map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-3 rounded-2xl border border-[#e4e8e2] bg-[#fbfcfa] px-4 py-3 text-sm">
                <span className="truncate text-gray-700">{item.name}</span>
                <span className="font-semibold text-[#183325]">{item.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[24px] border border-[#e4e8e2] bg-[#fbfcfa] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Distribuzione stati</p>
          <div className="mt-3 space-y-3">
            {["open", "in_progress", "resolved"].map((status) => (
              <div key={status} className="space-y-1">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-gray-700">{formatStatusLabel(status)}</span>
                  <span className="font-semibold text-[#183325]">{data?.aggregates.by_status[status] ?? 0}</span>
                </div>
                <div className="h-2 rounded-full bg-white">
                  <div
                    className={`h-2 rounded-full ${status === "open" ? "bg-red-500" : status === "in_progress" ? "bg-sky-500" : "bg-emerald-500"}`}
                    style={{ width: `${Math.max(6, (((data?.aggregates.by_status[status] ?? 0) / Math.max(data?.total ?? 1, 1)) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[24px] border border-[#e4e8e2] bg-[#fbfcfa] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Tempo medio completamento</p>
          <p className="mt-2 text-2xl font-semibold text-[#183325]">
            {data?.aggregates.avg_completion_minutes != null ? `${data.aggregates.avg_completion_minutes} min` : "—"}
          </p>
          <p className="mt-1 text-sm text-gray-500">Calcolato sulle segnalazioni completate del dataset filtrato.</p>
        </div>
      </div>
    </OperazioniCollectionPanel>
  );
}
