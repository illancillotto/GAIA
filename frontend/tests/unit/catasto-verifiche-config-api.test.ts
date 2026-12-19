import { afterEach, describe, expect, test, vi } from "vitest";

import { ApiError } from "@/lib/api";
import {
  conflictingVerifica,
  getVerificaDettaglio,
  getVerificheElenco,
  getVerificheLayer,
  getVerificheOperatori,
  getVerificheRiepilogo,
  saveVerifica,
  verificaQuery,
} from "@/lib/api/catasto-verifiche";
import {
  COLORI_STORAGE_KEY,
  STATI,
  STATO_STYLES,
  buildVerificaOverlayLayers,
  defaultColors,
  formatEuro,
  formatRiferimento,
  readColors,
  writeColors,
} from "@/components/catasto/gis/verifica/verifica-config";
import type { VerificaFiltri, VerificaLayerData, VerificaSalvataggio } from "@/types/verifiche";

const FILTRI: VerificaFiltri = {
  distretto: "8",
  comune: "",
  foglio: " 12 ",
  particella: "",
  anno: 2025,
  stato: "",
  assegnataria_id: "",
  accorpamenti: false,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("client della verifica territoriale", () => {
  test("costruisce le query senza filtri vuoti", () => {
    expect(verificaQuery(FILTRI)).toBe("?distretto=8&foglio=12&anno=2025");
    expect(verificaQuery({ ...FILTRI, stato: "verificata", assegnataria_id: "3" }, { bbox: "1,2,3,4" })).toBe(
      "?distretto=8&foglio=12&anno=2025&stato=verificata&assegnataria_id=3&bbox=1%2C2%2C3%2C4",
    );
    expect(verificaQuery({ ...FILTRI, accorpamenti: true })).toBe("?distretto=8&foglio=12&anno=2025&accorpamenti=true");
  });

  test("chiama gli endpoint con il token", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse({ ok: true })));
    vi.stubGlobal("fetch", fetchMock);
    await getVerificheRiepilogo("tok", FILTRI);
    await getVerificheElenco("tok", FILTRI, 2);
    await getVerificheLayer("tok", FILTRI, null);
    await getVerificheOperatori("tok");
    await getVerificaDettaglio("tok", "p1", 2024);
    await saveVerifica("tok", "p1", { expected_version: 0 } as VerificaSalvataggio);
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls[0]).toContain("/catasto/verifiche/riepilogo?distretto=8");
    expect(urls[1]).toContain("page=2&page_size=25");
    expect(urls[2]).not.toContain("bbox");
    expect(urls[3]).toContain("/catasto/verifiche/operatori");
    expect(urls[4]).toContain("/catasto/verifiche/particelle/p1?anno=2024");
    expect(fetchMock.mock.calls[5][1]).toMatchObject({ method: "PUT" });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer tok");
  });

  test("riconosce il conflitto e restituisce la verifica salvata da altri", () => {
    const current = { id: "v", version: 3 };
    expect(conflictingVerifica(new ApiError("x", { message: "m", verifica: current }, 409))).toEqual(current);
    expect(conflictingVerifica(new ApiError("x", { message: "m" }, 409))).toBeNull();
    expect(conflictingVerifica(new ApiError("x", undefined, 409))).toBeNull();
    expect(conflictingVerifica(new ApiError("x", undefined, 422))).toBeUndefined();
    expect(conflictingVerifica(new Error("rete"))).toBeUndefined();
  });
});

describe("colori e layer della verifica", () => {
  const layer: VerificaLayerData = {
    type: "FeatureCollection",
    truncated: false,
    limit: 4000,
    features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { id: "a", stato: "da_verificare", registrata: false } },
      { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { id: "b", stato: "verificata", registrata: true } },
      { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { id: "c", stato: "verificata", registrata: true } },
    ],
  };

  test("un layer per stato, con il colore dello stato e il clic sulla particella", () => {
    const colors = { ...defaultColors(), verificata: "#000000" };
    const layers = buildVerificaOverlayLayers(layer, colors);
    expect(layers.map((item) => item.layer_key)).toEqual(["verifica-territoriale-da_verificare", "verifica-territoriale-verificata"]);
    expect(layers[0].color).toBe(STATO_STYLES.da_verificare.color);
    expect(layers[0].color).toBe("#dc2626");
    expect(layers[1].color).toBe("#000000");
    expect(layers[1].geojson?.features.map((feature) => feature.properties?.id)).toEqual(["b", "c"]);
    expect(layers.every((item) => item.featureClickMode === "particella")).toBe(true);
    expect(buildVerificaOverlayLayers(null, colors)).toEqual([]);
  });

  test("ogni stato ha colore, simbolo e bordo propri", () => {
    expect(new Set(STATI.map((stato) => STATO_STYLES[stato].color)).size).toBe(STATI.length);
    expect(new Set(STATI.map((stato) => STATO_STYLES[stato].icon)).size).toBe(STATI.length);
    expect(new Set(STATI.map((stato) => STATO_STYLES[stato].outlineWidth)).size).toBe(STATI.length);
    expect(STATO_STYLES.in_lavorazione.color).toBe("#f59e0b");
    expect(STATO_STYLES.verificata.color).toBe("#16a34a");
    expect(STATO_STYLES.attesa_documenti.color).toBe("#2563eb");
    expect(STATO_STYLES.non_verificabile.color).toBe("#6b7280");
  });

  test("i colori personalizzati restano nel browser e i valori non validi sono ignorati", () => {
    expect(readColors()).toEqual(defaultColors());
    writeColors({ ...defaultColors(), verificata: "#123456" });
    expect(readColors().verificata).toBe("#123456");
    window.localStorage.setItem(COLORI_STORAGE_KEY, JSON.stringify({ verificata: "rosso", da_verificare: 3 }));
    expect(readColors()).toEqual(defaultColors());
    window.localStorage.setItem(COLORI_STORAGE_KEY, "{");
    expect(readColors()).toEqual(defaultColors());
  });

  test("archivio del browser non disponibile", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => writeColors(defaultColors())).not.toThrow();
    spy.mockRestore();
  });

  test("testi del riferimento e degli importi", () => {
    expect(formatRiferimento({ comune: "ARBOREA", sezione: "A", foglio: "12", particella: "100", subalterno: "2" })).toBe(
      "ARBOREA Sez.A · Fg.12 Part.100 Sub.2",
    );
    expect(formatRiferimento({ comune: null, sezione: null, foglio: "1", particella: "2", subalterno: null })).toBe(
      "Comune n.d. · Fg.1 Part.2",
    );
    expect(formatEuro(null)).toBe("dato mancante");
    expect(formatEuro(12.5)).toContain("12,50");
  });
});
