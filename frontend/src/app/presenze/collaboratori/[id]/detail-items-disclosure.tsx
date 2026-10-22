import type { ReactNode } from "react";

import { sectionSummaryLabel } from "@/lib/presenze-collaboratore-detail-helpers";

type DetailItemsDisclosureProps = {
  title: string;
  items: Array<Record<string, string>>;
  preview: string | null;
  status?: string | null;
  open?: boolean;
  itemKeyPrefix: string;
  emptyContent: ReactNode;
};

/**
 * Disclosure read-only con l'elenco delle voci etichetta/valore di una lista
 * della giornaliera INAZ (richieste o anomalie) nel cartellino collaboratore.
 */
export function DetailItemsDisclosure({
  title,
  items,
  preview,
  status,
  open,
  itemKeyPrefix,
  emptyContent,
}: DetailItemsDisclosureProps) {
  return (
    <details
      className="rounded-xl border border-white bg-white px-3 py-3 text-sm text-gray-700"
      open={open}
    >
      <summary className="cursor-pointer font-medium text-gray-900">
        {sectionSummaryLabel(title, {
          count: items.length,
          preview: items.length === 1 ? preview : null,
          status,
        })}
      </summary>
      <div className="mt-2 space-y-2">
        {items.length > 0
          ? items.map((item, index) => (
              <div key={`${itemKeyPrefix}-${index}`}>
                {Object.entries(item).map(([label, value]) => (
                  <p key={label}>
                    <span className="font-medium text-gray-900">
                      {label}:
                    </span>{" "}
                    {value}
                  </p>
                ))}
              </div>
            ))
          : emptyContent}
      </div>
    </details>
  );
}
