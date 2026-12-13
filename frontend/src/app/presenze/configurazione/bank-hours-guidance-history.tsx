import type { PresenzeBankHoursGuidanceConfig, PresenzeBankHoursGuidanceConfigRevision } from "@/types/api";

type BankHoursGuidanceHistoryProps = {
  bankHoursGuidanceConfig: PresenzeBankHoursGuidanceConfig;
  bankHoursGuidanceHistory: PresenzeBankHoursGuidanceConfigRevision[];
};

export function BankHoursGuidanceHistory({ bankHoursGuidanceConfig, bankHoursGuidanceHistory }: BankHoursGuidanceHistoryProps) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">Storico modifiche</p>
          <p className="mt-1 text-xs text-gray-500">Audit minimale della policy usata dalla liquidazione guidata.</p>
        </div>
        <div className="text-right text-xs text-gray-500">
          <p>Ultimo aggiornamento</p>
          <p className="mt-1 font-medium text-gray-700">
            {bankHoursGuidanceConfig.updated_at
              ? `${new Date(bankHoursGuidanceConfig.updated_at).toLocaleString("it-IT")} · ${bankHoursGuidanceConfig.updated_by_label ?? "Utente sconosciuto"}`
              : "Nessuna modifica registrata"}
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {bankHoursGuidanceHistory.length ? (
          bankHoursGuidanceHistory.map((revision) => (
            <article key={revision.id} className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {revision.changed_by_label ?? "Utente sconosciuto"} · {new Date(revision.changed_at).toLocaleString("it-IT")}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    Profilo derivato {revision.allow_derived_profile ? "abilitato" : "disabilitato"} · soglia {revision.min_suggested_minutes} min
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-gray-600">
                  <span className={revision.include_overtime_day ? "rounded-full bg-emerald-100 px-2 py-1 text-emerald-800" : "rounded-full bg-gray-200 px-2 py-1"}>Diurno</span>
                  <span className={revision.include_overtime_night ? "rounded-full bg-emerald-100 px-2 py-1 text-emerald-800" : "rounded-full bg-gray-200 px-2 py-1"}>Notturno</span>
                  <span className={revision.include_overtime_festive ? "rounded-full bg-emerald-100 px-2 py-1 text-emerald-800" : "rounded-full bg-gray-200 px-2 py-1"}>Festivo</span>
                  <span className={revision.include_overtime_festive_night ? "rounded-full bg-emerald-100 px-2 py-1 text-emerald-800" : "rounded-full bg-gray-200 px-2 py-1"}>Festivo notturno</span>
                </div>
              </div>
            </article>
          ))
        ) : (
          <p className="text-sm text-gray-500">Nessuna revisione storica disponibile.</p>
        )}
      </div>
    </div>
  );
}
