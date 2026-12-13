"use client";

import { useEffect, useMemo, useState } from "react";

import { getStoredAccessToken } from "@/lib/auth";
import type { CatAnagraficaMatch, GeoJSONFeature } from "@/types/catasto";
import type { GisMapOverlayLayer } from "@/types/gis";

export function useParticellaGisDialogState(
  open: boolean,
  match: CatAnagraficaMatch | null,
  geojson: GeoJSONFeature | null,
  onClose: () => void,
) {
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setToken(getStoredAccessToken());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  const featureCollection = useMemo<GeoJSON.FeatureCollection | null>(() => {
    if (!open || !geojson?.geometry || !match) return null;
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: geojson.geometry as GeoJSON.Geometry,
          properties: {
            ...(geojson.properties ?? {}),
            id: match.particella_id,
          },
        },
      ],
    };
  }, [geojson, match, open]);

  const overlayLayers = useMemo<GisMapOverlayLayer[]>(
    () =>
      featureCollection
        ? [
            {
              layer_key: `particella-${match!.particella_id}`,
              name: "Particella selezionata",
              color: "#1D4E35",
              outlineColor: "#0F3B28",
              opacity: 0.8,
              showFill: true,
              visible: true,
              geojson: featureCollection,
            },
          ]
        : [],
    [featureCollection, match?.particella_id],
  );

  return {
    token,
    featureCollection,
    overlayLayers,
  };
}
