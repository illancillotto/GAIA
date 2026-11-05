"use client";

import { useEffect, useState } from "react";

import { catastoGetDistrettoGeojson } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatDistretto, GeoJSONFeature } from "@/types/catasto";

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

export function useDistrettoGisGeojson(distretto: CatDistretto) {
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

  return {
    districtGeojson,
    particellePreviewGeojson,
    focusGeojson,
    focusSignal,
    error,
  };
}
