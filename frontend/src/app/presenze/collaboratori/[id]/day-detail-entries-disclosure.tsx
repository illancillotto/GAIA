import {
  formatDetailEntries,
  sectionSummaryLabel,
} from "@/lib/presenze-collaboratore-detail-helpers";
import type { PresenzeDailyRecord } from "@/types/api";

type DayDetailEntriesDisclosureProps = {
  title: string;
  entries: Array<[string, string]>;
  emptyLabel: string;
};

/**
 * Disclosure read-only con le coppie etichetta/valore di una sezione della
 * giornaliera INAZ (riepilogo o totali giornata) nel cartellino collaboratore.
 */
export function DayDetailEntriesDisclosure({
  title,
  entries,
  emptyLabel,
}: DayDetailEntriesDisclosureProps) {
  return (
    <details className="rounded-xl border border-white bg-white px-3 py-3 text-sm text-gray-700">
      <summary className="cursor-pointer font-medium text-gray-900">
        {sectionSummaryLabel(title, {
          count: entries.length,
        })}
      </summary>
      <div className="mt-2 space-y-1">
        {entries.length > 0 ? (
          entries.map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-3"
            >
              <span>{label}</span>
              <span className="font-medium text-gray-900">{value}</span>
            </div>
          ))
        ) : (
          <p className="text-gray-500">{emptyLabel}</p>
        )}
      </div>
    </details>
  );
}

/**
 * Riepilogo e totali della giornata, mostrati solo se almeno una delle due
 * sezioni ha delle voci.
 */
export function DailyRecordDayDetails({
  record,
}: {
  record: PresenzeDailyRecord;
}) {
  const daySummaryEntries = formatDetailEntries(record.detail_day_summary);
  const dayTotalEntries = formatDetailEntries(record.detail_day_totals);

  return daySummaryEntries.length > 0 || dayTotalEntries.length > 0 ? (
    <div className="mt-3 grid gap-3 xl:grid-cols-2">
      <DayDetailEntriesDisclosure
        title="Riepilogo giornata"
        entries={daySummaryEntries}
        emptyLabel="Nessun riepilogo disponibile."
      />
      <DayDetailEntriesDisclosure
        title="Totali giornata"
        entries={dayTotalEntries}
        emptyLabel="Nessun totale disponibile."
      />
    </div>
  ) : null;
}
