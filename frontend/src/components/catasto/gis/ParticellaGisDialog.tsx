"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import { ParticellaGisDialogHeader } from "@/components/catasto/gis/ParticellaGisDialogHeader";
import ParticellaSchedaTerritorialeAction from "@/components/catasto/gis/ParticellaSchedaTerritorialeAction";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatAnagraficaMatch, GeoJSONFeature } from "@/types/catasto";
import type { GisMapOverlayLayer } from "@/types/gis";

const MapContainer = dynamic(() => import("@/components/catasto/gis/MapContainer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[560px] items-center justify-center rounded-2xl bg-gray-100 text-sm text-gray-500">
      Caricamento GIS...
    </div>
  ),
});

const STATIC_MAP_PROPS = {
  onGeometryDrawn: () => undefined,
  onSelectionCleared: () => undefined,
  filters: {},
  drawSignal: 0,
  clearSignal: 0,
  basemap: "satellite" as const,
  mapLayers: {
    showDistretti: true,
    showDistrettiFill: false,
    showParticelleFill: false,
    particelleOpacity: 0.25,
    highlightSelected: true,
  },
  focusOptions: { maxZoom: 18, padding: 48, duration: 0 },
  className: "border border-gray-200",
};

export function ParticellaGisDialog({
  open,
  match,
  geojson,
  centroid,
  onClose,
}: {
  open: boolean;
  match: CatAnagraficaMatch | null;
  geojson: GeoJSONFeature | null;
  centroid: { lon: number; lat: number } | null;
  onClose: () => void;
}) {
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

  if (!match) return null;

  if (!open) {
    return <ParticellaSchedaTerritorialeAction particellaId={match.particella_id} />;
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`GIS ${match.foglio}/${match.particella}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-2xl">
        <ParticellaGisDialogHeader match={match} geojson={geojson} centroid={centroid} featureCollection={featureCollection} onClose={onClose} />

        <div className="min-h-0 flex-1 p-4">
          <MapContainer
            {...STATIC_MAP_PROPS}
            token={token}
            selectedIds={match.particella_id ? [match.particella_id] : []}
            overlayLayers={overlayLayers}
            focusGeojson={featureCollection}
            focusSignal={featureCollection ? 1 : 0}
          />
        </div>
      </div>
    </div>
  );
}
