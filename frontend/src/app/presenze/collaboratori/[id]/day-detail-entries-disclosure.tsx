import { sectionSummaryLabel } from "@/lib/presenze-collaboratore-detail-helpers";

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
