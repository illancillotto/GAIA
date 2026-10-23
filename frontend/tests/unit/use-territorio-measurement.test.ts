import { act, renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { formatMeasurement, geodesicArea, geodesicDistance } from "@/components/catasto/gis/geodesic-measurements";
import { useTerritorioMeasurement, type MeasurementMap } from "@/components/catasto/gis/use-territorio-measurement";

type Click = { lngLat: { lng: number; lat: number }; preventDefault?: () => void };

function fakeMap() {
  const calls: string[] = [];
  const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  const layers = new Set<string>();
  const listeners: Record<string, (event: Click) => void> = {};
  const map = {
    calls,
    sources,
    listeners,
    on: vi.fn((event: string, listener: (event: Click) => void) => { calls.push(`on:${event}`); listeners[event] = listener; }),
    off: vi.fn((event: string) => { calls.push(`off:${event}`); delete listeners[event]; }),
    addSource: vi.fn((id: string) => { calls.push(`addSource:${id}`); sources.set(id, { setData: vi.fn() }); }),
    getSource: vi.fn((id: string) => sources.get(id)),
    removeSource: vi.fn((id: string) => { calls.push(`removeSource:${id}`); sources.delete(id); }),
    addLayer: vi.fn((layer: { id: string }) => { calls.push(`addLayer:${layer.id}`); layers.add(layer.id); }),
    getLayer: vi.fn((id: string) => layers.has(id)),
    removeLayer: vi.fn((id: string) => { calls.push(`removeLayer:${id}`); layers.delete(id); }),
  };
  return map;
}

const LINE = { lng: 0, lat: 0 };
const EAST = { lng: 0.01, lat: 0 };
const NORTH_EAST = { lng: 0.01, lat: 0.01 };
const asPoint = (value: { lng: number; lat: number }) => ({ lon: value.lng, lat: value.lat });

describe("useTerritorioMeasurement", () => {
  test("returns the idle controller without touching the map", () => {
    const map = fakeMap();
    const { result } = renderHook(() => useTerritorioMeasurement(map as MeasurementMap));
    expect(result.current.mode).toBeNull();
    expect(result.current.result).toBeNull();
    expect(map.calls).toEqual([]);
  });

  test("measures a distance only from the second point and finishes on double click", () => {
    const map = fakeMap();
    const { result } = renderHook(() => useTerritorioMeasurement(map as MeasurementMap));
    act(() => result.current.setMode("distance"));
    expect(result.current.mode).toBe("distance");
    expect(map.calls).toEqual([
      "addSource:territorio-measure-source",
      "addLayer:territorio-measure-line",
      "addLayer:territorio-measure-fill",
      "on:click",
      "on:dblclick",
    ]);
    act(() => map.listeners.click({ lngLat: LINE }));
    expect(result.current.result).toBeNull();
    act(() => map.listeners.click({ lngLat: EAST }));
    const expected = formatMeasurement(geodesicDistance([asPoint(LINE), asPoint(EAST)]), "distance");
    expect(result.current.result).toBe(expected);
    const setData = map.sources.get("territorio-measure-source")!.setData;
    expect(setData).toHaveBeenLastCalledWith({
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[0, 0], [0.01, 0]] } }],
    });
    map.calls.length = 0;
    const preventDefault = vi.fn();
    act(() => map.listeners.dblclick({ lngLat: EAST, preventDefault }));
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(map.calls).toEqual(["off:click", "off:dblclick"]);
    expect(result.current.result).toBe(expected);
  });

  test("measures an area only from the third point with a closed polygon", () => {
    const map = fakeMap();
    const { result } = renderHook(() => useTerritorioMeasurement(map as MeasurementMap));
    act(() => result.current.setMode("area"));
    act(() => {
      map.listeners.click({ lngLat: LINE });
      map.listeners.click({ lngLat: EAST });
    });
    expect(result.current.result).toBeNull();
    act(() => map.listeners.click({ lngLat: NORTH_EAST }));
    const points = [asPoint(LINE), asPoint(EAST), asPoint(NORTH_EAST)];
    expect(result.current.result).toBe(formatMeasurement(geodesicArea(points), "area"));
    expect(map.sources.get("territorio-measure-source")!.setData).toHaveBeenLastCalledWith({
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[0, 0], [0.01, 0], [0.01, 0.01], [0, 0]]] } }],
    });
  });

  test("restarts and clears by removing the overlay before resetting the state", () => {
    const map = fakeMap();
    const { result, unmount } = renderHook(() => useTerritorioMeasurement(map as MeasurementMap));
    act(() => result.current.setMode("distance"));
    act(() => {
      map.listeners.click({ lngLat: LINE });
      map.listeners.click({ lngLat: EAST });
    });
    map.calls.length = 0;
    act(() => result.current.setMode("area"));
    expect(result.current.mode).toBe("area");
    expect(result.current.result).toBeNull();
    expect(map.calls).toEqual([
      "removeLayer:territorio-measure-fill",
      "removeLayer:territorio-measure-line",
      "removeSource:territorio-measure-source",
      "off:click",
      "off:dblclick",
      "addSource:territorio-measure-source",
      "addLayer:territorio-measure-line",
      "addLayer:territorio-measure-fill",
      "on:click",
      "on:dblclick",
    ]);
    map.calls.length = 0;
    act(() => result.current.clear());
    expect(result.current.mode).toBeNull();
    expect(result.current.result).toBeNull();
    expect(map.calls).toEqual([
      "removeLayer:territorio-measure-fill",
      "removeLayer:territorio-measure-line",
      "removeSource:territorio-measure-source",
      "off:click",
      "off:dblclick",
    ]);
    map.calls.length = 0;
    unmount();
    expect(map.calls).toEqual([]);
  });

  test("keeps the controller usable without a map", () => {
    const { result } = renderHook(() => useTerritorioMeasurement(null));
    act(() => result.current.setMode("area"));
    expect(result.current.mode).toBe("area");
    expect(result.current.result).toBeNull();
    act(() => result.current.clear());
    expect(result.current.mode).toBeNull();
  });
});
