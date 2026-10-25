import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => {
  class MockMap {
    handlers = new Map<string, Array<(...args: any[]) => unknown>>();
    layerHandlers = new Map<string, Map<string, (...args: any[]) => unknown>>();
    layers = new Set<string>();
    layerDefinitions = new Map<string, Record<string, unknown>>();
    sources = new Map<string, unknown>();
    renderedFeatures: Array<Record<string, any>> = [];
    canvas = { style: { cursor: "" } };
    fitBounds = vi.fn();
    easeTo = vi.fn();
    getZoom = vi.fn(() => 10);

    on(type: string, layerOrHandler: string | ((event: any) => unknown), maybeHandler?: (event: any) => unknown) {
      if (typeof layerOrHandler === "string" && maybeHandler) {
        const byType = this.layerHandlers.get(type) ?? new Map<string, (...args: any[]) => unknown>();
        byType.set(layerOrHandler, maybeHandler);
        this.layerHandlers.set(type, byType);
        return this;
      }
      const handlers = this.handlers.get(type) ?? [];
      handlers.push(layerOrHandler as (event: any) => unknown);
      this.handlers.set(type, handlers);
      return this;
    }

    emit(type: string, event: Record<string, unknown> = {}) {
      return Promise.all((this.handlers.get(type) ?? []).map((handler) => handler(event)));
    }

    addControl() {}
    remove() {}
    resize() {}
    triggerRepaint = vi.fn();
    addSource(id: string, source: unknown) {
      this.sources.set(id, {
        ...(source as object),
        setData: vi.fn(),
        setTiles: vi.fn(),
      });
    }
    getSource(id: string) {
      return this.sources.get(id) ?? null;
    }
    addLayer(layer: { id: string } & Record<string, unknown>) {
      this.layers.add(layer.id);
      this.layerDefinitions.set(layer.id, layer);
    }
    removeLayer(id: string) {
      this.layers.delete(id);
    }
    removeSource(id: string) {
      this.sources.delete(id);
    }
    getLayer(id: string) {
      return this.layers.has(id) ? { id } : null;
    }
    setLayoutProperty() {}
    setPaintProperty() {}
    setLayerZoomRange = vi.fn();
    setFilter() {}
    getCanvas() {
      return this.canvas;
    }
    queryRenderedFeatures() {
      return this.renderedFeatures;
    }
  }

  return {
    lastMap: null as MockMap | null,
    lastMapOptions: null as Record<string, unknown> | null,
    constructorError: null as Error | null,
    lastDraw: null as null | {
      emit: (type: string, ...args: unknown[]) => void;
      features: Map<string | number, GeoJSON.Feature>;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      setMode: ReturnType<typeof vi.fn>;
      selectFeature: ReturnType<typeof vi.fn>;
      clear: ReturnType<typeof vi.fn>;
    },
    MockMap,
  };
});

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: vi.fn(),
  Map: class extends mocks.MockMap {
    constructor(options: Record<string, unknown>) {
      if (mocks.constructorError) throw mocks.constructorError;
      super();
      mocks.lastMap = this;
      mocks.lastMapOptions = options;
    }
  },
  NavigationControl: class {},
  ScaleControl: class {},
  Popup: class {
    setLngLat() { return this; }
    setHTML() { return this; }
    addTo() { return this; }
    remove() {}
  },
  LngLatBounds: class {
    empty = true;
    extend() { this.empty = false; }
    isEmpty() { return this.empty; }
  },
  GPUInitializationError: class extends Error {
    statusMessage = null;
    constructor() { super("map GPU lost"); }
  },
}));

vi.mock("terra-draw", () => ({
  TerraDraw: class {
    listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    features = new Map<string | number, GeoJSON.Feature>();
    start = vi.fn();
    stop = vi.fn();
    setMode = vi.fn();
    selectFeature = vi.fn();
    clear = vi.fn(() => this.emit("change", [], "delete"));
    constructor() { mocks.lastDraw = this; }
    on(type: string, listener: (...args: unknown[]) => void) {
      const listeners = this.listeners.get(type) ?? new Set();
      listeners.add(listener);
      this.listeners.set(type, listeners);
    }
    off(type: string, listener: (...args: unknown[]) => void) {
      this.listeners.get(type)?.delete(listener);
    }
    emit(type: string, ...args: unknown[]) {
      this.listeners.get(type)?.forEach((listener) => listener(...args));
    }
    getSnapshotFeature(featureId: string | number) { return this.features.get(featureId); }
  },
  TerraDrawPolygonMode: class {},
  TerraDrawSelectMode: class {},
}));

vi.mock("terra-draw-maplibre-gl-adapter", () => ({
  TerraDrawMapLibreGLAdapter: class {},
}));

import MapContainer from "@/components/catasto/gis/MapContainer";
import { PARTICELLA_INCOMPLETE_KEY_EXPRESSION as INCOMPLETE } from "@/components/catasto/gis/map-filters";
import { GPUInitializationError } from "maplibre-gl";
import {
  GIS_TILE_REVISION_STORAGE_KEY,
  GIS_TILE_REVISION_UPDATED_EVENT,
} from "@/lib/catasto-gis-cache";

