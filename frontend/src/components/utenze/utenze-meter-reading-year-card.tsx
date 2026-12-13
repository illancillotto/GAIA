import { ModuleWorkspaceMiniStat } from "@/components/layout/module-workspace-hero";
import type { CatMeterReading } from "@/types/catasto";
import {
  costSourceText,
  formatConsumption,
  formatEuro,
  formatPerCubicMeter,
  isManuallyValidated,
  readingConsumption,
  warningTone,
  type YearSummary,
} from "./utenze-meter-readings-format";

function statusTone(item: CatMeterReading): string {
  if (item.validation_status === "error") return "bg-rose-50 text-rose-700";
  if (item.validation_status === "warning") return "bg-amber-50 text-amber-700";
  return "bg-emerald-50 text-emerald-700";
}

function statusLabel(item: CatMeterReading): string {
  if (item.validation_status === "error") return "Errore";
  if (item.validation_status === "warning") return "Warning";
  return "Valida";
}

function MeterReadingRow({ item }: { item: CatMeterReading }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold text-gray-900">{item.punto_consegna}</p>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusTone(item)}`}>{statusLabel(item)}</span>
            {isManuallyValidated(item) ? (
              <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700">Validata manualmente</span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Matricola {item.matricola || "-"} - {item.data_lettura || "Data non disponibile"} - {item.tariffa || "Tariffa non disponibile"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-[0.16em] text-gray-400">Consumo</p>
          <p className="mt-1 text-sm font-semibold text-gray-900">{formatConsumption(readingConsumption(item))}</p>
        </div>
      </div>
      {(item.intervento_da_eseguire || item.validation_messages.length > 0) ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {item.intervento_da_eseguire ? (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">Intervento: {item.intervento_da_eseguire}</span>
          ) : null}
          {item.validation_messages
            .filter((message) => message.level === "warning")
            .slice(0, 2)
            .map((message) => (
              <span key={`${item.id}-${message.code}`} className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">
                {message.message}
              </span>
            ))}
        </div>
      ) : null}
    </div>
  );
}

export function UtenzeMeterReadingYearCard({ summary, isLatest }: { summary: YearSummary; isLatest: boolean }) {
  return (
    <article className="rounded-[24px] border border-[#e6ebe5] bg-[linear-gradient(180deg,_#ffffff,_#fbfcfa)] px-4 py-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-lg font-semibold text-gray-900">{summary.year}</p>
            {isLatest ? (
              <span className="rounded-full bg-[#eef3ec] px-2.5 py-1 text-xs font-medium text-[#1D4E35]">Anno piu recente</span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-gray-500">
            {summary.latestDate ? `Ultima lettura ${summary.latestDate}` : "Data ultima lettura non disponibile"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-[0.16em] text-gray-400">Costo associato</p>
          <p className="mt-1 text-sm font-semibold text-gray-900">{formatEuro(summary.associatedCost)}</p>
          <p className="mt-1 text-xs text-gray-500">{costSourceText(summary).label}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <ModuleWorkspaceMiniStat compact eyebrow="Consumo" value={formatConsumption(summary.totalConsumption)} description="Totale annuo delle letture contatore." tone="success" />
        <ModuleWorkspaceMiniStat compact eyebrow="Punti/contatori" value={summary.uniquePoints} description={`${summary.items.length} letture registrate nell'anno.`} />
        <ModuleWorkspaceMiniStat compact eyebrow="Warning" value={summary.warningCount} description="Letture ancora da confermare o correggere." tone={warningTone(summary.warningCount)} />
        <ModuleWorkspaceMiniStat compact eyebrow="Validate manualmente" value={summary.validatedCount} description={`Medio ${formatPerCubicMeter(summary.associatedCost, summary.totalConsumption)}`} />
      </div>

      <div className="mt-4 space-y-3">
        {summary.items.map((item) => (
          <MeterReadingRow key={item.id} item={item} />
        ))}
      </div>
    </article>
  );
}
