"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import { ParticellaDetailDialog } from "@/components/catasto/anagrafica/ParticellaDetailDialog";
import {
  buildParticelleColumns,
  emptyResultsDescription,
  particellaReferenceText,
  ParticelleSearchResults,
} from "@/components/catasto/particelle-search-results";
import { TableFilters } from "@/components/table/table-filters";
import { AlertBanner } from "@/components/ui/alert-banner";
import { catastoListParticelle } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatAnagraficaMatch, CatParticella } from "@/types/catasto";

function particellaToMatch(p: CatParticella): CatAnagraficaMatch {
  return {
    particella_id: p.id,
    unit_id: null,
    comune_id: p.comune_id,
    comune: p.nome_comune,
    cod_comune_capacitas: p.cod_comune_capacitas,
    codice_catastale: p.codice_catastale,
    foglio: p.foglio,
    particella: p.particella,
    subalterno: p.subalterno,
    num_distretto: p.num_distretto,
    nome_distretto: p.nome_distretto,
    superficie_mq: p.superficie_mq,
    superficie_grafica_mq: p.superficie_grafica_mq,
    presente_in_catasto_consorzio: false,
    utenza_latest: null,
    cert_com: null,
    cert_pvc: null,
    cert_fra: null,
    cert_ccs: null,
    stato_ruolo: null,
    stato_cnc: null,
    intestatari: [],
    anomalie_count: 0,
    anomalie_top: [],
    note: null,
  };
}

function textOrUndefined(value: string): string | undefined {
  return value || undefined;
}

function parseComuneFilter(value: string): { comune?: number; codiceCatastale?: string; nomeComune?: string } {
  const trimmed = value.trim();
  if (!trimmed) return {};
  if (/^\d+$/.test(trimmed)) return { comune: Number(trimmed) };
  if (/^[A-Za-z]\d{3}$/.test(trimmed)) return { codiceCatastale: trimmed.toUpperCase() };
  return { nomeComune: trimmed };
}

function parseCfIntestatarioFilter(value: string): { cf?: string; search?: string } {
  const trimmed = value.trim();
  if (!trimmed) return {};
  if (/^[A-Z0-9]{16}$/i.test(trimmed)) return { cf: trimmed.toUpperCase() };
  if (/^\d{11}$/.test(trimmed)) return { cf: trimmed };
  return { search: trimmed };
}

type ParticelleSearchWorkspaceProps = {
  mode?: "all" | "ruolo-only";
};

type SearchFilters = {
  comune: string;
  foglio: string;
  particella: string;
  distretto: string;
  cfIntestario: string;
  soloConAnagrafica: boolean;
  soloARuolo: boolean;
};

const DEFAULT_FILTERS: SearchFilters = {
  comune: "",
  foglio: "",
  particella: "",
  distretto: "",
  cfIntestario: "",
  soloConAnagrafica: true,
  soloARuolo: false,
};

const RUOLO_ONLY_FILTERS: SearchFilters = {
  ...DEFAULT_FILTERS,
  soloConAnagrafica: false,
  soloARuolo: true,
};

type ToggleFilterKey = "soloConAnagrafica" | "soloARuolo";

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

