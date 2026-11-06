"use client";

import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";

import { formatDecimal, formatEuro } from "@/components/catasto/colture/colture-format";
import { catastoGetColtureOverview, catastoListParticelle } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatColturaBreakdownItem, CatColturaOverview, CatColturaSummary, CatParticella } from "@/types/catasto";

export function useColtureState() {
  const [overview, setOverview] = useState<CatColturaOverview | null>(null);
  const [selectedAnno, setSelectedAnno] = useState<number | null>(null);
  const [selectedColtura, setSelectedColtura] = useState<string>("");
  const [groupFilter, setGroupFilter] = useState("");
  const [qualityFilter, setQualityFilter] = useState("");
  const [search, setSearch] = useState("");
  const [particelle, setParticelle] = useState<CatParticella[]>([]);
  const [selectedParticella, setSelectedParticella] = useState<CatParticella | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingParticelle, setLoadingParticelle] = useState(true);
  const [error, setError] = useState<string | null>(null);
  return {
    overview,
    setOverview,
    selectedAnno,
    setSelectedAnno,
    selectedColtura,
    setSelectedColtura,
    groupFilter,
    setGroupFilter,
    qualityFilter,
    setQualityFilter,
    search,
    setSearch,
    particelle,
    setParticelle,
    selectedParticella,
    setSelectedParticella,
    loadingOverview,
    setLoadingOverview,
    loadingParticelle,
    setLoadingParticelle,
    error,
    setError,
  };
}

export type ColtureState = ReturnType<typeof useColtureState>;

export function useColtureOverviewLoader(state: ColtureState) {
  const {
    selectedAnno,
    setOverview,
    setSelectedAnno,
    setSelectedColtura,
    setLoadingOverview,
    setError,
  } = state;

  useEffect(() => {
    async function loadOverview(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;
      setLoadingOverview(true);
      try {
        const data = await catastoGetColtureOverview(token, selectedAnno ?? undefined);
        setOverview(data);
        setSelectedAnno(data.anno_riferimento ?? null);
        setSelectedColtura((current) => (data.items.some((item) => item.coltura === current) ? current : data.items[0]?.coltura ?? ""));
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento colture"));
      } finally {
        setLoadingOverview(false);
      }
    }
    void loadOverview();
  }, [selectedAnno, setOverview, setSelectedAnno, setSelectedColtura, setLoadingOverview, setError]);
}

export function useColtureFilteredItems(state: ColtureState) {
  const {
    overview,
    selectedColtura,
    setSelectedColtura,
    groupFilter,
    qualityFilter,
    search,
  } = state;

  const filteredItems = useMemo(() => {
    const items = overview?.items ?? [];
    return items.filter((item) => {
      if (groupFilter && item.gruppo_coltura !== groupFilter) return false;
      if (qualityFilter && item.quality_badge !== qualityFilter) return false;
      if (search) {
        const haystack = `${item.coltura} ${item.gruppo_coltura ?? ""}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
  }, [groupFilter, overview, qualityFilter, search]);

  useEffect(() => {
    if (!filteredItems.some((item) => item.coltura === selectedColtura)) {
      setSelectedColtura(filteredItems[0]?.coltura ?? "");
    }
  }, [filteredItems, selectedColtura, setSelectedColtura]);
  return {
    filteredItems,
  };
}

export function useColtureParticelleLoader(state: ColtureState) {
  const {
    selectedAnno,
    selectedColtura,
    setParticelle,
    setLoadingParticelle,
    setError,
  } = state;

  useEffect(() => {
    async function loadParticelle(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token || !selectedColtura || selectedAnno == null) return;
      setLoadingParticelle(true);
      try {
        const data = await catastoListParticelle(token, {
          coltura: selectedColtura,
          anno: selectedAnno,
          soloARuolo: true,
          limit: 200,
        });
        setParticelle(data);
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento particelle"));
      } finally {
        setLoadingParticelle(false);
      }
    }
    void loadParticelle();
  }, [selectedAnno, selectedColtura, setParticelle, setLoadingParticelle, setError]);
}

export function useColtureSelection(filteredItems: CatColturaSummary[], selectedColtura: string) {
  const selectedItem = useMemo<CatColturaSummary | null>(
    () => filteredItems.find((item) => item.coltura === selectedColtura) ?? null,
    [filteredItems, selectedColtura],
  );

  const overviewChartData = useMemo(
    () =>
      filteredItems.slice(0, 10).map((item) => ({
        coltura: item.coltura,
        importo: Number(item.importo_totale ?? 0),
        consumo: Number(item.consumo_reale_mc ?? 0),
      })),
    [filteredItems],
  );

  const yearSeriesData = useMemo(
    () =>
      (selectedItem?.years ?? [])
        .slice()
        .reverse()
        .map((item) => ({
          anno: String(item.anno),
          importo: Number(item.importo_totale ?? 0),
          consumo: Number(item.consumo_reale_mc ?? 0),
        })),
    [selectedItem],
  );
  return {
    selectedItem,
    overviewChartData,
    yearSeriesData,
  };
}

export function useColtureColumns() {
  const breakdownColumns = useMemo<ColumnDef<CatColturaBreakdownItem>[]>(
    () => [
      { header: "Voce", accessorKey: "label" },
      { header: "Particelle ruolo", accessorKey: "role_particelle_count" },
      { header: "Letture", accessorKey: "meter_readings_count" },
      { header: "Sup. irrigata", id: "sup", cell: ({ row }) => `${formatDecimal(row.original.superficie_irrigata_ha)} ha` },
      { header: "Importo", id: "imp", cell: ({ row }) => formatEuro(row.original.importo_totale) },
      { header: "Consumo", id: "cons", cell: ({ row }) => `${formatDecimal(row.original.consumo_reale_mc)} mc` },
      { header: "€/mc", id: "ratio", cell: ({ row }) => (row.original.euro_per_mc ? formatEuro(row.original.euro_per_mc) : "—") },
    ],
    [],
  );

  const particelleColumns = useMemo<ColumnDef<CatParticella>[]>(
    () => [
      {
        header: "Comune",
        accessorKey: "nome_comune",
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-medium text-slate-900">{row.original.nome_comune ?? row.original.cod_comune_capacitas}</p>
            <p className="text-xs text-slate-500">
              Distretto {row.original.num_distretto ?? "—"} · {row.original.indice_label ?? "—"}
            </p>
          </div>
        ),
      },
      {
        header: "Riferimento",
        id: "rif",
        cell: ({ row }) => (
          <span className="text-sm text-slate-700">
            Fg.{row.original.foglio} Part.{row.original.particella}
            {row.original.subalterno ? ` Sub.${row.original.subalterno}` : ""}
          </span>
        ),
      },
      {
        header: "Coltura ruolo",
        id: "coltura",
        cell: ({ row }) => (
          <div>
            <p className="text-sm text-slate-800">{row.original.indice_irriguo_coltura ?? "—"}</p>
            <p className="text-xs text-slate-500">{row.original.indice_irriguo_gruppo_coltura ?? "Gruppo non dedotto"}</p>
          </div>
        ),
      },
      { header: "CF / P.IVA", id: "cf", cell: ({ row }) => <span className="text-sm text-slate-700">{row.original.utenza_cf ?? "—"}</span> },
      { header: "Denominazione", id: "den", cell: ({ row }) => <span className="text-sm text-slate-700">{row.original.utenza_denominazione ?? "—"}</span> },
    ],
    [],
  );
  return {
    breakdownColumns,
    particelleColumns,
  };
}
