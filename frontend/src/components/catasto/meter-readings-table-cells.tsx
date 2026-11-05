import { cn } from "@/lib/cn";
import type { CatMeterReading } from "@/types/catasto";

function formatValidationStatus(value: string): string {
  if (value === "warning") return "Warning";
  if (value === "error") return "Errore";
  return "Valida";
}

function formatOperationalState(value: string | null): string {
  if (value === "active") return "Attivo";
  if (value === "inactive") return "Inutilizzato";
  if (value === "dismissed_point") return "Dismesso";
  if (value === "activity") return "Attività";
  return "—";
}

function formatDecimal(value: string | null): string {
  if (!value) return "—";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  return new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 }).format(numeric);
}

function countWarnings(item: CatMeterReading): number {
  return item.validation_messages.filter((message) => message.level === "warning").length;
}

export function MeterReadingConsumptionCell({ item, isMeterReading }: { item: CatMeterReading; isMeterReading: boolean }) {
  return (
    <td className="px-4 py-3">
      <div className="min-w-[120px]">
        {isMeterReading ? (
          <>
            <p className="font-semibold text-slate-900">{formatDecimal(item.consumo_effettivo_mc ?? item.consumo_mc)}</p>
            <p className="mt-1 text-xs text-slate-500">
              {formatDecimal(item.lettura_iniziale)} → {formatDecimal(item.lettura_finale)}
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold text-amber-900">Non applicabile</p>
            <p className="mt-1 text-xs text-amber-700">Riga non riferita a lettura contatore</p>
          </>
        )}
      </div>
    </td>
  );
}

export function MeterReadingStatusCell({ item }: { item: CatMeterReading }) {
  const warningBadgeCount = countWarnings(item);
  return (
    <td className="px-4 py-3">
      <div className="flex min-w-[160px] flex-wrap gap-2">
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-xs font-semibold",
            item.validation_status === "warning"
              ? "bg-amber-100 text-amber-800"
              : item.validation_status === "error"
                ? "bg-rose-100 text-rose-800"
                : "bg-emerald-100 text-emerald-800",
          )}
        >
          {formatValidationStatus(item.validation_status)}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
          {formatOperationalState(item.operational_state)}
        </span>
        {warningBadgeCount > 0 ? (
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
            {warningBadgeCount} warning
          </span>
        ) : null}
      </div>
    </td>
  );
}

export function MeterReadingLastActivityCell({ item }: { item: CatMeterReading }) {
  return (
    <td className="px-4 py-3">
      <div className="min-w-[170px]">
        <p className="text-sm font-medium text-slate-900">{item.data_lettura ?? "Data non disponibile"}</p>
        <p className="mt-1 text-xs text-slate-500">{item.operatore_lettura ?? "Operatore non indicato"}</p>
        <p className="mt-1 text-xs text-slate-500">
          Origine: {item.source === "mobile" ? "GaTe Mobile" : item.source === "excel" ? "Import Excel" : item.source}
        </p>
        {item.intervento_da_eseguire ? (
          <p className="mt-2 rounded-xl bg-amber-50 px-2 py-1 text-xs text-amber-800">
            Intervento: {item.intervento_da_eseguire}
          </p>
        ) : null}
      </div>
    </td>
  );
}
