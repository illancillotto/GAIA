import type { Map as MapLibreMap } from "maplibre-gl";
import { describe, expect, test, vi } from "vitest";

import {
  GAIA_VECTOR_SOURCES,
  setGaiaVectorTiles,
  updateRuoloOverviewLayer,
} from "@/components/catasto/gis/gaia-vector-sources";

describe("sorgenti vettoriali GAIA", () => {
  test("aggiorna la revisione delle sole sorgenti presenti", () => {
    const setTiles = vi.fn();
    const map = {
      getSource: (id: string) => (id === "ruolo-overview-source" ? { setTiles } : undefined),
    } as unknown as MapLibreMap;

    setGaiaVectorTiles(map, "r 2");

    expect(setTiles).toHaveBeenCalledExactlyOnceWith([
      `${window.location.origin}/tiles/cat_particelle_ruolo_overview/{z}/{x}/{y}?v=r%202`,
    ]);
    expect(GAIA_VECTOR_SOURCES.find((source) => source.id === "ruolo-overview-source")).toMatchObject({
      minzoom: 8,
      maxzoom: 12,
    });
  });

  test("le aree a ruolo restano ferme finché il layer non esiste", () => {
    const setLayoutProperty = vi.fn();
    const map = { getLayer: () => undefined, setLayoutProperty } as unknown as MapLibreMap;

    updateRuoloOverviewLayer(map, { visible: true, opacity: 0.2, filter: null });

    expect(setLayoutProperty).not.toHaveBeenCalled();
  });

  test("l'opacità delle aree non scende sotto 0,5 per restare leggibile da lontano", () => {
    const setPaintProperty = vi.fn();
    const map = {
      getLayer: () => ({ id: "ruolo-overview-fill" }),
      setLayoutProperty: vi.fn(),
      setPaintProperty,
      setFilter: vi.fn(),
    } as unknown as MapLibreMap;

    updateRuoloOverviewLayer(map, { visible: false, opacity: 0.2, filter: null });
    updateRuoloOverviewLayer(map, { visible: true, opacity: 0.8, filter: null });

    expect(setPaintProperty.mock.calls.map((call) => call[2])).toEqual([0.5, 0.8]);
  });
});