describe("MapContainer overlay marker click", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => ({}),
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    mocks.lastMap = null;
    mocks.lastMapOptions = null;
    mocks.lastDraw = null;
    mocks.constructorError = null;
  });

  test("applies district preview styles, focus bounds and tile refresh signals", async () => {
    const polygon: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: [[[8, 39], [9, 39], [9, 40], [8, 39]]] },
      }],
    };
    const view = render(
      <MapContainer
        token="token"
        onGeometryDrawn={vi.fn()}
        onSelectionCleared={vi.fn()}
        selectedIds={["parcel-1"]}
        filters={{}}
        mapLayers={{
          showDistretti: true,
          distrettoColors: { "1": "#ff0000" },
          particelleColorMode: "district_preview",
          particelleQuickFilter: "all",
        }}
        overlayLayers={[{
          layer_key: "focus",
          name: "Focus",
          color: "#00ff00",
          visible: true,
          geojson: polygon,
        }]}
        focusGeojson={{
          type: "FeatureCollection",
          features: [
            { type: "Feature", properties: {}, geometry: null },
            ...polygon.features,
          ],
        }}
        focusSignal={1}
        focusOptions={{ padding: 24, duration: 0, maxZoom: 14 }}
        drawSignal={0}
        clearSignal={0}
      />,
    );
    const map = mocks.lastMap!;
    expect(mocks.lastMapOptions).toMatchObject({ center: [8.66, 39.875], zoom: 14 });
    await act(async () => { await map.emit("load"); });
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalled());
    expect(map.layerDefinitions.get("particelle-fill")).toMatchObject({ minzoom: 13, layout: { visibility: "none" } });
    expect(map.layerDefinitions.get("particelle-outline")).toMatchObject({ minzoom: 14 });
    expect(map.layerDefinitions.get("particelle-hitbox")).toMatchObject({ minzoom: 13 });
    expect(map.setLayerZoomRange).toHaveBeenCalledWith("particelle-fill", 10, 24);
    expect(map.setLayerZoomRange).toHaveBeenCalledWith("particelle-outline", 10, 24);
    const particelleSource = map.getSource("particelle-source") as { setTiles: ReturnType<typeof vi.fn> };
    expect(particelleSource.setTiles).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
      window.dispatchEvent(new StorageEvent("storage", { key: GIS_TILE_REVISION_STORAGE_KEY }));
    });
    act(() => {
      window.dispatchEvent(new CustomEvent(GIS_TILE_REVISION_UPDATED_EVENT, { detail: { revision: "next" } }));
    });
    await waitFor(() => expect(particelleSource.setTiles).toHaveBeenCalledWith([
      expect.stringContaining("/tiles/cat_particelle_current/{z}/{x}/{y}?v=next"),
    ]));

    act(() => {
      window.dispatchEvent(new CustomEvent(GIS_TILE_REVISION_UPDATED_EVENT));
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });

    view.rerender(
      <MapContainer
        token="token"
        onGeometryDrawn={vi.fn()}
        onSelectionCleared={vi.fn()}
        selectedIds={[]}
        filters={{}}
        mapLayers={{
          showDistretti: true,
          particelleColorMode: "district_preview",
          particelleQuickFilter: "ruolo",
        }}
        focusGeojson={polygon}
        focusSignal={2}
        drawSignal={0}
        clearSignal={0}
      />,
    );
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(2));
    view.rerender(
      <MapContainer
        token="token"
        onGeometryDrawn={vi.fn()}
        onSelectionCleared={vi.fn()}
        selectedIds={[]}
        filters={{}}
        mapLayers={{
          showDistretti: true,
          particelleColorMode: "district_preview",
          particelleQuickFilter: "ruolo_inferito",
        }}
        focusGeojson={{
          type: "FeatureCollection",
          features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } }],
        }}
        focusSignal={3}
        drawSignal={0}
        clearSignal={0}
      />,
    );

    view.rerender(
      <MapContainer
        token="token"
        onGeometryDrawn={vi.fn()}
        onSelectionCleared={vi.fn()}
        selectedIds={[]}
        filters={{}}
        mapLayers={{ showDistretti: true }}
        focusGeojson={{ type: "FeatureCollection", features: [] }}
        focusSignal={4}
        drawSignal={0}
        clearSignal={0}
      />,
    );

    expect(map.triggerRepaint).toHaveBeenCalled();
  });

  test("applies base layer visibility, paint, zoom ranges and filters from mapLayers", async () => {
    const props = { token: "token", onGeometryDrawn: vi.fn(), onSelectionCleared: vi.fn(), drawSignal: 0, clearSignal: 0 };
    const view = render(<MapContainer {...props} selectedIds={[]} filters={{ num_distretto: "05" }} />);
    const map = mocks.lastMap!;
    const calls: unknown[][] = [];
    for (const method of ["setLayoutProperty", "setPaintProperty", "setFilter", "setLayerZoomRange"] as const) {
      vi.spyOn(map, method).mockImplementation((...args: unknown[]) => { calls.push([method, ...args]); });
    }
    const takeCalls = () => calls.splice(0, calls.length);

    await act(async () => { await map.emit("load"); });
    expect(takeCalls()).toEqual([
      ["setLayoutProperty", "distretti-fill", "visibility", "none"],
      ["setPaintProperty", "distretti-fill", "fill-color", "#1D4E35"],
      ["setPaintProperty", "distretti-fill", "fill-opacity", 0.3],
      ["setLayoutProperty", "distretti-outline", "visibility", "visible"],
      ["setPaintProperty", "distretti-outline", "line-color", "#64748B"],
      ["setPaintProperty", "distretti-outline", "line-opacity", 0.245],
      ["setLayerZoomRange", "particelle-fill", 13, 24],
      ["setLayoutProperty", "particelle-fill", "visibility", "none"],
      ["setPaintProperty", "particelle-fill", "fill-color", ["case", INCOMPLETE, "#F000B8", ["==", ["get", "ha_anomalie"], true], "#EF4444", ["==", ["get", "ha_ruolo"], true], "#10B981", ["==", ["get", "ha_ruolo_inferito"], true], "#F59E0B", "#6366F1"]],
      ["setPaintProperty", "particelle-fill", "fill-opacity", ["case", INCOMPLETE, ["*", 0.22, 0.45], 0.5]],
      ["setLayerZoomRange", "particelle-outline", 14, 24],
      ["setLayoutProperty", "particelle-outline", "visibility", "visible"],
      ["setPaintProperty", "particelle-outline", "line-color", ["case", INCOMPLETE, "#C4008E", "#4F46E5"]],
      ["setPaintProperty", "particelle-outline", "line-opacity", 0.43],
      ["setLayerZoomRange", "particelle-hitbox", 13, 24],
      ["setLayoutProperty", "particelle-hitbox", "visibility", "visible"],
      ["setLayoutProperty", "irrigation-canals-line", "visibility", "visible"],
      ["setLayoutProperty", "dui-2026-fill", "visibility", "none"],
      ["setLayoutProperty", "dui-2026-outline", "visibility", "none"],
      ["setLayoutProperty", "delivery-points-with-meter", "visibility", "visible"],
      ["setLayoutProperty", "delivery-points-without-meter", "visibility", "visible"],
      ["setFilter", "distretti-fill", ["==", ["get", "num_distretto"], "05"]],
      ["setFilter", "distretti-outline", ["==", ["get", "num_distretto"], "05"]],
      ["setFilter", "particelle-fill", ["==", ["get", "num_distretto"], "05"]],
      ["setFilter", "particelle-outline", ["==", ["get", "num_distretto"], "05"]],
      ["setFilter", "particelle-hitbox", ["==", ["get", "num_distretto"], "05"]],
      ["setFilter", "delivery-points-with-meter", ["all", ["==", ["get", "distretto_code"], "05"], ["any", ["==", ["get", "has_meter"], true], ["==", ["get", "has_meter"], 1], ["==", ["get", "has_meter"], "true"]]]],
      ["setFilter", "delivery-points-without-meter", ["all", ["==", ["get", "distretto_code"], "05"], ["any", ["==", ["get", "has_meter"], false], ["==", ["get", "has_meter"], 0], ["==", ["get", "has_meter"], "false"]]]],
      ["setFilter", "irrigation-canals-line", ["==", ["get", "distretto_code"], "05"]],
      ["setLayoutProperty", "particelle-selected-outline", "visibility", "visible"],
      ["setFilter", "particelle-selected-outline", ["in", ["get", "id"], ["literal", []]]],
    ]);

    view.rerender(
      <MapContainer
        {...props}
        selectedIds={["parcel-1", "parcel-2"]}
        filters={{ num_distretto: "05" }}
        basemap="satellite"
        mapLayers={{
          showDistretti: true,
          showDistrettiFill: true,
          showParticelleFill: true,
          distrettiOpacity: 0.6,
          particelleOpacity: 0.9,
          distretto: "12",
          highlightSelected: false,
          distrettoColors: { "12": "#123456" },
          particelleQuickFilter: "ruolo",
          particelleColorMode: "default",
          showParticelleTiles: true,
          showDeliveryPoints: true,
          deliveryPointsQuickFilter: "with_meter",
          showDui2026: true,
        }}
      />,
    );
    expect(takeCalls()).toEqual([
      ["setLayoutProperty", "distretti-fill", "visibility", "visible"],
      ["setPaintProperty", "distretti-fill", "fill-color", ["match", ["get", "num_distretto"], "12", "#123456", "#1D4E35"]],
      ["setPaintProperty", "distretti-fill", "fill-opacity", 0.6],
      ["setLayoutProperty", "distretti-outline", "visibility", "none"],
      ["setPaintProperty", "distretti-outline", "line-color", "#64748B"],
      ["setPaintProperty", "distretti-outline", "line-opacity", 0.32],
      ["setLayerZoomRange", "particelle-fill", 13, 24],
      ["setLayoutProperty", "particelle-fill", "visibility", "visible"],
      ["setPaintProperty", "particelle-fill", "fill-color", ["case", INCOMPLETE, "#F000B8", ["==", ["get", "ha_anomalie"], true], "#EF4444", ["==", ["get", "ha_ruolo"], true], "#10B981", ["==", ["get", "ha_ruolo_inferito"], true], "#F59E0B", "#6366F1"]],
      ["setPaintProperty", "particelle-fill", "fill-opacity", ["case", INCOMPLETE, ["*", 0.22, 0.45], ["any", ["==", ["get", "ha_ruolo"], true], ["==", ["get", "ha_ruolo"], 1], ["==", ["get", "ha_ruolo"], "true"]], 0.9, 0.05]],
      ["setLayerZoomRange", "particelle-outline", 14, 24],
      ["setLayoutProperty", "particelle-outline", "visibility", "visible"],
      ["setPaintProperty", "particelle-outline", "line-color", ["case", INCOMPLETE, "#EAB308", "#FACC15"]],
      ["setPaintProperty", "particelle-outline", "line-opacity", 0.65],
      ["setLayerZoomRange", "particelle-hitbox", 13, 24],
      ["setLayoutProperty", "particelle-hitbox", "visibility", "visible"],
      ["setLayoutProperty", "irrigation-canals-line", "visibility", "visible"],
      ["setLayoutProperty", "dui-2026-fill", "visibility", "visible"],
      ["setLayoutProperty", "dui-2026-outline", "visibility", "visible"],
      ["setLayoutProperty", "delivery-points-with-meter", "visibility", "visible"],
      ["setLayoutProperty", "delivery-points-without-meter", "visibility", "none"],
      ["setFilter", "distretti-fill", ["==", ["get", "num_distretto"], "12"]],
      ["setFilter", "distretti-outline", ["==", ["get", "num_distretto"], "12"]],
      ["setFilter", "particelle-fill", ["all", ["==", ["get", "num_distretto"], "12"], ["any", ["==", ["get", "ha_ruolo"], true], ["==", ["get", "ha_ruolo"], 1], ["==", ["get", "ha_ruolo"], "true"]]]],
      ["setFilter", "particelle-outline", ["all", ["==", ["get", "num_distretto"], "12"], ["any", ["==", ["get", "ha_ruolo"], true], ["==", ["get", "ha_ruolo"], 1], ["==", ["get", "ha_ruolo"], "true"]]]],
      ["setFilter", "particelle-hitbox", ["all", ["==", ["get", "num_distretto"], "12"], ["any", ["==", ["get", "ha_ruolo"], true], ["==", ["get", "ha_ruolo"], 1], ["==", ["get", "ha_ruolo"], "true"]]]],
      ["setFilter", "delivery-points-with-meter", ["all", ["==", ["get", "distretto_code"], "12"], ["any", ["==", ["get", "has_meter"], true], ["==", ["get", "has_meter"], 1], ["==", ["get", "has_meter"], "true"]]]],
      ["setFilter", "delivery-points-without-meter", ["all", ["==", ["get", "distretto_code"], "12"], ["any", ["==", ["get", "has_meter"], false], ["==", ["get", "has_meter"], 0], ["==", ["get", "has_meter"], "false"]]]],
      ["setFilter", "irrigation-canals-line", ["==", ["get", "distretto_code"], "12"]],
      ["setLayoutProperty", "particelle-selected-outline", "visibility", "none"],
      ["setFilter", "particelle-selected-outline", ["in", ["get", "id"], ["literal", ["parcel-1", "parcel-2"]]]],
    ]);
    expect(map.easeTo).toHaveBeenCalledWith({ zoom: 13, duration: 650 });

    view.rerender(
      <MapContainer
        {...props}
        selectedIds={[]}
        filters={{}}
        mapLayers={{
          showDistretti: false,
          distretto: "",
          particelleQuickFilter: "ruolo_inferito",
          particelleColorMode: "district_preview",
          particelleOpacity: 0.2,
          showParticelleTiles: false,
          showParticelleFill: true,
          showDeliveryPoints: false,
          deliveryPointsQuickFilter: "without_meter",
        }}
      />,
    );
    expect(takeCalls()).toEqual([
      ["setLayoutProperty", "distretti-fill", "visibility", "none"],
      ["setPaintProperty", "distretti-fill", "fill-color", "#1D4E35"],
      ["setPaintProperty", "distretti-fill", "fill-opacity", 0.3],
      ["setLayoutProperty", "distretti-outline", "visibility", "none"],
      ["setPaintProperty", "distretti-outline", "line-color", "#64748B"],
      ["setPaintProperty", "distretti-outline", "line-opacity", 0.245],
      ["setLayerZoomRange", "particelle-fill", 10, 24],
      ["setLayoutProperty", "particelle-fill", "visibility", "none"],
      ["setPaintProperty", "particelle-fill", "fill-color", ["case", INCOMPLETE, "#FDBA74", ["==", ["get", "ha_anomalie"], true], "#EA580C", ["==", ["get", "ha_ruolo"], true], "#F97316", ["==", ["get", "ha_ruolo_inferito"], true], "#F59E0B", "#FB923C"]],
      ["setPaintProperty", "particelle-fill", "fill-opacity", ["case", INCOMPLETE, 0.6068, ["any", ["==", ["get", "ha_ruolo_inferito"], true], ["==", ["get", "ha_ruolo_inferito"], 1], ["==", ["get", "ha_ruolo_inferito"], "true"]], 0.82, 0.3444]],
      ["setLayerZoomRange", "particelle-outline", 10, 24],
      ["setLayoutProperty", "particelle-outline", "visibility", "none"],
      ["setPaintProperty", "particelle-outline", "line-color", ["case", INCOMPLETE, "#C2410C", ["==", ["get", "ha_anomalie"], true], "#9A3412", "#C2410C"]],
      ["setPaintProperty", "particelle-outline", "line-opacity", 0.92],
      ["setLayerZoomRange", "particelle-hitbox", 10, 24],
      ["setLayoutProperty", "particelle-hitbox", "visibility", "none"],
      ["setLayoutProperty", "irrigation-canals-line", "visibility", "visible"],
      ["setLayoutProperty", "dui-2026-fill", "visibility", "none"],
      ["setLayoutProperty", "dui-2026-outline", "visibility", "none"],
      ["setLayoutProperty", "delivery-points-with-meter", "visibility", "none"],
      ["setLayoutProperty", "delivery-points-without-meter", "visibility", "none"],
      ["setFilter", "distretti-fill", null],
      ["setFilter", "distretti-outline", null],
      ["setFilter", "particelle-fill", ["any", ["==", ["get", "ha_ruolo_inferito"], true], ["==", ["get", "ha_ruolo_inferito"], 1], ["==", ["get", "ha_ruolo_inferito"], "true"]]],
      ["setFilter", "particelle-outline", ["any", ["==", ["get", "ha_ruolo_inferito"], true], ["==", ["get", "ha_ruolo_inferito"], 1], ["==", ["get", "ha_ruolo_inferito"], "true"]]],
      ["setFilter", "particelle-hitbox", ["any", ["==", ["get", "ha_ruolo_inferito"], true], ["==", ["get", "ha_ruolo_inferito"], 1], ["==", ["get", "ha_ruolo_inferito"], "true"]]],
      ["setFilter", "delivery-points-with-meter", ["any", ["==", ["get", "has_meter"], true], ["==", ["get", "has_meter"], 1], ["==", ["get", "has_meter"], "true"]]],
      ["setFilter", "delivery-points-without-meter", ["any", ["==", ["get", "has_meter"], false], ["==", ["get", "has_meter"], 0], ["==", ["get", "has_meter"], "false"]]],
      ["setFilter", "irrigation-canals-line", null],
      ["setLayoutProperty", "particelle-selected-outline", "visibility", "visible"],
      ["setFilter", "particelle-selected-outline", ["in", ["get", "id"], ["literal", []]]],
    ]);

    view.rerender(
      <MapContainer
        {...props}
        selectedIds={[]}
        filters={{}}
        mapLayers={{ showDistretti: true, deliveryPointsQuickFilter: "without_meter" }}
      />,
    );
    expect(takeCalls()).toEqual([
      ["setLayoutProperty", "distretti-fill", "visibility", "none"],
      ["setPaintProperty", "distretti-fill", "fill-color", "#1D4E35"],
      ["setPaintProperty", "distretti-fill", "fill-opacity", 0.3],
      ["setLayoutProperty", "distretti-outline", "visibility", "visible"],
      ["setPaintProperty", "distretti-outline", "line-color", "#64748B"],
      ["setPaintProperty", "distretti-outline", "line-opacity", 0.245],
      ["setLayerZoomRange", "particelle-fill", 13, 24],
      ["setLayoutProperty", "particelle-fill", "visibility", "none"],
      ["setPaintProperty", "particelle-fill", "fill-color", ["case", INCOMPLETE, "#F000B8", ["==", ["get", "ha_anomalie"], true], "#EF4444", ["==", ["get", "ha_ruolo"], true], "#10B981", ["==", ["get", "ha_ruolo_inferito"], true], "#F59E0B", "#6366F1"]],
      ["setPaintProperty", "particelle-fill", "fill-opacity", ["case", INCOMPLETE, ["*", 0.22, 0.45], 0.5]],
      ["setLayerZoomRange", "particelle-outline", 14, 24],
      ["setLayoutProperty", "particelle-outline", "visibility", "visible"],
      ["setPaintProperty", "particelle-outline", "line-color", ["case", INCOMPLETE, "#C4008E", "#4F46E5"]],
      ["setPaintProperty", "particelle-outline", "line-opacity", 0.43],
      ["setLayerZoomRange", "particelle-hitbox", 13, 24],
      ["setLayoutProperty", "particelle-hitbox", "visibility", "visible"],
      ["setLayoutProperty", "irrigation-canals-line", "visibility", "visible"],
      ["setLayoutProperty", "dui-2026-fill", "visibility", "none"],
      ["setLayoutProperty", "dui-2026-outline", "visibility", "none"],
      ["setLayoutProperty", "delivery-points-with-meter", "visibility", "none"],
      ["setLayoutProperty", "delivery-points-without-meter", "visibility", "visible"],
      ["setFilter", "distretti-fill", null],
      ["setFilter", "distretti-outline", null],
      ["setFilter", "particelle-fill", null],
      ["setFilter", "particelle-outline", null],
      ["setFilter", "particelle-hitbox", null],
      ["setFilter", "delivery-points-with-meter", ["any", ["==", ["get", "has_meter"], true], ["==", ["get", "has_meter"], 1], ["==", ["get", "has_meter"], "true"]]],
      ["setFilter", "delivery-points-without-meter", ["any", ["==", ["get", "has_meter"], false], ["==", ["get", "has_meter"], 0], ["==", ["get", "has_meter"], "false"]]],
      ["setFilter", "irrigation-canals-line", null],
      ["setLayoutProperty", "particelle-selected-outline", "visibility", "visible"],
      ["setFilter", "particelle-selected-outline", ["in", ["get", "id"], ["literal", []]]],
    ]);
    expect(map.easeTo).toHaveBeenCalledTimes(2);

    const getLayer = map.getLayer.bind(map);
    vi.spyOn(map, "getLayer").mockImplementation((id: string) => {
      calls.push(["getLayer", id]);
      return getLayer(id);
    });
    for (const id of ["distretti-outline", "particelle-fill", "dui-2026-outline", "delivery-points-without-meter"]) {
      map.layers.delete(id);
    }
    view.rerender(
      <MapContainer
        {...props}
        selectedIds={["parcel-3"]}
        filters={{ num_distretto: "07" }}
        mapLayers={{ showDistretti: true, showDui2026: true }}
      />,
    );
    expect(takeCalls()).toEqual([
      ["getLayer", "distretti-fill"],
      ["setLayoutProperty", "distretti-fill", "visibility", "none"],
      ["setPaintProperty", "distretti-fill", "fill-color", "#1D4E35"],
      ["setPaintProperty", "distretti-fill", "fill-opacity", 0.3],
      ["getLayer", "distretti-outline"],
      ["getLayer", "particelle-fill"],
      ["getLayer", "particelle-outline"],
      ["setLayerZoomRange", "particelle-outline", 14, 24],
      ["setLayoutProperty", "particelle-outline", "visibility", "visible"],
      ["setPaintProperty", "particelle-outline", "line-color", ["case", INCOMPLETE, "#C4008E", "#4F46E5"]],
      ["setPaintProperty", "particelle-outline", "line-opacity", 0.43],
      ["getLayer", "particelle-hitbox"],
      ["setLayerZoomRange", "particelle-hitbox", 13, 24],
      ["setLayoutProperty", "particelle-hitbox", "visibility", "visible"],
      ["getLayer", "irrigation-canals-line"],
      ["setLayoutProperty", "irrigation-canals-line", "visibility", "visible"],
      ["getLayer", "dui-2026-fill"],
      ["setLayoutProperty", "dui-2026-fill", "visibility", "visible"],
      ["getLayer", "dui-2026-outline"],
      ["getLayer", "delivery-points-with-meter"],
      ["setLayoutProperty", "delivery-points-with-meter", "visibility", "visible"],
      ["getLayer", "delivery-points-without-meter"],
      ["getLayer", "distretti-fill"],
      ["setFilter", "distretti-fill", ["==", ["get", "num_distretto"], "07"]],
      ["setFilter", "distretti-outline", ["==", ["get", "num_distretto"], "07"]],
      ["getLayer", "particelle-fill"],
      ["getLayer", "delivery-points-with-meter"],
      ["setFilter", "delivery-points-with-meter", ["all", ["==", ["get", "distretto_code"], "07"], ["any", ["==", ["get", "has_meter"], true], ["==", ["get", "has_meter"], 1], ["==", ["get", "has_meter"], "true"]]]],
      ["getLayer", "delivery-points-without-meter"],
      ["getLayer", "irrigation-canals-line"],
      ["setFilter", "irrigation-canals-line", ["==", ["get", "distretto_code"], "07"]],
      ["getLayer", "particelle-selected-outline"],
      ["setLayoutProperty", "particelle-selected-outline", "visibility", "visible"],
      ["setFilter", "particelle-selected-outline", ["in", ["get", "id"], ["literal", ["parcel-3"]]]],
    ]);

    map.layers.clear();
    view.rerender(
      <MapContainer
        {...props}
        selectedIds={[]}
        filters={{}}
        mapLayers={{ showDistretti: true, particelleQuickFilter: "ruolo" }}
      />,
    );
    expect(takeCalls()).toEqual([
      ["getLayer", "distretti-fill"],
      ["getLayer", "distretti-outline"],
      ["getLayer", "particelle-fill"],
      ["getLayer", "particelle-outline"],
      ["getLayer", "particelle-hitbox"],
      ["getLayer", "irrigation-canals-line"],
      ["getLayer", "dui-2026-fill"],
      ["getLayer", "dui-2026-outline"],
      ["getLayer", "delivery-points-with-meter"],
      ["getLayer", "delivery-points-without-meter"],
      ["getLayer", "distretti-fill"],
      ["getLayer", "particelle-fill"],
      ["getLayer", "delivery-points-with-meter"],
      ["getLayer", "delivery-points-without-meter"],
      ["getLayer", "irrigation-canals-line"],
      ["getLayer", "particelle-selected-outline"],
    ]);
    expect(map.easeTo).toHaveBeenCalledTimes(3);
  });

  test.each([
    { name: "null map distretto falls back to the filter", distretto: null, num: "07", selectedIds: ["p-1"], expected: ["==", ["get", "num_distretto"], "07"], literal: ["p-1"] },
    { name: "map distretto wins over the filter", distretto: "03", num: "07", selectedIds: [], expected: ["==", ["get", "num_distretto"], "03"], literal: [] },
    { name: "empty map distretto does not fall back", distretto: "", num: "07", selectedIds: [], expected: null, literal: [] },
    { name: "empty filter distretto clears the filter", distretto: undefined, num: "", selectedIds: ["p-1", "p-2"], expected: null, literal: ["p-1", "p-2"] },
    { name: "missing distretto clears the filter", distretto: undefined, num: undefined, selectedIds: [], expected: null, literal: [] },
  ])("applies the distretto and selection filters: $name", async ({ distretto, num, selectedIds, expected, literal }) => {
    const props = { token: "token", onGeometryDrawn: vi.fn(), onSelectionCleared: vi.fn(), drawSignal: 0, clearSignal: 0 };
    const mapLayers = distretto === undefined ? undefined : { distretto };
    const filters = num === undefined ? {} : { num_distretto: num };
    render(<MapContainer {...props} selectedIds={selectedIds} filters={filters} mapLayers={mapLayers} />);
    const map = mocks.lastMap!;
    const filterCalls: unknown[][] = [];
    vi.spyOn(map, "setFilter").mockImplementation((...args: unknown[]) => { filterCalls.push(args); });

    await act(async () => { await map.emit("load"); });

    const byLayer = (id: string) => filterCalls.filter(([layerId]) => layerId === id).map(([, filter]) => filter);
    expect(byLayer("distretti-fill")).toEqual([expected]);
    expect(byLayer("distretti-outline")).toEqual([expected]);
    expect(byLayer("particelle-selected-outline")).toEqual([["in", ["get", "id"], ["literal", literal]]]);
    expect(filterCalls.map(([layerId]) => layerId).slice(0, 2)).toEqual(["distretti-fill", "distretti-outline"]);
  });

  test("maps basemap and overlay visibility flags to layout visibility values", async () => {
    const props = { token: "token", onGeometryDrawn: vi.fn(), onSelectionCleared: vi.fn(), drawSignal: 0, clearSignal: 0, selectedIds: [], filters: {} };
    const polygon: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: [[[8, 39], [9, 39], [9, 40], [8, 39]]] },
      }],
    };
    const overlays = [
      { layer_key: "all-on", name: "All on", geojson: polygon },
      { layer_key: "hidden", name: "Hidden", visible: false, geojson: polygon },
      { layer_key: "no-fill", name: "No fill", visible: true, showFill: false, geojson: polygon },
      { layer_key: "no-centroids", name: "No centroids", showCentroids: false, geojson: polygon },
    ];
    const view = render(<MapContainer {...props} basemap="osm" overlayLayers={overlays} />);
    const map = mocks.lastMap!;
    map.layers.add("osm-tiles");
    map.layers.add("satellite-tiles");
    const calls: unknown[][] = [];
    vi.spyOn(map, "setLayoutProperty").mockImplementation((...args: unknown[]) => {
      if (args[1] === "visibility" && /^(osm|satellite|google-satellite)-tiles$|^overlay-/.test(String(args[0]))) {
        calls.push(args);
      }
    });
    const takeCalls = () => calls.splice(0, calls.length);

    await act(async () => { await map.emit("load"); });
    expect(takeCalls()).toEqual([
      ["osm-tiles", "visibility", "visible"],
      ["satellite-tiles", "visibility", "none"],
      ["overlay-all-on-fill", "visibility", "visible"],
      ["overlay-all-on-outline", "visibility", "visible"],
      ["overlay-all-on-centroid", "visibility", "visible"],
      ["overlay-hidden-fill", "visibility", "none"],
      ["overlay-hidden-outline", "visibility", "none"],
      ["overlay-hidden-centroid", "visibility", "none"],
      ["overlay-no-fill-fill", "visibility", "none"],
      ["overlay-no-fill-outline", "visibility", "visible"],
      ["overlay-no-fill-centroid", "visibility", "visible"],
      ["overlay-no-centroids-fill", "visibility", "visible"],
      ["overlay-no-centroids-outline", "visibility", "visible"],
      ["overlay-no-centroids-centroid", "visibility", "none"],
    ]);

    view.rerender(<MapContainer {...props} basemap="satellite" overlayLayers={overlays} />);
    expect(takeCalls()).toEqual([
      ["osm-tiles", "visibility", "none"],
      ["satellite-tiles", "visibility", "visible"],
    ]);

    view.rerender(<MapContainer {...props} basemap="google_satellite" overlayLayers={overlays} />);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(takeCalls()).toEqual([
      ["osm-tiles", "visibility", "visible"],
      ["satellite-tiles", "visibility", "none"],
    ]);

    map.layers.add("google-satellite-tiles");
    view.rerender(<MapContainer {...props} basemap="satellite" overlayLayers={overlays} />);
    expect(takeCalls()).toEqual([
      ["osm-tiles", "visibility", "none"],
      ["satellite-tiles", "visibility", "visible"],
      ["google-satellite-tiles", "visibility", "none"],
    ]);
    view.rerender(<MapContainer {...props} basemap="google_satellite" overlayLayers={overlays} />);
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(takeCalls()).toEqual([
      ["osm-tiles", "visibility", "none"],
      ["satellite-tiles", "visibility", "none"],
      ["google-satellite-tiles", "visibility", "visible"],
    ]);
  });

  test("renders WebGL2, constructor and restored GPU failures", async () => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => null,
    });
    const unavailable = render(
      <MapContainer token="token" onGeometryDrawn={vi.fn()} onSelectionCleared={vi.fn()} selectedIds={[]} filters={{}} drawSignal={0} clearSignal={0} />,
    );
    expect(await waitFor(() => screen.getByText(/richiede WebGL2 attivo/))).toBeInTheDocument();
    unavailable.unmount();

    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => ({}),
    });
    mocks.constructorError = new Error("constructor offline");
    const failed = render(
      <MapContainer token="token" onGeometryDrawn={vi.fn()} onSelectionCleared={vi.fn()} selectedIds={[]} filters={{}} drawSignal={0} clearSignal={0} />,
    );
    expect(await waitFor(() => screen.getByText("constructor offline"))).toBeInTheDocument();
    failed.unmount();

    mocks.constructorError = null;
    render(
      <MapContainer token="token" onGeometryDrawn={vi.fn()} onSelectionCleared={vi.fn()} selectedIds={[]} filters={{}} drawSignal={0} clearSignal={0} />,
    );
    const map = mocks.lastMap!;
    await act(async () => { await map.emit("error", { error: new Error("source failure") }); });
    expect(screen.queryByText("source failure")).not.toBeInTheDocument();
    await act(async () => { await map.emit("error", { error: new GPUInitializationError({}, null) }); });
    expect(await waitFor(() => screen.getByText("map GPU lost"))).toBeInTheDocument();
  });

  test("ignores map clicks without a token", async () => {
    render(
      <MapContainer token={null} onGeometryDrawn={vi.fn()} onSelectionCleared={vi.fn()} selectedIds={[]} filters={{}} drawSignal={1} clearSignal={0} />,
    );
    const map = mocks.lastMap!;
    await act(async () => { await map.emit("load"); });
    expect(map.getLayer("particelle-fill")).not.toBeNull();
    await act(async () => { await map.emit("click", { point: { x: 0, y: 0 } }); });
    expect(map.queryRenderedFeatures()).toEqual([]);
  });

  test("publishes the map lifecycle and translates Terra Draw events", async () => {
    const onMapReady = vi.fn();
    const onGeometryDrawn = vi.fn();
    const onSelectionCleared = vi.fn();
    const view = render(
      <MapContainer
        token="token"
        onGeometryDrawn={onGeometryDrawn}
        onSelectionCleared={onSelectionCleared}
        onMapReady={onMapReady}
        selectedIds={[]}
        filters={{}}
        drawSignal={0}
        clearSignal={0}
      />,
    );

    await waitFor(() => expect(mocks.lastMap).not.toBeNull());
    expect(onMapReady).toHaveBeenCalledWith(mocks.lastMap);
    await act(async () => {
      await mocks.lastMap?.emit("load");
    });
    await waitFor(() => expect(mocks.lastDraw).not.toBeNull());
    expect(mocks.lastDraw?.start).toHaveBeenCalledOnce();

    const polygon: GeoJSON.Feature<GeoJSON.Polygon> = {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [[[8.5, 39.8], [8.6, 39.8], [8.5, 39.9], [8.5, 39.8]]],
      },
    };
    mocks.lastDraw?.features.set("polygon-1", polygon);
    act(() => mocks.lastDraw?.emit("finish", "polygon-1", { mode: "polygon", action: "draw" }));
    expect(onGeometryDrawn).toHaveBeenLastCalledWith(polygon.geometry);
    expect(mocks.lastDraw?.setMode).toHaveBeenCalledWith("select");
    expect(mocks.lastDraw?.selectFeature).toHaveBeenCalledWith("polygon-1");

    act(() => mocks.lastDraw?.emit("change", ["polygon-1"], "update"));
    expect(onGeometryDrawn).toHaveBeenCalledTimes(2);
    act(() => mocks.lastDraw?.emit("change", ["polygon-1"], "create"));
    expect(onGeometryDrawn).toHaveBeenCalledTimes(2);
    act(() => mocks.lastDraw?.emit("change", ["polygon-1"], "delete"));
    expect(onSelectionCleared).toHaveBeenCalledOnce();
    act(() => mocks.lastDraw?.emit("finish", "missing", { mode: "polygon", action: "draw" }));
    expect(onGeometryDrawn).toHaveBeenCalledTimes(2);

    view.rerender(
      <MapContainer
        token="token"
        onGeometryDrawn={onGeometryDrawn}
        onSelectionCleared={onSelectionCleared}
        onMapReady={onMapReady}
        selectedIds={[]}
        filters={{}}
        drawSignal={1}
        clearSignal={1}
      />,
    );
    expect(mocks.lastDraw?.setMode).toHaveBeenCalledWith("polygon");
    expect(mocks.lastDraw?.clear).toHaveBeenCalledOnce();

    view.unmount();
    expect(mocks.lastDraw?.stop).toHaveBeenCalledOnce();
    expect(onMapReady).toHaveBeenLastCalledWith(null);
    act(() => mocks.lastDraw?.emit("change", ["polygon-1"], "delete"));
    expect(onSelectionCleared).toHaveBeenCalledOnce();
  });

  test("dispatches WhiteCompany point overlays without fetching a particella popup", async () => {
    const onOverlayFeatureClick = vi.fn();
    const onParticellaClick = vi.fn();
    const onDeliveryPointClick = vi.fn();

    render(
      <MapContainer
        token="token"
        onGeometryDrawn={vi.fn()}
        onSelectionCleared={vi.fn()}
        onParticellaClick={onParticellaClick}
        onDeliveryPointClick={onDeliveryPointClick}
        onOverlayFeatureClick={onOverlayFeatureClick}
        selectedIds={[]}
        filters={{}}
        overlayLayers={[]}
        drawSignal={0}
        clearSignal={0}
      />,
    );

    expect(mocks.lastMap).not.toBeNull();
    const map = mocks.lastMap!;

    await act(async () => {
      await map.emit("load");
    });

    await waitFor(() => {
      expect(map.handlers.get("click")?.length).toBe(1);
    });

    map.renderedFeatures = [
      {
        id: "report-1",
        layer: { id: "overlay-whitecompany-reports-centroid" },
        geometry: { type: "Point", coordinates: [8.6, 39.9] },
        properties: {
          id: "report-1",
          report_number: "REP-WHITE-1",
          __overlayLayerKey: "whitecompany-reports",
          __overlayName: "Segnalazioni WhiteCompany",
          __overlayFeatureClickMode: "overlay",
        },
      },
    ];

    await act(async () => {
      await map.emit("click", { point: { x: 10, y: 12 }, lngLat: { lng: 8.6, lat: 39.9 } });
    });

    expect(onParticellaClick).toHaveBeenCalledWith(null);
    expect(onDeliveryPointClick).toHaveBeenCalledWith(null);
    expect(onOverlayFeatureClick).toHaveBeenCalledWith({
      layer_key: "whitecompany-reports",
      layer_name: "Segnalazioni WhiteCompany",
      properties: expect.objectContaining({
        id: "report-1",
        report_number: "REP-WHITE-1",
        __overlayFeatureClickMode: "overlay",
      }),
      geometry: { type: "Point", coordinates: [8.6, 39.9] },
    });
  });

});
