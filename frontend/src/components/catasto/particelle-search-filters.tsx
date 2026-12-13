import type { Dispatch, SetStateAction } from "react";

import { TableFilters } from "@/components/table/table-filters";

export type SearchFilters = {
  comune: string;
  foglio: string;
  particella: string;
  distretto: string;
  cfIntestario: string;
  soloConAnagrafica: boolean;
  soloARuolo: boolean;
};

export type ToggleFilterKey = "soloConAnagrafica" | "soloARuolo";

type TextFilterKey = Exclude<keyof SearchFilters, ToggleFilterKey>;

type TextFilterField = { key: TextFilterKey; label: string; placeholder: string };

const TEXT_FILTER_FIELDS: TextFilterField[] = [
  { key: "comune", label: "Comune", placeholder: "Nome (es. Palmas Arborea), cod. Capacitas (es. 165) o Belfiore (es. G286)" },
  { key: "foglio", label: "Foglio", placeholder: "Es. 5" },
  { key: "particella", label: "Particella", placeholder: "Es. 120" },
  { key: "distretto", label: "Distretto", placeholder: "Es. 10" },
  { key: "cfIntestario", label: "Codice fiscale / Intestatario", placeholder: "CF/P.IVA (es. RSSMRA80A01H501T o 00588230953) o nome (es. Rossi)" },
];

type FilterToggleProps = {
  filterKey: ToggleFilterKey;
  checked: boolean;
  title: string;
  description: string;
  ariaLabel: string;
  onToggle: (key: ToggleFilterKey, checked: boolean) => void;
};

function FilterToggle({ filterKey, checked, title, description, ariaLabel, onToggle }: FilterToggleProps) {
  return (
    <label className="group flex items-center justify-between gap-4 rounded-[22px] border border-[#d7e4da] bg-[radial-gradient(circle_at_top_left,_rgba(29,78,53,0.08),_transparent_46%),linear-gradient(135deg,#f7fbf8,#ffffff)] px-4 py-3 text-sm text-gray-700 shadow-sm transition hover:border-[#b7cbbd] hover:shadow">
      <div>
        <div className="flex items-center gap-2">
          <p className="font-medium text-gray-900">{title}</p>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${checked ? "bg-[#1D4E35] text-white" : "bg-white text-gray-500 ring-1 ring-gray-200"}`}>
            {checked ? "Attivo" : "Off"}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-gray-500">{description}</p>
      </div>
      <input
        aria-label={ariaLabel}
        checked={checked}
        className="peer sr-only"
        type="checkbox"
        onChange={(e) => onToggle(filterKey, e.target.checked)}
      />
      <span className="relative inline-flex h-8 w-14 shrink-0 items-center rounded-full bg-gray-300 transition peer-checked:bg-[#1D4E35] peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#1D4E35]/25 group-hover:bg-gray-400/80 peer-checked:group-hover:bg-[#255c41]">
        <span
          className={`absolute left-1 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-6" : "translate-x-0"
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${checked ? "bg-[#1D4E35]" : "bg-gray-300"}`} />
        </span>
      </span>
    </label>
  );
}

type FilterTextFieldProps = {
  field: TextFilterField;
  filters: SearchFilters;
  setFilters: Dispatch<SetStateAction<SearchFilters>>;
};

function FilterTextField({ field, filters, setFilters }: FilterTextFieldProps) {
  return (
    <label className="rounded-[22px] border border-[#d7e4da] bg-[radial-gradient(circle_at_top_left,_rgba(29,78,53,0.06),_transparent_40%),linear-gradient(135deg,#f8fbf9,#ffffff)] px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition hover:border-[#b7cbbd] hover:shadow">
      <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52715d]">{field.label}</span>
      <input
        className="form-control mt-2 border-white/0 bg-white/80"
        placeholder={field.placeholder}
        value={filters[field.key]}
        onChange={(e) => setFilters((c) => ({ ...c, [field.key]: e.target.value }))}
      />
    </label>
  );
}

type ParticelleFiltersPanelProps = {
  isRuoloOnly: boolean;
  initialFilters: SearchFilters;
  filters: SearchFilters;
  setFilters: Dispatch<SetStateAction<SearchFilters>>;
  busy: boolean;
  submitLabel: string;
  statusLabel: string;
  applyFilters: (nextFilters?: SearchFilters) => Promise<void>;
  toggleFilter: (key: ToggleFilterKey, checked: boolean) => void;
};

export function ParticelleFiltersPanel({
  isRuoloOnly,
  initialFilters,
  filters,
  setFilters,
  busy,
  submitLabel,
  statusLabel,
  applyFilters,
  toggleFilter,
}: ParticelleFiltersPanelProps) {
  return (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-gray-900">Filtri</p>
          <p className="mt-1 text-sm text-gray-500">
            {isRuoloOnly
              ? "La ricerca e limitata alle particelle correnti collegate al ruolo consortile (`is_current=true`, `solo_a_ruolo=true`)."
              : "I filtri attuali sono applicati su particelle correnti (`is_current=true`)."}
          </p>
        </div>
      </div>

      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void applyFilters();
        }}
      >
        <TableFilters>
          {TEXT_FILTER_FIELDS.map((field) => (
            <FilterTextField key={field.key} field={field} filters={filters} setFilters={setFilters} />
          ))}
          <FilterToggle
            filterKey="soloConAnagrafica"
            checked={filters.soloConAnagrafica}
            title="Solo particelle con anagrafica"
            description="All'apertura mostra solo le particelle che hanno anagrafica. Se cerchi una particella specifica, la vedi comunque anche se manca l'anagrafica."
            ariaLabel="Visualizza solo particelle con anagrafica"
            onToggle={toggleFilter}
          />
          {!isRuoloOnly ? (
            <FilterToggle
              filterKey="soloARuolo"
              checked={filters.soloARuolo}
              title="Solo particelle a ruolo"
              description="Mostra solo le particelle collegate al ruolo consortile. Se per i filtri attivi non esistono righe nell'anno piu recente, usa automaticamente l'anno precedente."
              ariaLabel="Visualizza solo particelle a ruolo"
              onToggle={toggleFilter}
            />
          ) : null}
        </TableFilters>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn-primary" type="submit" disabled={busy}>
            {submitLabel}
          </button>
          <button
            className="btn-secondary"
            type="button"
            disabled={busy}
            onClick={() => {
              setFilters(initialFilters);
              void applyFilters(initialFilters);
            }}
          >
            Reset
          </button>
          <p className="text-sm text-gray-500">{statusLabel}</p>
        </div>
      </form>
    </article>
  );
}
