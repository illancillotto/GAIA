"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import { extractLonLat } from "@/components/catasto/anagrafica/useParticellaDetailDialog";
import { ParticellaGisDialog } from "@/components/catasto/gis/ParticellaGisDialog";
import { particellaToMatch } from "@/components/catasto/gis/particella-match";
import { useParticellaGisDialogState } from "@/components/catasto/gis/use-particella-gis-dialog";
import { catastoGetParticellaGeojson } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import type { CatParticellaDetail, GeoJSONFeature } from "@/types/catasto";

const MapContainer = dynamic(() => import("@/components/catasto/gis/MapContainer"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center rounded-2xl bg-gray-100 text-sm text-gray-500">Caricamento mappa…</div>,
});

const MAP_LAYERS = {
  showDistretti: true,
  showDistrettiFill: false,
  showParticelleFill: false,
  particelleOpacity: 0.25,
  highlightSelected: true,
};
const FOCUS_OPTIONS = { maxZoom: 18, padding: 48, duration: 0 };
const noop = () => undefined;

type GeometryState = { parcelId: string; geojson: GeoJSONFeature | null; failed: boolean };

function useParticellaGeometry(parcelId: string): { geojson: GeoJSONFeature | null; status: "loading" | "ready" | "missing" | "failed" } {
  const [state, setState] = useState<GeometryState | null>(null);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;
    let active = true;
    catastoGetParticellaGeojson(token, parcelId)
      .then((geojson) => { if (active) setState({ parcelId, geojson, failed: false }); })
      .catch(() => { if (active) setState({ parcelId, geojson: null, failed: true }); });
    return () => { active = false; };
  }, [parcelId]);

  if (!state || state.parcelId !== parcelId) return { geojson: null, status: "loading" };
  if (state.failed) return { geojson: null, status: "failed" };
  return state.geojson?.geometry ? { geojson: state.geojson, status: "ready" } : { geojson: null, status: "missing" };
}

const STATUS_MESSAGES = {
  loading: "Caricamento della geometria…",
  missing: "La particella non ha una geometria sul GIS.",
  failed: "Geometria non disponibile: riprova più tardi.",
};

/** Sezione «Mappa GIS» della scheda, mostrata appena la particella è caricata. */
export function ParticellaGisSection({ item }: { item: CatParticellaDetail | null }) {
  return item ? <ParticellaGisMap item={item} /> : null;
}

function ParticellaGisMap({ item }: { item: CatParticellaDetail }) {
  const { geojson, status } = useParticellaGeometry(item.id);
  const [fullscreen, setFullscreen] = useState(false);
  const match = useMemo(() => particellaToMatch(item), [item]);
  const map = useParticellaGisDialogState(status === "ready", match, geojson, noop);
  const centroid = useMemo(() => extractLonLat(geojson), [geojson]);

  return (
    <article id="mappa-gis" className="panel-card scroll-mt-20" tabIndex={-1} aria-labelledby="mappa-gis-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="mappa-gis-title" className="text-lg font-semibold text-gray-900">Mappa GIS</h2>
          <p className="mt-1 text-sm text-gray-600">Posizione della particella su foto satellitare, con i confini dei distretti.</p>
        </div>
        <button type="button" className="btn-secondary min-h-11" disabled={status !== "ready"} onClick={() => setFullscreen(true)}>
          Apri a schermo intero
        </button>
      </div>
      {status === "ready" ? (
        <div className="mt-4 h-[420px]">
          <MapContainer
            token={map.token}
            onGeometryDrawn={noop}
            onSelectionCleared={noop}
            selectedIds={[item.id]}
            filters={{}}
            drawSignal={0}
            clearSignal={0}
            basemap="satellite"
            mapLayers={MAP_LAYERS}
            overlayLayers={map.overlayLayers}
            focusGeojson={map.featureCollection}
            focusSignal={1}
            focusOptions={FOCUS_OPTIONS}
            className="border border-gray-200"
          />
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-600" role="status">{STATUS_MESSAGES[status]}</div>
      )}
      {fullscreen ? <ParticellaGisDialog open match={match} geojson={geojson} centroid={centroid} onClose={() => setFullscreen(false)} /> : null}
    </article>
  );
}
