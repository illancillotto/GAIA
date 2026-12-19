"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";

import { getVerificheLayer } from "@/lib/api/catasto-verifiche";
import type { GisMapOverlayLayer } from "@/types/gis";
import type { VerificaFiltri, VerificaLayerData, VerificaStatoKey } from "@/types/verifiche";

import { buildVerificaOverlayLayers, readColors, writeColors, type StatoColors } from "./verifica-config";

/** Sotto questo zoom il riquadro è troppo ampio: il layer non viene chiesto. */
export const MIN_LAYER_ZOOM = 12;
const MOVE_DEBOUNCE_MS = 350;

export const FILTRI_INIZIALI: VerificaFiltri = {
  distretto: "",
  comune: "",
  foglio: "",
  particella: "",
  anno: 2025,
  stato: "",
  assegnataria_id: "",
  accorpamenti: false,
};

type Vista = { bbox: string; zoom: number } | null;

/** Riquadro visibile arrotondato: piccoli spostamenti non generano nuove richieste. */
export function mapView(map: Pick<MapLibreMap, "getBounds" | "getZoom">): Vista {
  const bounds = map.getBounds();
  const round = (value: number) => value.toFixed(4);
  return {
    bbox: [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].map(round).join(","),
    zoom: map.getZoom(),
  };
}

function useMapView() {
  const [vista, setVista] = useState<Vista>(null);
  const timer = useRef<number | undefined>(undefined);

  const onMapReady = useCallback((map: MapLibreMap | null) => {
    if (!map) return;
    const update = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setVista(mapView(map)), MOVE_DEBOUNCE_MS);
    };
    map.on("moveend", update);
    setVista(mapView(map));
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { vista, onMapReady };
}

function useLayerData(token: string | null, enabled: boolean, filtri: VerificaFiltri, vista: Vista, revision: number) {
  const [data, setData] = useState<VerificaLayerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bbox = vista && vista.zoom >= MIN_LAYER_ZOOM ? vista.bbox : null;

  useEffect(() => {
    if (!token || !enabled || !bbox) {
      setData(null);
      return;
    }
    const controller = new AbortController();
    getVerificheLayer(token, filtri, bbox, controller.signal)
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Layer non disponibile");
      });
    return () => controller.abort();
  }, [bbox, enabled, filtri, revision, token]);

  return { data, error, zoomTooLow: enabled && vista != null && bbox == null };
}

/** Stato condiviso tra pannello e mappa: filtri, colori, layer di avanzamento e ricarica dopo i salvataggi. */
export function useVerificaTerritoriale(token: string | null) {
  const [open, setOpen] = useState(false);
  const [filtri, setFiltri] = useState<VerificaFiltri>(FILTRI_INIZIALI);
  const [layerVisible, setLayerVisible] = useState(true);
  const [colors, setColors] = useState<StatoColors>(() => readColors());
  const [revision, setRevision] = useState(0);
  const { vista, onMapReady } = useMapView();
  const layer = useLayerData(token, open && layerVisible, filtri, vista, revision);

  const layers: GisMapOverlayLayer[] = useMemo(
    () => (open && layerVisible ? buildVerificaOverlayLayers(layer.data, colors) : []),
    [colors, layer.data, layerVisible, open],
  );

  const setColor = useCallback((stato: VerificaStatoKey, color: string) => {
    setColors((current) => {
      const next = { ...current, [stato]: color };
      writeColors(next);
      return next;
    });
  }, []);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  return {
    open,
    setOpen,
    filtri,
    setFiltri,
    layerVisible,
    setLayerVisible,
    colors,
    setColor,
    revision,
    refresh,
    layers,
    onMapReady,
    layerError: layer.error,
    zoomTooLow: layer.zoomTooLow,
    truncated: layer.data?.truncated ?? false,
  };
}

export type VerificaTerritoriale = ReturnType<typeof useVerificaTerritoriale>;
