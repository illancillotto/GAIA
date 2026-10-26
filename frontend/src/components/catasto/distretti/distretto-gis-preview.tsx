"use client";

import { useEffect, useMemo, useState } from "react";

import {
  DistrettoGisPreviewHeader,
  DistrettoGisPreviewMap,
} from "@/components/catasto/distretti/distretto-gis-preview-sections";
import { catastoGetDistrettoGeojson } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatDistretto, CatDistrettoKpi, GeoJSONFeature } from "@/types/catasto";
import type { GisFilters, GisMapOverlayLayer } from "@/types/gis";

type DistrettoGisPreviewProps = {
  distretto: CatDistretto;
  kpi: CatDistrettoKpi | null;
};

function toFeatureCollection(feature: GeoJSONFeature | null): GeoJSON.FeatureCollection | null {
  if (!feature?.geometry) return null;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: feature.geometry as GeoJSON.Geometry,
        properties: feature.properties,
      },
    ],
  };
}

function toGeometryFeatureCollection(
  geometry: GeoJSON.Geometry | null,
  properties: Record<string, unknown> = {},
): GeoJSON.FeatureCollection | null {
  if (!geometry) return null;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry,
        properties,
      },
    ],
  };
}

function geometryProperty(feature: GeoJSONFeature | null, property: string): GeoJSON.Geometry | null {
  const value = feature?.properties?.[property];
  if (!value || typeof value !== "object" || !("type" in value)) return null;
  return value as GeoJSON.Geometry;
}

function toFocusFeatureCollection(feature: GeoJSONFeature | null): GeoJSON.FeatureCollection | null {
  const districtCollection = toFeatureCollection(feature);
  const particelleBoundsGeometry = geometryProperty(feature, "particelle_bounds_geometry");
  if (!districtCollection || !particelleBoundsGeometry) return districtCollection;
  return {
    type: "FeatureCollection",
    features: [
      ...districtCollection.features,
      {
        type: "Feature",
        geometry: particelleBoundsGeometry,
        properties: { source: "particelle_bounds" },
      },
    ],
  };
}

export function DistrettoGisPreview({ distretto, kpi }: DistrettoGisPreviewProps) {
  const [districtGeojson, setDistrictGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [particellePreviewGeojson, setParticellePreviewGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [focusGeojson, setFocusGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;

    let cancelled = false;
    setError(null);

    catastoGetDistrettoGeojson(token, distretto.id)
      .then((feature) => {
        if (cancelled) return;
        const districtCollection = toFeatureCollection(feature);
        const previewCollection = toGeometryFeatureCollection(
          geometryProperty(feature, "particelle_preview_geometry"),
          { source: "particelle_preview" },
        );
        const focusCollection = toFocusFeatureCollection(feature);
        setDistrictGeojson(districtCollection);
        setParticellePreviewGeojson(previewCollection);
        setFocusGeojson(focusCollection);
        if (focusCollection) {
          setFocusSignal((value) => value + 1);
        }
      })
      .catch((loadError) => {
        if (cancelled) return;
        setDistrictGeojson(null);
        setParticellePreviewGeojson(null);
        setFocusGeojson(null);
        setError(loadError instanceof Error ? loadError.message : "Impossibile centrare il distretto sulla mappa");
      });

    return () => {
      cancelled = true;
    };
  }, [distretto.id]);

  const filters = useMemo<GisFilters>(
    () => ({
      num_distretto: distretto.num_distretto,
    }),
    [distretto.num_distretto],
  );
  const districtOverlayLayers = useMemo<GisMapOverlayLayer[]>(
    () => {
      const layers: GisMapOverlayLayer[] = [];
      if (particellePreviewGeojson) {
        layers.push({
          layer_key: `distretto-${distretto.id}-particelle-preview`,
          name: `Particelle distretto ${distretto.num_distretto}`,
          color: "#F97316",
          outlineColor: "#C2410C",
          opacity: 0.85,
          // Thin, muted outline: at the fitted zoom parcels are a few px wide and a
          // stronger border would swallow the fill, reading as unfilled polygons.
          outlineOpacity: 0.45,
          outlineWidth: 0.3,
          visible: true,
          showFill: true,
          showCentroids: false,
          pulse: false,
          geojson: particellePreviewGeojson,
        });
      }
      if (districtGeojson) {
        layers.push({
          layer_key: `distretto-${distretto.id}`,
          name: `Distretto ${distretto.num_distretto}`,
          color: "#FED7AA",
          outlineColor: "#7C2D12",
          opacity: 0.9,
          outlineWidth: 2.2,
          visible: true,
          showFill: false,
          showCentroids: false,
          pulse: false,
          geojson: districtGeojson,
        });
      }
      return layers;
    },
    [districtGeojson, distretto.id, distretto.num_distretto, particellePreviewGeojson],
  );

  return (
    <section className="overflow-hidden rounded-[1.75rem] border border-[#cfe8d8] bg-white shadow-[0_16px_45px_rgba(15,23,42,0.12)]">
      <DistrettoGisPreviewHeader numDistretto={distretto.num_distretto} kpi={kpi} />

      <DistrettoGisPreviewMap
        numDistretto={distretto.num_distretto}
        filters={filters}
        overlayLayers={districtOverlayLayers}
        focusGeojson={focusGeojson}
        focusSignal={focusSignal}
      />

      {error ? (
        <div className="border-t border-amber-100 bg-amber-50 px-5 py-3 text-sm text-amber-800">
          {error}. La mappa resta disponibile, ma potrebbe aprirsi sul perimetro generale.
        </div>
      ) : null}
    </section>
  );
}
