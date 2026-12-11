import { describe, expect, test, vi } from "vitest";

import {
  buildParcelTilePreview,
  createStaleTileRefresher,
  PARCEL_CLICK_LAYER,
  STALE_TILE_REFRESH_MS,
} from "@/components/catasto/gis/map-interaction";

describe("map interaction helpers", () => {
  test("refreshes after five minutes on the parcel hitbox layer", () => {
    expect(STALE_TILE_REFRESH_MS).toBe(300_000);
    expect(PARCEL_CLICK_LAYER).toBe("particelle-hitbox");
  });

  test("refreshes only when the tiles are stale", () => {
    let now = 0;
    const refresh = vi.fn();
    const refreshIfStale = createStaleTileRefresher(refresh, 100, () => now);
    now = 99;
    refreshIfStale();
    expect(refresh).not.toHaveBeenCalled();
    now = 100;
    refreshIfStale();
    refreshIfStale();
    expect(refresh).toHaveBeenCalledTimes(1);
    now = 250;
    refreshIfStale();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  test("uses the real clock by default", () => {
    const refresh = vi.fn();
    createStaleTileRefresher(refresh)();
    expect(refresh).not.toHaveBeenCalled();
  });

  test("builds a provisional card from the tile properties", () => {
    expect(buildParcelTilePreview("p1", {
      cfm: " A357-1-10 ",
      cod_comune_capacitas: "165",
      cod_comune_istat: 95038,
      codice_catastale: "A357",
      foglio: 1,
      particella: "10",
      subalterno: "",
      superficie_mq: "1250.5",
      superficie_grafica_mq: "abc",
      num_distretto: "08",
      ha_ruolo: true,
      ha_ruolo_inferito: "true",
    })).toEqual({
      id: "p1",
      cfm: "A357-1-10",
      cod_comune_capacitas: 165,
      cod_comune_istat: 95038,
      codice_catastale: "A357",
      foglio: "1",
      particella: "10",
      subalterno: null,
      superficie_mq: 1250.5,
      superficie_grafica_mq: null,
      num_distretto: "08",
      is_current: true,
      suppressed: false,
      missing_fields: [],
      n_anomalie_aperte: 0,
      ha_ruolo: true,
      ha_ruolo_inferito: false,
      anomalie_aperte: [],
      is_preview: true,
    });
  });

  test("handles tiles without properties", () => {
    expect(buildParcelTilePreview("p2", null)).toMatchObject({
      id: "p2",
      cfm: null,
      foglio: null,
      superficie_mq: null,
      ha_ruolo: false,
      is_preview: true,
    });
  });
});
