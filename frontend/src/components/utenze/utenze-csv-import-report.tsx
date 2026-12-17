import type { UtenzeCsvImportResult } from "@/types/api";

const COMPLETED_TONE = {
  border: "border-emerald-200",
  background: "bg-emerald-50",
  badge: "bg-emerald-100 text-emerald-800",
  title: "Import completato",
  copy: "Tutte le righe valide del file sono state elaborate correttamente.",
};

const WARNING_TONE = {
  border: "border-amber-200",
  background: "bg-amber-50",
  badge: "bg-amber-100 text-amber-800",
  title: "Import completato con warning",
  copy: "Alcune righe non sono state applicate. Controlla il dettaglio sotto per correggere i record scartati.",
};

function RejectedRows({ errors }: Pick<UtenzeCsvImportResult, "errors">) {
  if (errors.length === 0) return null;
  return (
    <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-[#FFFDF5] px-4 py-4 shadow-sm">
      <div className="mb-3">
        <p className="text-sm font-medium text-amber-900">Righe scartate</p>
        <p className="text-xs text-amber-800">
          Il file è stato importato, ma alcune righe non sono state applicate. Sono mostrati i primi {Math.min(errors.length, 20)} casi.
        </p>
      </div>
      <div className="space-y-2">
        {errors.slice(0, 20).map((item) => (
          <div key={`${item.row_number}-${item.codice_fiscale || "none"}`} className="rounded-xl border border-amber-100 bg-white px-3 py-3">
            <p className="text-sm font-medium text-gray-900">
              Riga {item.row_number}
              {item.codice_fiscale ? ` · ${item.codice_fiscale}` : ""}
            </p>
            <p className="mt-1 text-xs text-red-700">{item.message}</p>
          </div>
        ))}
      </div>
      {errors.length > 20 ? (
        <p className="mt-3 text-xs text-amber-800">
          Altre {errors.length - 20} righe scartate non mostrate in questo riepilogo.
        </p>
      ) : null}
    </div>
  );
}

/** Esito dell'ultimo import CSV: conteggi e righe scartate. */
export function UtenzeCsvImportReport({ result }: { result: UtenzeCsvImportResult }) {
  const tone = result.skipped_rows > 0 ? WARNING_TONE : COMPLETED_TONE;
  return (
    <div className="mt-4 space-y-4">
      <div className={`rounded-2xl border px-4 py-4 shadow-sm ${tone.border} ${tone.background}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-gray-900">{tone.title}</p>
            <p className="mt-1 text-sm text-gray-600">{tone.copy}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] ${tone.badge}`}>
            {result.skipped_rows > 0 ? "Warning" : "Successo"}
          </span>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Righe lette</p>
          <p className="mt-2 text-2xl font-semibold text-gray-900">{result.total_rows}</p>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Creati</p>
          <p className="mt-2 text-2xl font-semibold text-emerald-900">{result.created_subjects}</p>
        </div>
        <div className="rounded-2xl border border-sky-100 bg-sky-50 p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">Aggiornati</p>
          <p className="mt-2 text-2xl font-semibold text-sky-900">{result.updated_subjects}</p>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">Scartati</p>
          <p className="mt-2 text-2xl font-semibold text-amber-900">{result.skipped_rows}</p>
        </div>
      </div>

      <RejectedRows errors={result.errors} />
    </div>
  );
}
