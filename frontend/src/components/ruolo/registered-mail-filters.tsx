"use client";

import { SearchIcon } from "@/components/ui/icons";
import type { ListTributiRegisteredMailsParams } from "@/lib/ruolo-api";
import type { RegisteredMailCategoryFilter } from "@/types/registered-mail-category";

export type RegisteredMailFilterState = {
  query: string;
  matchStatus: string;
  recoveryStatus: string;
  category: RegisteredMailCategoryFilter;
  anomaliesOnly: boolean;
};

export const INITIAL_REGISTERED_MAIL_FILTERS: RegisteredMailFilterState = {
  query: "",
  matchStatus: "",
  recoveryStatus: "",
  category: "",
  anomaliesOnly: false,
};

const CATEGORY_OPTIONS = [
  ["", "Tutte le categorie"],
  ["tributi", "Tributi"],
  ["riordino_fondiario", "Riordino fondiario"],
  ["atti_2023", "Atti 2023"],
  ["archivio_cartoline", "Solo cartolina (archivio)"],
] as const;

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

type Props = {
  filters: RegisteredMailFilterState;
  onChange: (changes: Partial<RegisteredMailFilterState>) => void;
};

export function RegisteredMailFilters({ filters, onChange }: Props) {
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.3fr),180px,180px,180px,auto]">
      <label className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <SearchIcon className="h-5 w-5 text-gray-400" />
        <input
          className="w-full border-0 bg-transparent text-sm outline-none"
          onChange={(event) => onChange({ query: event.target.value })}
          placeholder="Destinatario, tracking, indirizzo, atto, codice fiscale..."
          type="search"
          value={filters.query}
        />
      </label>
      <select className={SELECT_CLASS} onChange={(event) => onChange({ matchStatus: event.target.value })} value={filters.matchStatus}>
        <option value="">Tutti i match</option>
        <option value="matched">Associati</option>
        <option value="unmatched">Non associati</option>
        <option value="ambiguous">Ambigui</option>
      </select>
      <select className={SELECT_CLASS} onChange={(event) => onChange({ recoveryStatus: event.target.value })} value={filters.recoveryStatus}>
        <option value="">Tutti recuperi</option>
        <option value="pending">Da recuperare</option>
        <option value="recovered">Recuperati</option>
        <option value="not_applicable">Non applicabili</option>
      </select>
      <select
        aria-label="Categoria"
        className={SELECT_CLASS}
        onChange={(event) => onChange({ category: event.target.value as RegisteredMailCategoryFilter })}
        value={filters.category}
      >
        {CATEGORY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <label className="flex items-center gap-2 rounded-xl border border-[#e3e9e0] bg-[#fbfcfb] px-4 py-3 text-sm text-gray-700">
        <input checked={filters.anomaliesOnly} onChange={(event) => onChange({ anomaliesOnly: event.target.checked })} type="checkbox" />
        Solo anomalie
      </label>
    </div>
  );
}
