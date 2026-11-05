import { useEffect, useMemo, useState } from "react";

import { catastoGetIndiciOverview } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type {
  CatIndiceBreakdownSummary,
  CatIndiceColturaSummary,
  CatIndiceGroupSummary,
  CatIndiceOverview,
} from "@/types/catasto";

import { formatEuro, formatHa, formatInteger, formatPercent } from "./indici-format";

function toBreakdownRankingItems(items: CatIndiceBreakdownSummary[], reliable: boolean | undefined) {
  return items.map((item) => ({
    key: item.key,
    label: item.label,
    value: reliable ? formatEuro(item.importo_ruolo) : "Dato non affidabile",
    detail: reliable
      ? `${formatInteger(item.ruolo_particelle_count)} a ruolo · ${formatHa(item.superficie_irrigata_ha)} ha`
      : `${formatInteger(item.ruolo_particelle_count)} a ruolo · superficie ruolo non affidabile`,
  }));
}

export function useIndiciOverviewData() {
  const [overview, setOverview] = useState<CatIndiceOverview | null>(null);
  const [selectedIndice, setSelectedIndice] = useState("alta_pressione");
  const [isLoadingOverview, setIsLoadingOverview] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadOverview(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;
      setIsLoadingOverview(true);
      try {
        const data = await catastoGetIndiciOverview(token);
        setOverview(data);
        setSelectedIndice((current) =>
          data.items.some((item) => item.indice_key === current) ? current : data.items[0]?.indice_key ?? "alta_pressione",
        );
        setError(null);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Errore caricamento indici");
      } finally {
        setIsLoadingOverview(false);
      }
    }
    void loadOverview();
  }, []);

  return {
    overview,
    selectedIndice,
    setSelectedIndice,
    isLoadingOverview,
    error,
  };
}

export function useIndiciSelection(overview: CatIndiceOverview | null, selectedIndice: string) {
  const selectedGroup = useMemo<CatIndiceGroupSummary | null>(
    () => overview?.items.find((item) => item.indice_key === selectedIndice) ?? null,
    [overview, selectedIndice],
  );

  const distrettiCoverage = useMemo(() => {
    const items = overview?.items ?? [];
    const classificati = items
      .filter((item) => item.indice_key !== "non_classificato")
      .reduce((sum, item) => sum + item.distretti_count, 0);
    const fuoriQuadro = items.find((item) => item.indice_key === "non_classificato")?.distretti_count ?? 0;
    return { classificati, fuoriQuadro };
  }, [overview]);

  const chartData = useMemo(
    () =>
      (overview?.items ?? []).map((item) => ({
        key: item.indice_key,
        label: item.indice_label,
        particelle: item.particelle_count,
      })),
    [overview],
  );

  const cropChartData = useMemo(
    () =>
      (selectedGroup?.colture ?? []).slice(0, 8).map((item) => ({
        coltura: item.coltura,
        particelle: item.particelle_count,
      })),
    [selectedGroup],
  );

  const selectedDerivedStats = useMemo(() => {
    if (!selectedGroup || !selectedGroup.ruolo_metrics_reliable) {
      return {
        euroPerHa: null as number | null,
        haPerParticellaRuolo: null as number | null,
        anagraficaCoverage: null as number | null,
        roleToReferenceCoverage: null as number | null,
      };
    }

    const superficieIrrigata = Number(selectedGroup.superficie_irrigata_ha);
    const importoRuolo = Number(selectedGroup.importo_ruolo);
    const hectaresReference = Number(selectedGroup.hectares_reference_total ?? 0);
    const ruoloParticelle = selectedGroup.ruolo_particelle_count;
    const particelleTotali = selectedGroup.particelle_count;
    const particelleConAnagrafica = selectedGroup.particelle_con_anagrafica_count;

    return {
      euroPerHa: superficieIrrigata > 0 && importoRuolo > 0 ? importoRuolo / superficieIrrigata : null,
      haPerParticellaRuolo: ruoloParticelle > 0 ? superficieIrrigata / ruoloParticelle : null,
      anagraficaCoverage: particelleTotali > 0 ? (particelleConAnagrafica / particelleTotali) * 100 : null,
      roleToReferenceCoverage: hectaresReference > 0 ? (superficieIrrigata / hectaresReference) * 100 : null,
    };
  }, [selectedGroup]);

  return {
    selectedGroup,
    distrettiCoverage,
    chartData,
    cropChartData,
    selectedDerivedStats,
  };
}

export function useIndiciInsights(selectedGroup: CatIndiceGroupSummary | null) {
  const topComuni = useMemo(
    () =>
      toBreakdownRankingItems(selectedGroup?.comuni ?? [], selectedGroup?.ruolo_metrics_reliable),
    [selectedGroup],
  );

  const topDistretti = useMemo(
    () =>
      toBreakdownRankingItems(selectedGroup?.distretti_analytics ?? [], selectedGroup?.ruolo_metrics_reliable),
    [selectedGroup],
  );

  const topColtureByImporto = useMemo(
    () =>
      [...(selectedGroup?.colture ?? [])]
        .sort((left: CatIndiceColturaSummary, right: CatIndiceColturaSummary) => Number(right.importo_ruolo) - Number(left.importo_ruolo))
        .map((item: CatIndiceColturaSummary) => ({
          key: item.coltura,
          label: item.coltura,
          value: selectedGroup?.ruolo_metrics_reliable ? formatEuro(item.importo_ruolo) : "Dato non affidabile",
          detail: selectedGroup?.ruolo_metrics_reliable
            ? `${formatInteger(item.particelle_count)} particelle · ${formatHa(item.superficie_irrigata_ha)} ha`
            : `${formatInteger(item.particelle_count)} particelle · superficie ruolo non affidabile`,
        })),
    [selectedGroup],
  );

  const qualityCards = useMemo(() => {
    if (!selectedGroup) {
      return [];
    }

    const missingRole = selectedGroup.particelle_senza_ruolo_count;
    const missingAnagrafica = selectedGroup.particelle_senza_anagrafica_count;
    const total = selectedGroup.particelle_count;

    return [
      {
        label: "Senza anagrafica",
        value: formatInteger(missingAnagrafica),
        sub: total > 0 ? `${formatPercent((missingAnagrafica / total) * 100)} del perimetro selezionato` : "—",
      },
      {
        label: "Senza ruolo",
        value: formatInteger(missingRole),
        sub: total > 0 ? `${formatPercent((missingRole / total) * 100)} del perimetro selezionato` : "—",
      },
      {
        label: "Con anagrafica + ruolo",
        value: formatInteger(Math.max(selectedGroup.particelle_con_anagrafica_count + selectedGroup.ruolo_particelle_count - total, 0)),
        sub: "Intersezione utile per azioni operative e recupero dati",
      },
      {
        label: "Copertura ruolo",
        value: total > 0 ? formatPercent((selectedGroup.ruolo_particelle_count / total) * 100) : "—",
        sub: `${formatInteger(selectedGroup.ruolo_particelle_count)} particelle con ultima riga ruolo valida`,
      },
    ];
  }, [selectedGroup]);

  return {
    topComuni,
    topDistretti,
    topColtureByImporto,
    qualityCards,
  };
}
