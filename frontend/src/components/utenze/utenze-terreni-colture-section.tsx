"use client";

import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";

import {
  UtenzeTerreniColtureHero,
  UtenzeTerreniColtureMapPanel,
  UtenzeTerreniColtureParcelsTable,
  UtenzeTerreniColtureYearPicker,
  formatLandCropArea,
  formatLandCropEuro,
} from "@/components/utenze/utenze-terreni-colture-parts";
import { getSubjectLandCrops } from "@/lib/ruolo-api";
import type { RuoloSubjectLandCropsResponse } from "@/types/ruolo";
import type { GisFilters, GisMapOverlayLayer } from "@/types/gis";

export { formatLandCropArea, formatLandCropEuro };

type Props = {
  subjectId: string;
  token: string;
};

const CROP_LAYER_COLORS = ["#15803D", "#D97706", "#2563EB", "#BE123C", "#7C3AED", "#0F766E", "#A16207", "#4338CA"];

export function cropFeatureLabel(feature: GeoJSON.Feature): string {
  const value = feature.properties?.coltura;
  return typeof value === "string" && value.trim() ? value.trim() : "Coltura non indicata";
}

export function buildCropOverlayLayers(collection: GeoJSON.FeatureCollection | null | undefined): GisMapOverlayLayer[] {
  if (!collection?.features?.length) return [];
  const byCrop = new Map<string, GeoJSON.Feature[]>();
  for (const feature of collection.features) {
    if (!feature.geometry) continue;
    const crop = cropFeatureLabel(feature);
    byCrop.set(crop, [...(byCrop.get(crop) ?? []), feature]);
  }
  return Array.from(byCrop.entries()).map(([crop, features], index) => {
    const color = CROP_LAYER_COLORS[index % CROP_LAYER_COLORS.length];
    return {
      layer_key: `utenze-terreni-${index}-${crop.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name: crop,
      color,
      outlineColor: color,
      opacity: 0.7,
      outlineOpacity: 0.95,
      outlineWidth: 1.1,
      visible: true,
      showFill: true,
      showCentroids: true,
      featureClickMode: "overlay",
      geojson: { type: "FeatureCollection", features },
    };
  });
}

function isModuleAccessError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("403") || message.includes("Module access");
}

function safeErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Errore caricamento terreni e colture a ruolo";
}

type LandCropsMapSetters = {
  setMapLoading: Dispatch<SetStateAction<boolean>>;
  setMapError: Dispatch<SetStateAction<string | null>>;
  setMapSummary: Dispatch<SetStateAction<RuoloSubjectLandCropsResponse | null>>;
  setFocusSignal: Dispatch<SetStateAction<number>>;
};

function loadLandCropsMap(request: { token: string; subjectId: string; anno: number }, setters: LandCropsMapSetters, run = { cancelled: false }) {
  setters.setMapLoading(true);
  setters.setMapError(null);

  getSubjectLandCrops(request.token, request.subjectId, {
    anno: request.anno,
    include_geojson: true,
    particelle_limit: 160,
    geojson_limit: 500,
  })
    .then((response) => {
      if (run.cancelled) return;
      setters.setMapSummary(response);
      setters.setFocusSignal((current) => current + 1);
    })
    .catch((loadError: unknown) => {
      if (!run.cancelled) setters.setMapError(safeErrorMessage(loadError));
    })
    .finally(() => {
      if (!run.cancelled) setters.setMapLoading(false);
    });
}

export function UtenzeTerreniColtureSection({ subjectId, token }: Props) {
  const [summary, setSummary] = useState<RuoloSubjectLandCropsResponse | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleAccessMissing, setRoleAccessMissing] = useState(false);
  const [mapSummary, setMapSummary] = useState<RuoloSubjectLandCropsResponse | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setRoleAccessMissing(false);
    setMapSummary(null);
    setMapError(null);

    getSubjectLandCrops(token, subjectId, {
      anno: selectedYear ?? undefined,
      include_geojson: false,
      particelle_limit: 160,
    })
      .then((response) => {
        if (cancelled) return;
        setSummary(response);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        if (isModuleAccessError(loadError)) {
          setRoleAccessMissing(true);
          setSummary(null);
          return;
        }
        setError(safeErrorMessage(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedYear, subjectId, token]);

  function handleOpenMap() {
    if (!summary?.anno_riferimento) return;
    loadLandCropsMap({ token, subjectId, anno: summary.anno_riferimento }, { setMapLoading, setMapError, setMapSummary, setFocusSignal });
  }

  useEffect(() => {
    if (!summary?.anno_riferimento || summary.totals.particelle_count === 0) return;
    const run = { cancelled: false };
    loadLandCropsMap({ token, subjectId, anno: summary.anno_riferimento }, { setMapLoading, setMapError, setMapSummary, setFocusSignal }, run);

    return () => {
      run.cancelled = true;
    };
  }, [summary?.anno_riferimento, subjectId, token]);

  const overlayLayers = useMemo(() => buildCropOverlayLayers(mapSummary?.geojson), [mapSummary?.geojson]);
  const filters = useMemo<GisFilters>(() => ({}), []);

  if (loading) {
    return (
      <section className="rounded-[28px] border border-[#d9dfd6] bg-white p-5 shadow-panel">
        <p className="text-sm text-gray-500">Caricamento terreni e colture a ruolo...</p>
      </section>
    );
  }

  if (roleAccessMissing) {
    return (
      <section className="rounded-[28px] border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800 shadow-panel">
        Il modulo Ruolo non e accessibile con l&apos;utente corrente: terreni e colture a ruolo non sono disponibili.
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-[28px] border border-red-200 bg-red-50 p-5 text-sm text-red-700 shadow-panel">
        {error}
      </section>
    );
  }

  if (!summary || summary.totals.particelle_count === 0) {
    return (
      <section className="rounded-[28px] border border-[#d9dfd6] bg-white p-5 shadow-panel">
        <p className="text-sm text-gray-500">Nessun terreno o coltura a ruolo collegato a questo soggetto.</p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <UtenzeTerreniColtureHero summary={summary} />

      <UtenzeTerreniColtureYearPicker years={summary.available_years} activeYear={summary.anno_riferimento} onSelectYear={setSelectedYear} />

      <div className="grid gap-4 xl:grid-cols-[1.1fr,0.9fr]">
        <article className="rounded-[24px] border border-[#e6ebe5] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-gray-900">Colture principali</p>
              <p className="mt-1 text-xs text-gray-500">Superfici e importi aggregati dalle particelle a ruolo.</p>
            </div>
            <span className="rounded-full bg-[#eef3ec] px-3 py-1 text-xs font-semibold text-[#1D4E35]">{summary.colture.length} colture</span>
          </div>
          <div className="mt-4 space-y-3">
            {summary.colture.slice(0, 6).map((crop) => (
              <div key={crop.coltura} className="rounded-2xl border border-gray-100 bg-[linear-gradient(180deg,#ffffff,#fbfcfa)] px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{crop.coltura}</p>
                    <p className="mt-1 text-xs text-gray-500">{crop.particelle_count} particelle · {crop.comune.join(", ")}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-gray-900">{formatLandCropArea(crop.sup_irrigata_ha)}</p>
                    <p className="mt-1 text-xs text-gray-500">{formatLandCropEuro(crop.importo_totale_euro)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-[24px] border border-[#e6ebe5] bg-white p-4 shadow-sm">
          <div>
            <p className="text-sm font-semibold text-gray-900">Dove sono i terreni</p>
            <p className="mt-1 text-xs text-gray-500">Breakdown sintetico per comune e distretto irriguo.</p>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-1">
            {summary.comuni.slice(0, 4).map((comune) => (
              <div key={comune.comune_nome} className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
                <p className="text-sm font-semibold text-gray-900">{comune.comune_nome}</p>
                <p className="mt-1 text-xs text-gray-500">{formatLandCropArea(comune.sup_irrigata_ha)} · {comune.coltura.join(", ")}</p>
              </div>
            ))}
            {summary.distretti.slice(0, 4).map((distretto) => (
              <div key={distretto.distretto} className="rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-3">
                <p className="text-sm font-semibold text-emerald-900">Distretto {distretto.distretto}</p>
                <p className="mt-1 text-xs text-emerald-800">{distretto.particelle_count} particelle · {formatLandCropArea(distretto.sup_irrigata_ha)}</p>
              </div>
            ))}
          </div>
        </article>
      </div>

      <UtenzeTerreniColtureMapPanel
        mapLoading={mapLoading}
        mapError={mapError}
        mapSummary={mapSummary}
        overlayLayers={overlayLayers}
        filters={filters}
        focusSignal={focusSignal}
        onOpenMap={handleOpenMap}
      />

      <UtenzeTerreniColtureParcelsTable particelle={summary.particelle} particelleCount={summary.totals.particelle_count} />
    </section>
  );
}