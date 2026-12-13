import type { CatMeterReadingImportPreviewItem } from "@/types/catasto";

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function ValidationStatusBadge({ status }: { status: string }) {
  const tone =
    status === "error"
      ? "bg-rose-100 text-rose-800"
      : status === "warning"
        ? "bg-amber-100 text-amber-800"
        : "bg-emerald-100 text-emerald-800";
  const label = status === "error" ? "Errore" : status === "warning" ? "Warning" : "Valida";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{label}</span>;
}

export function MeterReadingImportIssueRow({ row }: { row: CatMeterReadingImportPreviewItem }) {
  const sharedSubjects = readStringArray(row.data?.shared_meter_subject_labels);
  const taxCodes = readStringArray(row.data?.tax_code_candidates);

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            Riga {row.row_number}
            {row.punto_consegna ? ` · ${row.punto_consegna}` : ""}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {row.subject_display_name ?? row.codice_fiscale_normalizzato ?? row.codice_fiscale ?? "Soggetto non risolto"}
          </p>
        </div>
        <ValidationStatusBadge status={row.validation_status} />
      </div>
      {sharedSubjects.length > 0 ? (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-900">
          <p className="font-semibold">Soggetti candidati</p>
          <p className="mt-1">{sharedSubjects.join(", ")}</p>
          {taxCodes.length > 0 ? <p className="mt-1 text-xs text-emerald-800">CF/P.IVA rilevati: {taxCodes.join(" · ")}</p> : null}
        </div>
      ) : null}
      <div className="mt-3 space-y-2">
        {row.validation_messages.map((message, index) => (
          <div
            key={`${row.row_number}-${message.code}-${index}`}
            className={`rounded-xl px-3 py-2 text-sm ${
              message.level === "error"
                ? "bg-rose-100 text-rose-900"
                : message.level === "warning"
                  ? "bg-amber-100 text-amber-900"
                  : "bg-slate-100 text-slate-800"
            }`}
          >
            <span className="font-semibold">{message.code}</span>
            {message.field ? ` · ${message.field}` : ""}
            {`: ${message.message}`}
          </div>
        ))}
      </div>
    </div>
  );
}
