"use client";

import type { GisSelectResult } from "@/types/gis";

import { DistrettoBreakdownSection, FoglioBreakdownSection, formatNumber } from "./AnalysisBreakdownSections";

type ExportFormat = "geojson" | "csv" | "xlsx";

interface AnalysisPanelProps {
  result: GisSelectResult | null;
  isLoading: boolean;
  onExport: (format: ExportFormat) => void;
}

const EXPORT_OPTIONS: { format: ExportFormat; label: string }[] = [
  { format: "csv", label: "CSV" },
  { format: "xlsx", label: "Excel" },
  { format: "geojson", label: "GeoJSON" },
];

export default function AnalysisPanel({ result, isLoading, onExport }: AnalysisPanelProps) {
  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        <div className="h-4 w-3/4 animate-pulse rounded bg-gray-200" />
        <div className="grid grid-cols-2 gap-2">
          <div className="h-20 animate-pulse rounded-lg bg-gray-100" />
          <div className="h-20 animate-pulse rounded-lg bg-gray-100" />
        </div>
        <div className="h-28 animate-pulse rounded-lg bg-gray-100" />
      </div>
    );
  }

  if (!result) {
    return (
      <div className="p-6 text-center text-sm text-gray-400">
        Disegna un&apos;area nel GIS per avviare l&apos;analisi spaziale.
      </div>
    );
  }

  return (
    <div className="space-y-4 overflow-y-auto p-4">
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Selezione attiva</h3>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-indigo-50 p-3">
            <div className="text-xl font-semibold text-indigo-700">{result.n_particelle.toLocaleString("it-IT")}</div>
            <div className="text-xs text-indigo-500">Particelle</div>
          </div>
          <div className="rounded-lg bg-emerald-50 p-3">
            <div className="text-xl font-semibold text-emerald-700">{formatNumber(result.superficie_ha)}</div>
            <div className="text-xs text-emerald-500">Ettari totali</div>
          </div>
        </div>
        {result.truncated ? (
          <div className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-700">
            Preview limitata a 200 particelle. I totali includono tutta l&apos;area.
          </div>
        ) : null}
      </section>

      {result.per_foglio.length > 0 ? <FoglioBreakdownSection items={result.per_foglio} /> : null}

      {result.per_distretto.length > 0 ? <DistrettoBreakdownSection items={result.per_distretto} /> : null}

      <section className="border-t border-gray-100 pt-3">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Esporta selezione</h3>
        <div className="flex gap-2">
          {EXPORT_OPTIONS.map(({ format, label }) => (
            <button
              key={format}
              type="button"
              onClick={() => onExport(format)}
              className="flex-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] leading-5 text-gray-500">
          `CSV` e `Excel` includono i campi utili al reimport GIS. `GeoJSON` e pensato per uso cartografico diretto.
        </p>
      </section>
    </div>
  );
}
