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
import {
  ParticelleFiltersPanel,
  type SearchFilters,
  type ToggleFilterKey,
} from "@/components/catasto/particelle-search-filters";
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

function useParticelleSearchData(initialFilters: SearchFilters) {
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

  return {
    filters,
    setFilters,
    items,
    busy,
    error,
    applyFilters,
    toggleFilter,
    columns,
  };
}

export function ParticelleSearchWorkspace({ mode = "all" }: ParticelleSearchWorkspaceProps) {
  const isRuoloOnly = mode === "ruolo-only";
  const initialFilters = isRuoloOnly ? RUOLO_ONLY_FILTERS : DEFAULT_FILTERS;
  const [selectedParticella, setSelectedParticella] = useState<CatParticella | null>(null);
  const search = useParticelleSearchData(initialFilters);

  const emptyDescription = emptyResultsDescription(isRuoloOnly, search.filters);
  const [submitLabel, statusLabel] = search.busy
    ? ["Ricerca…", "Caricamento…"]
    : ["Applica filtri", `${search.items.length} righe (max 200)`];

  return (
    <>
      <div className="page-stack">
        {search.error ? (
          <AlertBanner variant="danger" title="Errore caricamento">
            {search.error}
          </AlertBanner>
        ) : null}

        <ParticelleFiltersPanel
          isRuoloOnly={isRuoloOnly}
          initialFilters={initialFilters}
          filters={search.filters}
          setFilters={search.setFilters}
          busy={search.busy}
          submitLabel={submitLabel}
          statusLabel={statusLabel}
          applyFilters={search.applyFilters}
          toggleFilter={search.toggleFilter}
        />

        <ParticelleSearchResults
          items={search.items}
          busy={search.busy}
          columns={search.columns}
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