export function ParticelleSearchWorkspace({ mode = "all" }: ParticelleSearchWorkspaceProps) {
  const isRuoloOnly = mode === "ruolo-only";
  const initialFilters = isRuoloOnly ? RUOLO_ONLY_FILTERS : DEFAULT_FILTERS;
  const [selectedParticella, setSelectedParticella] = useState<CatParticella | null>(null);
  const [filters, setFilters] = useState<SearchFilters>(initialFilters);
  const [items, setItems] = useState<CatParticella[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedParticellaId, setCopiedParticellaId] = useState<string | null>(null);

  useEffect(() => {
    void applyFilters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function applyFilters(nextFilters = filters): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    const { comune, codiceCatastale, nomeComune } = parseComuneFilter(nextFilters.comune);
    const { cf, search } = parseCfIntestatarioFilter(nextFilters.cfIntestario);
    setBusy(true);
    try {
      const data = await catastoListParticelle(token, {
        comune,
        codiceCatastale,
        nomeComune,
        foglio: textOrUndefined(nextFilters.foglio),
        particella: textOrUndefined(nextFilters.particella),
        distretto: textOrUndefined(nextFilters.distretto),
        cf,
        search,
        soloConAnagrafica: nextFilters.soloConAnagrafica,
        soloARuolo: nextFilters.soloARuolo,
        limit: 200,
      });
      setItems(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore caricamento particelle");
    } finally {
      setBusy(false);
    }
  }

  function toggleFilter(key: ToggleFilterKey, checked: boolean): void {
    const nextFilters = { ...filters, [key]: checked };
    setFilters(nextFilters);
    void applyFilters(nextFilters);
  }

  const copyParticellaReference = useCallback(async (particella: CatParticella): Promise<void> => {
    const text = particellaReferenceText(particella);

    try {
      await navigator.clipboard.writeText(text);
      setCopiedParticellaId(particella.id);
      window.setTimeout(() => {
        setCopiedParticellaId((current) => (current === particella.id ? null : current));
      }, 2000);
    } catch {
      setError("Copia negli appunti non riuscita.");
    }
  }, []);

  const columns = useMemo<ColumnDef<CatParticella>[]>(
    () => buildParticelleColumns(copiedParticellaId, copyParticellaReference),
    [copiedParticellaId, copyParticellaReference],
  );

  const emptyDescription = emptyResultsDescription(isRuoloOnly, filters);
  const [submitLabel, statusLabel] = busy
    ? ["Ricerca…", "Caricamento…"]
    : ["Applica filtri", `${items.length} righe (max 200)`];

  return (
    <>
      <div className="page-stack">
        {error ? (
          <AlertBanner variant="danger" title="Errore caricamento">
            {error}
          </AlertBanner>
        ) : null}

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
              <label className="rounded-[22px] border border-[#d7e4da] bg-[radial-gradient(circle_at_top_left,_rgba(29,78,53,0.06),_transparent_40%),linear-gradient(135deg,#f8fbf9,#ffffff)] px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition hover:border-[#b7cbbd] hover:shadow">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52715d]">Comune</span>
                <input
                  className="form-control mt-2 border-white/0 bg-white/80"
                  placeholder="Nome (es. Palmas Arborea), cod. Capacitas (es. 165) o Belfiore (es. G286)"
                  value={filters.comune}
                  onChange={(e) => setFilters((c) => ({ ...c, comune: e.target.value }))}
                />
              </label>
              <label className="rounded-[22px] border border-[#d7e4da] bg-[radial-gradient(circle_at_top_left,_rgba(29,78,53,0.06),_transparent_40%),linear-gradient(135deg,#f8fbf9,#ffffff)] px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition hover:border-[#b7cbbd] hover:shadow">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52715d]">Foglio</span>
                <input
                  className="form-control mt-2 border-white/0 bg-white/80"
                  placeholder="Es. 5"
                  value={filters.foglio}
                  onChange={(e) => setFilters((c) => ({ ...c, foglio: e.target.value }))}
                />
              </label>
              <label className="rounded-[22px] border border-[#d7e4da] bg-[radial-gradient(circle_at_top_left,_rgba(29,78,53,0.06),_transparent_40%),linear-gradient(135deg,#f8fbf9,#ffffff)] px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition hover:border-[#b7cbbd] hover:shadow">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52715d]">Particella</span>
                <input
                  className="form-control mt-2 border-white/0 bg-white/80"
                  placeholder="Es. 120"
                  value={filters.particella}
                  onChange={(e) => setFilters((c) => ({ ...c, particella: e.target.value }))}
                />
              </label>
              <label className="rounded-[22px] border border-[#d7e4da] bg-[radial-gradient(circle_at_top_left,_rgba(29,78,53,0.06),_transparent_40%),linear-gradient(135deg,#f8fbf9,#ffffff)] px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition hover:border-[#b7cbbd] hover:shadow">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52715d]">Distretto</span>
                <input
                  className="form-control mt-2 border-white/0 bg-white/80"
                  placeholder="Es. 10"
                  value={filters.distretto}
                  onChange={(e) => setFilters((c) => ({ ...c, distretto: e.target.value }))}
                />
              </label>
              <label className="rounded-[22px] border border-[#d7e4da] bg-[radial-gradient(circle_at_top_left,_rgba(29,78,53,0.06),_transparent_40%),linear-gradient(135deg,#f8fbf9,#ffffff)] px-4 py-3 text-sm font-medium text-gray-700 shadow-sm transition hover:border-[#b7cbbd] hover:shadow">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#52715d]">Codice fiscale / Intestatario</span>
                <input
                  className="form-control mt-2 border-white/0 bg-white/80"
                  placeholder="CF/P.IVA (es. RSSMRA80A01H501T o 00588230953) o nome (es. Rossi)"
                  value={filters.cfIntestario}
                  onChange={(e) => setFilters((c) => ({ ...c, cfIntestario: e.target.value }))}
                />
              </label>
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

        <ParticelleSearchResults
          items={items}
          busy={busy}
          columns={columns}
          emptyDescription={emptyDescription}
          onRowClick={(row) => setSelectedParticella(row)}
        />
      </div>

      <ParticellaDetailDialog
        open={selectedParticella !== null}
        match={selectedParticella ? particellaToMatch(selectedParticella) : null}
        onClose={() => setSelectedParticella(null)}
      />
    </>
  );
}
