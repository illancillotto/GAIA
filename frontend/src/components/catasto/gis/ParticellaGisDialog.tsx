"use client";

import dynamic from "next/dynamic";

import { ParticellaGisDialogHeader } from "@/components/catasto/gis/ParticellaGisDialogHeader";
import ParticellaSchedaTerritorialeAction from "@/components/catasto/gis/ParticellaSchedaTerritorialeAction";
import { useParticellaGisDialogState } from "@/components/catasto/gis/use-particella-gis-dialog";
import type { CatAnagraficaMatch, GeoJSONFeature } from "@/types/catasto";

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
  const dialog = useParticellaGisDialogState(open, match, geojson, onClose);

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
        <ParticellaGisDialogHeader
          match={match}
          geojson={geojson}
          centroid={centroid}
          featureCollection={dialog.featureCollection}
          onClose={onClose}
        />

        <div className="min-h-0 flex-1 p-4">
          <MapContainer
            {...STATIC_MAP_PROPS}
            token={dialog.token}
            selectedIds={match.particella_id ? [match.particella_id] : []}
            overlayLayers={dialog.overlayLayers}
            focusGeojson={dialog.featureCollection}
            focusSignal={dialog.featureCollection ? 1 : 0}
          />
        </div>
      </div>
    </div>
  );
}
