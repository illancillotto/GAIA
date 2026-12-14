"use client";

import { SearchIcon } from "@/components/ui/icons";
import type { ListTributiRegisteredMailsParams } from "@/lib/ruolo-api";
import type { RegisteredMailOrigin } from "@/types/registered-mail-atti";
import type { RegisteredMailCategoryFilter } from "@/types/registered-mail-category";

export type RegisteredMailFilterState = {
  query: string;
  matchStatus: string;
  recoveryStatus: string;
  category: RegisteredMailCategoryFilter;
  anomaliesOnly: boolean;
  origin: RegisteredMailOrigin;
};

export const INITIAL_REGISTERED_MAIL_FILTERS: RegisteredMailFilterState = {
  query: "",
  matchStatus: "",
  recoveryStatus: "",
  category: "",
  anomaliesOnly: true,
  origin: "",
};

const SELECT_CLASS = "rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm shadow-sm outline-none";

/** The search box only filters from the third character on. */
export function registeredMailListParams(
  filters: RegisteredMailFilterState,
  page: number,
  pageSize: number,
): ListTributiRegisteredMailsParams {
  const query = filters.query.trim();
  return {
    q: query.length >= 3 ? query : undefined,
    match_status: filters.matchStatus || undefined,
    recovery_status: filters.recoveryStatus || undefined,
    category: filters.category || undefined,
    anomalies_only: filters.anomaliesOnly,
    page,
    page_size: pageSize,
  };
}

type SelectKey = "matchStatus" | "recoveryStatus" | "category" | "origin";

const SELECTS: { key: SelectKey; label?: string; options: [string, string][] }[] = [
  { key: "matchStatus", options: [["", "Tutti i match"], ["matched", "Associati"], ["unmatched", "Non associati"], ["ambiguous", "Ambigui"]] },
  { key: "recoveryStatus", options: [["", "Tutti recuperi"], ["pending", "Da recuperare"], ["recovered", "Recuperati"], ["not_applicable", "Non applicabili"]] },
  { key: "category", label: "Categoria", options: [["", "Tutte le categorie"], ["tributi", "Tributi"], ["riordino_fondiario", "Riordino fondiario"]] },
  { key: "origin", label: "Origine", options: [["", "Tutte le origini"], ["posta_online", "Posta Online"], ["atti_2023", "Atti 2023"]] },
];

type Props = {
  filters: RegisteredMailFilterState;
  onChange: (changes: Partial<RegisteredMailFilterState>) => void;
};

export function RegisteredMailFilters({ filters, onChange }: Props) {
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.3fr),180px,180px,180px,180px,auto]">
      <label className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <SearchIcon className="h-5 w-5 text-gray-400" />
        <input
          className="w-full border-0 bg-transparent text-sm outline-none"
          onChange={(event) => onChange({ query: event.target.value })}
          placeholder="Destinatario, tracking, indirizzo, shipment id..."
          type="search"
          value={filters.query}
        />
      </label>
      {SELECTS.map(({ key, label, options }) => (
        <select
          aria-label={label}
          className={SELECT_CLASS}
          key={key}
          onChange={(event) => onChange({ [key]: event.target.value } as Partial<RegisteredMailFilterState>)}
          value={filters[key]}
        >
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      ))}
      <label className="flex items-center gap-2 rounded-xl border border-[#e3e9e0] bg-[#fbfcfb] px-4 py-3 text-sm text-gray-700">
        <input checked={filters.anomaliesOnly} onChange={(event) => onChange({ anomaliesOnly: event.target.checked })} type="checkbox" />
        Solo anomalie Posta Online
      </label>
    </div>
  );
}
