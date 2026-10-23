"use client";

import { useEffect, useState } from "react";

import { formatMeasurement, geodesicArea, geodesicDistance, type GeoPoint } from "./geodesic-measurements";
import type { MeasurementMode } from "./DrawingTools";

const SOURCE_ID = "territorio-measure-source";
const LINE_ID = "territorio-measure-line";
const FILL_ID = "territorio-measure-fill";

type MapClick = { lngLat: { lng: number; lat: number }; preventDefault?: () => void };
type GeoJsonSource = { setData: (data: object) => void };
export type MeasurementMap = {
  on: (event: "click" | "dblclick", listener: (event: MapClick) => void) => void;
  off: (event: "click" | "dblclick", listener: (event: MapClick) => void) => void;
  addSource: (id: string, source: object) => void;
  getSource: (id: string) => unknown;
  removeSource: (id: string) => void;
  addLayer: (layer: object) => void;
  getLayer: (id: string) => unknown;
  removeLayer: (id: string) => void;
};

function feature(points: GeoPoint[], mode: Exclude<MeasurementMode, null>) {
  const coordinates = points.map((point) => [point.lon, point.lat]);
  const geometry = mode === "area" && points.length >= 3
    ? { type: "Polygon", coordinates: [[...coordinates, coordinates[0]]] }
    : { type: "LineString", coordinates };
  return { type: "FeatureCollection", features: coordinates.length < 2 ? [] : [{ type: "Feature", properties: {}, geometry }] };
}

function removeOverlay(map: MeasurementMap) {
  if (map.getLayer(FILL_ID)) map.removeLayer(FILL_ID);
  if (map.getLayer(LINE_ID)) map.removeLayer(LINE_ID);
  if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
}

export function useTerritorioMeasurement(map: MeasurementMap | null) {
  const [measurement, setMeasurement] = useState<{ mode: MeasurementMode; finished: boolean }>({ mode: null, finished: false });
  const { mode, finished } = measurement;
  const [points, setPoints] = useState<GeoPoint[]>([]);

  useEffect(() => {
    if (!map || !mode || finished) return;
    map.addSource(SOURCE_ID, { type: "geojson", data: feature([], mode) });
    map.addLayer({ id: LINE_ID, type: "line", source: SOURCE_ID, paint: { "line-color": "#b45309", "line-width": 3 } });
    map.addLayer({ id: FILL_ID, type: "fill", source: SOURCE_ID, paint: { "fill-color": "#f59e0b", "fill-opacity": 0.2 }, filter: ["==", "$type", "Polygon"] });
    const click = (event: MapClick) => setPoints((current) => [...current, { lon: event.lngLat.lng, lat: event.lngLat.lat }]);
    const finish = (event: MapClick) => { event.preventDefault?.(); setMeasurement({ mode, finished: true }); };
    map.on("click", click);
    map.on("dblclick", finish);
    return () => { map.off("click", click); map.off("dblclick", finish); };
  }, [finished, map, mode, measurement]);

  useEffect(() => {
    if (!map || !mode) return;
    (map.getSource(SOURCE_ID) as GeoJsonSource | undefined)?.setData(feature(points, mode));
  }, [map, mode, points]);

  useEffect(() => () => { if (map) removeOverlay(map); }, [map]);

  const [value, minPoints] = mode === "area" ? [geodesicArea(points), 3] : [geodesicDistance(points), 2];
  return {
    mode,
    result: points.length >= minPoints && mode ? formatMeasurement(value, mode) : null,
    setMode: (next: Exclude<MeasurementMode, null>) => { if (map) removeOverlay(map); setPoints([]); setMeasurement({ mode: next, finished: false }); },
    clear: () => { if (map) removeOverlay(map); setPoints([]); setMeasurement({ mode: null, finished: false }); },
  };
}
