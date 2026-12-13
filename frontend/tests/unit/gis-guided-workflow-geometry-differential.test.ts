import { describe, expect, test } from "vitest";

import { geometryFromCoordinates } from "@/app/gis/catalogo/guided-workflow";
import type { GisCatalogLayer, GisCatalogLayerFeature } from "@/types/gis";

// Frozen copy of geometryFromCoordinates (and its parsing/type helpers) as of
// 75071b3a: the differential below compares the runtime against it.
function referenceCoordinatePairs(value: string): number[][] | null {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const pairs = lines.map((line) =>
    line
      .split(/[;,\s]+/)
      .filter(Boolean)
      .map(Number),
  );
  if (
    pairs.some(
      (pair) =>
        pair.length !== 2 ||
        pair.some((coordinate) => !Number.isFinite(coordinate)),
    )
  )
    return null;
  return pairs;
}

function referenceGeometryFromCoordinates(
  value: string,
  layer: GisCatalogLayer,
  selectedFeature?: GisCatalogLayerFeature | null,
): Record<string, unknown> | null {
  const pairs = referenceCoordinatePairs(value);
  if (!pairs?.length) return null;
  const type = String(
    selectedFeature?.geometry?.type ?? layer.geometry_type ?? "Point",
  ).toUpperCase();
  let geometry: {
    type: string;
    coordinates: number[] | number[][] | number[][][];
  };
  if (type.includes("POINT")) {
    if (pairs.length !== 1) return null;
    geometry = { type: "Point", coordinates: pairs[0] };
  } else if (type.includes("POLYGON")) {
    if (pairs.length < 3) return null;
    const ring = [...pairs];
    const last = ring[ring.length - 1];
    if (ring[0][0] !== last[0] || ring[0][1] !== last[1])
      ring.push([...ring[0]]);
    geometry = { type: "Polygon", coordinates: [ring] };
  } else {
    if (pairs.length < 2) return null;
    geometry = { type: "LineString", coordinates: pairs };
  }
  if (type.startsWith("MULTI")) {
    return {
      type: `Multi${geometry.type}`,
      coordinates: [geometry.coordinates],
    };
  }
  return geometry;
}

const layer = {
  id: "layer-1",
  workspace: "rete",
  name: "condotte",
  title: "Condotte",
  domain_module: "network",
  source_type: "postgis",
  official_source: "network",
  geometry_type: "LINESTRING",
  feature_id_column: "id",
  metadata: {},
  is_active: true,
  effective_access_level: "editor",
  can_view: true,
  can_annotate: true,
  can_edit: true,
  can_approve: false,
  can_manage: false,
  created_at: "2026-08-25T08:00:00Z",
  updated_at: "2026-08-25T08:00:00Z",
} satisfies GisCatalogLayer;

const geometryTypes = [
  null,
  undefined,
  "",
  "Point",
  "POINT",
  "point",
  "MultiPoint",
  "MULTIPOINT",
  "LineString",
  "LINESTRING",
  "MultiLineString",
  "multilinestring",
  "Polygon",
  "POLYGON",
  "MultiPolygon",
  "MULTIPOLYGON",
  "Geometry",
  "GEOMETRYCOLLECTION",
  "MULTI",
  "POINTPOLYGON",
  "POLYGONPOINT",
  "MULTICURVE",
  "pointz",
  "Polygon Z",
];

const coordinateTokens = [
  "0",
  "-0",
  "1",
  "2",
  "8.4",
  "39.9",
  "-12.5",
  "1e3",
  "0x10",
  " ",
  "",
  "x",
  "NaN",
  "Infinity",
  "-Infinity",
  "1,5",
];
const separators = [",", ";", " ", ", ", "\t", ";;", " , ", ""];
const lineBreaks = ["\n", "\r\n", "\n\n", "\n  \n"];

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, values: readonly T[]): T {
  return values[Math.floor(random() * values.length)];
}

function generatedLine(random: () => number, previous: string[]): string {
  const roll = random();
  if (roll < 0.15 && previous.length > 0) return previous[0];
  if (roll < 0.25) return pick(random, coordinateTokens);
  if (roll < 0.3)
    return [1, 2, 3].map(() => pick(random, coordinateTokens)).join(",");
  const smallValue = () => String(Math.floor(random() * 4));
  const x = random() < 0.8 ? smallValue() : pick(random, coordinateTokens);
  const y = random() < 0.8 ? smallValue() : pick(random, coordinateTokens);
  return `${x}${pick(random, separators)}${y}`;
}

function generatedCoordinates(random: () => number): string {
  const count = Math.floor(random() * 7);
  const lines: string[] = [];
  for (let index = 0; index < count; index += 1) {
    lines.push(generatedLine(random, lines));
  }
  const body = lines
    .map((line, index) =>
      index === 0 ? line : `${pick(random, lineBreaks)}${line}`,
    )
    .join("");
  return random() < 0.2 ? `  ${body}\n` : body;
}

function generatedFeature(
  random: () => number,
): GisCatalogLayerFeature | null | undefined {
  const roll = random();
  if (roll < 0.4) return undefined;
  if (roll < 0.5) return null;
  if (roll < 0.6)
    return { feature_id: "1", label: "1", attributes: {}, geometry: null };
  return {
    feature_id: "1",
    label: "1",
    attributes: {},
    geometry: { type: pick(random, geometryTypes), coordinates: [] },
  } as unknown as GisCatalogLayerFeature;
}

describe("geometryFromCoordinates differential", () => {
  test("matches the frozen reference on generated inputs", () => {
    const random = createRandom(472);
    const outcomes = new Map<string, number>();
    for (let iteration = 0; iteration < 20000; iteration += 1) {
      const value = generatedCoordinates(random);
      const generatedLayer = {
        ...layer,
        geometry_type: pick(random, geometryTypes),
      } as GisCatalogLayer;
      const feature = generatedFeature(random);
      const expected = referenceGeometryFromCoordinates(
        value,
        generatedLayer,
        feature,
      );
      const actual = geometryFromCoordinates(value, generatedLayer, feature);
      expect(actual, JSON.stringify({ value, generatedLayer, feature })).toStrictEqual(
        expected,
      );
      if (actual) expect(Object.keys(actual)).toEqual(["type", "coordinates"]);
      const outcome = expected === null ? "null" : String(expected.type);
      outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
    }
    for (const outcome of [
      "null",
      "Point",
      "MultiPoint",
      "LineString",
      "MultiLineString",
      "Polygon",
      "MultiPolygon",
    ]) {
      expect(outcomes.get(outcome) ?? 0, outcome).toBeGreaterThan(50);
    }
  });

  test("does not alias the parsed pairs between ring and closing vertex", () => {
    const polygonLayer = { ...layer, geometry_type: "POLYGON" };
    const geometry = geometryFromCoordinates("1,2\n3,4\n5,6", polygonLayer) as {
      coordinates: number[][][];
    };
    const [ring] = geometry.coordinates;
    expect(ring).toEqual([[1, 2], [3, 4], [5, 6], [1, 2]]);
    expect(ring[3]).not.toBe(ring[0]);
  });
});
