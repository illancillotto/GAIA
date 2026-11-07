import { cn } from "@/lib/cn";

import { QUICK_FILTERS } from "./meter-readings-filters";
import type { MeterReadingsState } from "./use-meter-readings-state";

function MeterReadingTextFilter({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        className="form-control mt-1"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

type MeterReadingsConsoleFieldsProps = Pick<
  MeterReadingsState,
  | "anno"
  | "setAnno"
  | "isInitializing"
  | "annoOptions"
  | "distrettoId"
  | "setDistrettoId"
  | "distretti"
  | "puntoConsegna"
  | "setPuntoConsegna"
  | "matricola"
  | "setMatricola"
  | "codiceFiscale"
  | "setCodiceFiscale"
> & {
  activeQuickFilter: (typeof QUICK_FILTERS)[number] | undefined;
};

export function MeterReadingsConsoleFields({
  anno,
  setAnno,
  isInitializing,
  annoOptions,
  distrettoId,
  setDistrettoId,
  distretti,
  puntoConsegna,
  setPuntoConsegna,
  matricola,
  setMatricola,
  codiceFiscale,
  setCodiceFiscale,
  activeQuickFilter,
}: MeterReadingsConsoleFieldsProps) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50/70 p-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="block text-sm font-medium text-slate-700">
          Anno
          <select
            className="form-control mt-1"
            value={anno}
            onChange={(event) => setAnno(event.target.value)}
            disabled={isInitializing}
          >
            {annoOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium text-slate-700">
          Distretto
          <select className="form-control mt-1" value={distrettoId} onChange={(event) => setDistrettoId(event.target.value)}>
            <option value="">Tutti i distretti</option>
            {distretti.map((distretto) => (
              <option key={distretto.id} value={distretto.id}>
                {distretto.num_distretto} · {distretto.nome_distretto}
              </option>
            ))}
          </select>
        </label>

        <MeterReadingTextFilter
          label="Punto consegna"
          placeholder="Es. C_A-18_1"
          value={puntoConsegna}
          onChange={setPuntoConsegna}
        />

        <MeterReadingTextFilter
          label="Matricola"
          placeholder="Es. 570"
          value={matricola}
          onChange={setMatricola}
        />
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
        <MeterReadingTextFilter
          label="Codice fiscale / soggetto"
          placeholder="CF o frammento da cercare"
          value={codiceFiscale}
          onChange={setCodiceFiscale}
        />

        <div className="rounded-[1.25rem] border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Filtro rapido attivo</p>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {activeQuickFilter?.label}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activeQuickFilter?.description}
          </p>
        </div>
      </div>
    </div>
  );
}

type MeterReadingsConsoleProps = MeterReadingsConsoleFieldsProps &
  Pick<MeterReadingsState, "quickFilter" | "setQuickFilter"> & {
    subjectId?: string;
    hasActiveFilters: boolean;
    resetFilters: () => void;
  };

export function MeterReadingsConsole({
  subjectId,
  hasActiveFilters,
  resetFilters,
  quickFilter,
  setQuickFilter,
  ...fields
}: MeterReadingsConsoleProps) {
  return !subjectId ? (
    <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="section-title">Console operativa letture</p>
          <p className="section-copy">
            Ricerca veloce con separazione netta tra letture contatore e resto del censimento.
          </p>
        </div>
        {hasActiveFilters ? (
          <button className="btn-secondary" onClick={resetFilters} type="button">
            Pulisci filtri
          </button>
        ) : null}
      </div>

      <div className="mt-5 space-y-3">
        <MeterReadingsConsoleFields {...fields} />

        <div className="rounded-[1.5rem] border border-emerald-100 bg-[#f5faf7] p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Filtri rapidi</p>
          <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
            {QUICK_FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setQuickFilter(filter.id)}
                className={cn(
                  "rounded-2xl border px-4 py-3 text-left transition",
                  quickFilter === filter.id
                    ? "border-emerald-300 bg-white shadow-sm"
                    : "border-emerald-100 bg-transparent hover:border-emerald-200 hover:bg-white/80",
                )}
              >
                <p className="text-sm font-semibold text-slate-900">{filter.label}</p>
                <p className="mt-1 text-xs text-slate-600">{filter.description}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  ) : null;
}
