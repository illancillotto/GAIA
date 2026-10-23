import { describe, expect, test } from "vitest";

import {
  deliveryPointResults,
  districtResults,
  geometryBbox,
  isInGaiaComprensorio,
  municipalityResults,
  parcelResults,
} from "@/components/catasto/gis/territorio-unified-search";

describe("territorio unified search helpers", () => {
  test("computes bboxes for geometries and rejects missing coordinates", () => {
    expect(geometryBbox({ type: "Polygon", coordinates: [[[8.5, 39.8], [8.7, 40], [8.5, 39.8]]] })).toEqual([8.5, 39.8, 8.7, 40]);
    expect(geometryBbox({ type: "GeometryCollection", geometries: [
      { type: "Point", coordinates: [8.6, 39.9] },
      { type: "Point", coordinates: [8.8, 40.1] },
    ] })).toEqual([8.6, 39.9, 8.8, 40.1]);
    expect(geometryBbox({ type: "GeometryCollection", geometries: [] })).toBeNull();
    expect(geometryBbox(null)).toBeNull();
    expect(geometryBbox({ type: "LineString", coordinates: [] })).toBeNull();
    expect(geometryBbox({ type: "LineString", coordinates: [null] as never })).toBeNull();
  });

  test("maps parcels and verifies comprensorio bounds", () => {
    const response = {
      results: [
        { id: "p1", nome_comune: "Arborea", codice_catastale: "A357", foglio: "14", particella: "82", utenza_denominazione: "Azienda" },
        { id: "p2", codice_catastale: "H501", foglio: null, particella: null, utenza_cf: "RSS" },
        { id: "p3" },
      ],
      geojson: { type: "FeatureCollection", features: [
        { type: "Feature", properties: { id: "p1" }, geometry: { type: "Point", coordinates: [8.6, 39.9] } },
        { type: "Feature", properties: null, geometry: { type: "Point", coordinates: [8.6, 39.9] } },
      ] },
    } as never;
    const results = parcelResults(response);
    expect(results.map((item) => item.source)).toEqual(["GAIA Catasto", "GAIA Catasto", "GAIA Catasto"]);
    expect(results[0]).toMatchObject({ label: "Arborea - Fg. 14, Part. 82", detail: "Azienda" });
    expect(results[1].detail).toBe("RSS");
    expect(results[2].detail).toBe("Particella catastale GAIA");
    expect(isInGaiaComprensorio(results[0])).toBe(true);
    expect(isInGaiaComprensorio({ ...results[0], bbox: undefined, center: [12.5, 41.9] })).toBe(false);
    expect(isInGaiaComprensorio({ ...results[0], bbox: undefined })).toBe(false);
    for (const bbox of [[7, 39.8, 8, 39.9], [9, 39.8, 10, 39.9], [8.5, 38, 8.6, 39], [8.5, 41, 8.6, 42]] as const) {
      expect(isInGaiaComprensorio({ ...results[0], bbox: [...bbox] })).toBe(false);
    }
    expect(parcelResults({ results: [{ id: "p4" }] } as never)[0].feature).toBeUndefined();
  });

  test("filters districts, municipalities and delivery points with source badges", () => {
    const districts = districtResults([
      { id: "d1", num_distretto: "12", nome_distretto: "Arborea" },
      { id: "d2", num_distretto: "4", nome_distretto: null },
    ] as never, "arbo");
    expect(districts[0]).toMatchObject({ kind: "distretto", source: "GAIA Distretti" });
    expect(districtResults([{ id: "d2", num_distretto: "4", nome_distretto: null }] as never, "4")[0].detail).toBe("Distretto irriguo GAIA");

    const municipalities = municipalityResults({ type: "FeatureCollection", features: [
      { type: "Feature", id: "c1", properties: { NOME_COMUNE: "Arborea" }, geometry: { type: "Polygon", coordinates: [[[8.5, 39.8], [8.7, 39.8], [8.5, 39.8]]] } },
      { type: "Feature", properties: { nome: "Oristano" }, geometry: null },
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [8.6, 39.9] } },
    ] }, "arb");
    expect(municipalities[0]).toMatchObject({ label: "Arborea", source: "RAS SITR" });
    expect(municipalityResults({ type: "FeatureCollection", features: [
      { type: "Feature", properties: { name: "Terralba" }, geometry: { type: "Point", coordinates: [8.6, 39.7] } },
    ] }, "terr")[0].id).toBe("comune:0");
    expect(municipalityResults({ type: "FeatureCollection", features: [
      { type: "Feature", properties: { nome: "Oristano" }, geometry: null },
      { type: "Feature", properties: null, geometry: { type: "Point", coordinates: [8.6, 39.9] } },
      { type: "Feature", properties: { nome: null, name: "  " }, geometry: { type: "Point", coordinates: [8.6, 39.9] } },
    ] }, "ori")).toEqual([]);

    const feature = { type: "Feature", id: "fallback", properties: { id: "dp1", punto_consegna_code: "PDC-10", distretto_code: "12" }, geometry: { type: "Point", coordinates: [8.6, 39.9] } } as GeoJSON.Feature;
    expect(deliveryPointResults([feature, feature], "pdc")).toEqual([
      expect.objectContaining({ label: "PdC PDC-10", detail: "Distretto 12", source: "GAIA PdC" }),
    ]);
    expect(deliveryPointResults([{ ...feature, properties: { id: "dp2", punto_consegna: "A1" } }], "a1")[0].detail).toBe("Punto di consegna GAIA");
    expect(deliveryPointResults([{ ...feature, id: "dp3", properties: { code: "B1" } }], "b1")[0].id).toBe("pdc:dp3");
    expect(deliveryPointResults([{ ...feature, properties: {} }], "x")).toEqual([]);
    expect(deliveryPointResults([{ ...feature, id: undefined, properties: {} }], "x")).toEqual([]);
  });

  test("keeps delivery point matching, dedupe, order and limit stable", () => {
    const point = (properties: GeoJSON.GeoJsonProperties, extra: Partial<GeoJSON.Feature> = {}) => ({
      type: "Feature", properties, geometry: { type: "Point", coordinates: [8.6, 39.9] }, ...extra,
    }) as GeoJSON.Feature;
    const labels = (items: ReturnType<typeof deliveryPointResults>) => items.map((item) => [item.id, item.label, item.detail]);

    expect(labels(deliveryPointResults([
      point({ id: "a", punto_consegna_code: " PDC-1 ", distretto: "Distretto 7" }),
      point({ id: "b", code: "X-2", distretto_code: "07" }),
      point({ id: "a", punto_consegna_code: "PDC-9", distretto_code: "07" }),
      point({ id: "b", code: "X-4", distretto_code: "07" }),
      point({ id: 0, PUNTO_CONSEGNA: "Z-3", DISTRETTO_CODE: "07" }),
    ], "  07 "))).toEqual([["pdc:b", "PdC X-2", "Distretto 07"], ["pdc:a", "PdC PDC-9", "Distretto 07"], ["pdc:0", "PdC Z-3", "Distretto 07"]]);
    expect(labels(deliveryPointResults([point({ id: "c", code: "Pdc-10", distretto_code: "12" })], "pdc-10 12"))).toEqual([["pdc:c", "PdC Pdc-10", "Distretto 12"]]);
    expect(deliveryPointResults([point({ id: "d", code: "Q1" })], "q1 ")).toHaveLength(1);
    expect(deliveryPointResults([point({ id: "d", code: "Q1" })], "null")).toEqual([]);
    expect(deliveryPointResults([point({ id: "e", distretto_code: "12" })], "12")).toEqual([]);
    expect(deliveryPointResults([point({ id: "e", distretto_code: "12" })], "")).toEqual([]);
    expect(deliveryPointResults([point({ id: "f", code: "  ", distretto_code: "12" })], "12")).toEqual([]);
    expect(deliveryPointResults([point({ id: "g", code: "R1" }, { geometry: null })], "r1")).toEqual([]);
    expect(deliveryPointResults([point({ id: "", code: "R1" })], "r1")).toEqual([]);
    expect(deliveryPointResults([point(null, { id: 5 })], "")).toEqual([]);
    expect(deliveryPointResults([point({ id: "h", code: "R1" })], "r2")).toEqual([]);

    const many = Array.from({ length: 10 }, (_, index) => point({ id: `m${index}`, code: `M${index}` }));
    const limited = deliveryPointResults(many, "m");
    expect(limited.map((item) => item.id)).toEqual(["pdc:m0", "pdc:m1", "pdc:m2", "pdc:m3", "pdc:m4", "pdc:m5", "pdc:m6", "pdc:m7"]);
    expect(limited[0]).toEqual({
      id: "pdc:m0", kind: "pdc", label: "PdC M0", detail: "Punto di consegna GAIA", source: "GAIA PdC",
      bbox: [8.6, 39.9, 8.6, 39.9], feature: many[0],
    });
    expect(limited[0].feature).toBe(many[0]);
  });
});
