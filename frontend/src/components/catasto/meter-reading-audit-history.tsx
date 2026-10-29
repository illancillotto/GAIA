import type { CatMeterReading, CatMeterReadingManualAudit } from "@/types/catasto";

function formatFieldLabel(field: string): string {
  const labels: Record<string, string> = {
    punto_consegna: "Punto consegna",
    matricola: "Matricola",
    record_type: "Tipo record",
    tipologia_idrante: "Tipologia apparato",
    codice_fiscale: "Codice fiscale",
    intervento_da_eseguire: "Intervento da eseguire",
    note: "Note",
  };
  return labels[field] ?? field.replaceAll("_", " ");
}

function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map((item) => formatAuditValue(item)).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function getChangedFieldNames(reading: CatMeterReading): string[] {
  return Object.keys(reading.manual_corrections ?? {});
}

function auditValuesRecord(values: CatMeterReadingManualAudit["previous_values"]): Record<string, unknown> {
  return values && !Array.isArray(values) ? values : {};
}

function MeterReadingAuditEntry({ audit }: { audit: CatMeterReadingManualAudit }) {
  const previousValues = auditValuesRecord(audit.previous_values);
  const newValues = auditValuesRecord(audit.new_values);
  const changedFields = Object.keys(newValues).filter((field) => previousValues[field] !== newValues[field]);
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">{audit.changed_by_display_name ?? "Operatore non identificato"}</p>
          <p className="mt-1 text-xs text-slate-500">{new Date(audit.changed_at).toLocaleString("it-IT")}</p>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700">
          {changedFields.length} campi
        </span>
      </div>
      {audit.change_note ? <p className="mt-3 rounded-xl bg-white px-3 py-2 text-sm text-slate-700">{audit.change_note}</p> : null}
      <div className="mt-3 space-y-2">
        {changedFields.map((field) => (
          <div key={field} className="rounded-xl bg-white px-3 py-3">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{formatFieldLabel(field)}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Prima</p>
                <p className="mt-1 text-sm text-slate-700">{formatAuditValue(previousValues[field])}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Dopo</p>
                <p className="mt-1 text-sm font-medium text-slate-900">{formatAuditValue(newValues[field])}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MeterReadingAuditHistory({ reading }: { reading: CatMeterReading }) {
  if (reading.manual_audits.length === 0) return null;
  const changedFieldNames = getChangedFieldNames(reading);
  return (
    <div className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <p className="section-title">Storico correzioni</p>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
          {reading.manual_audits.length} eventi
        </span>
      </div>
      {changedFieldNames.length > 0 ? (
        <p className="mt-2 text-xs text-slate-500">
          Override attivi: {changedFieldNames.map((field) => formatFieldLabel(field)).join(", ")}
        </p>
      ) : null}
      <div className="mt-3 space-y-3">
        {reading.manual_audits.map((audit) => (
          <MeterReadingAuditEntry key={audit.id} audit={audit} />
        ))}
      </div>
    </div>
  );
}
