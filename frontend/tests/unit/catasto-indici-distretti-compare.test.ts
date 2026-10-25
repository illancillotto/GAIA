import { describe, expect, test } from "vitest";

import {
  compareDistrettoRows,
  compareNullableNumber,
  distrettoSortValue,
  filterAndSortDistrettoRows,
  type DistrettoSortKey,
  type DistrettoSortState,
  type DistrettoTableRow,
  type SortDirection,
} from "@/components/catasto/indici/distretti-table";

const SORT_KEYS: DistrettoSortKey[] = [
  "indice",
  "num",
  "nome",
  "haRiferimento",
  "particelle",
  "aRuolo",
  "conAnagrafica",
  "supIrrigata",
  "importoRuolo",
  "importoRuoloManutenzione",
  "importoRuoloIrrigazione",
  "importoRuoloIstituzionale",
];

const DIRECTIONS: SortDirection[] = ["asc", "desc"];

// Frozen copy of the comparator as shipped at 52e9fe2f: the differential oracle.
function legacyCompareDistrettoRows(left: DistrettoTableRow, right: DistrettoTableRow, sort: DistrettoSortState): number {
  let result = 0;
  switch (sort.key) {
    case "indice":
      result = left.indiceLabel.localeCompare(right.indiceLabel, "it", { numeric: true, sensitivity: "base" });
      break;
    case "num": {
      const [lg, ln, ls] = distrettoSortValue(left.num);
      const [rg, rn, rs] = distrettoSortValue(right.num);
      result = lg - rg || ln - rn || ls.localeCompare(rs, "it", { numeric: true, sensitivity: "base" });
      break;
    }
    case "nome":
      result = left.nome.localeCompare(right.nome, "it", { numeric: true, sensitivity: "base" });
      break;
    case "haRiferimento":
      result = compareNullableNumber(left.haRiferimento, right.haRiferimento);
      break;
    case "particelle":
      result = left.particelle - right.particelle;
      break;
    case "aRuolo":
      result = left.aRuolo - right.aRuolo;
      break;
    case "conAnagrafica":
      result = left.conAnagrafica - right.conAnagrafica;
      break;
    case "supIrrigata":
      result = left.supIrrigata - right.supIrrigata;
      break;
    case "importoRuolo":
      result = left.importoRuolo - right.importoRuolo;
      break;
    case "importoRuoloManutenzione":
      result = left.importoRuoloManutenzione - right.importoRuoloManutenzione;
      break;
    case "importoRuoloIrrigazione":
      result = left.importoRuoloIrrigazione - right.importoRuoloIrrigazione;
      break;
    case "importoRuoloIstituzionale":
      result = left.importoRuoloIstituzionale - right.importoRuoloIstituzionale;
      break;
  }
  if (result === 0) {
    const [lg, ln, ls] = distrettoSortValue(left.num);
    const [rg, rn, rs] = distrettoSortValue(right.num);
    result = lg - rg || ln - rn || ls.localeCompare(rs, "it", { numeric: true, sensitivity: "base" });
  }
  return sort.direction === "asc" ? result : -result;
}

// num_distretto shapes are kept raw: "8" and "08" stay distinct inputs, plus the 291/292/293 variants.
const NUMS = ["8", "08", " 8 ", "01", "1", "2", "10", "291", "29a", "292", "29B", "293", "FD1", "fd1", "FD10", "x1", "X1", ""];
const LABELS = ["Alta pressione", "alta pressione", "Àlta pressione", "Canaletta", "", "Indice 10", "Indice 9"];
const NOMI = ["Alpha", "alpha", "Beta", "", "—", "Distretto 2", "Distretto 10", "Èrba"];
const HA: (number | null)[] = [null, 0, -0, 1.5, 10, NaN, -3, null];
const NUMBERS = [0, -0, 1, 1, 2, 10, -1, 0.1 + 0.2, 0.3, NaN, Infinity, -Infinity];

function pick<T>(values: T[], index: number, stride: number): T {
  return values[(index * stride + Math.floor(index / values.length)) % values.length];
}

function buildRow(index: number): DistrettoTableRow {
  return {
    indiceKey: `k${index % 3}`,
    indiceLabel: pick(LABELS, index, 3),
    num: pick(NUMS, index, 5),
    nome: pick(NOMI, index, 7),
    haRiferimento: pick(HA, index, 3),
    particelle: pick(NUMBERS, index, 1),
    aRuolo: pick(NUMBERS, index, 5),
    conAnagrafica: pick(NUMBERS, index, 7),
    supIrrigata: pick(NUMBERS, index, 11),
    importoRuolo: pick(NUMBERS, index, 13),
    importoRuoloManutenzione: pick(NUMBERS, index, 17),
    importoRuoloIrrigazione: pick(NUMBERS, index, 19),
    importoRuoloIstituzionale: pick(NUMBERS, index, 23),
  };
}

const POOL: DistrettoTableRow[] = [
  ...Array.from({ length: 48 }, (_, index) => buildRow(index)),
  // Full ties on every column except num, and exact duplicates, to exercise the tie-break and stability.
  { ...buildRow(0), num: "8" },
  { ...buildRow(0), num: "08" },
  { ...buildRow(0), num: "8" },
];

describe("compareDistrettoRows differential against the 52e9fe2f comparator", () => {
  test.each(SORT_KEYS.flatMap((key) => DIRECTIONS.map((direction) => ({ key, direction }))))(
    "returns the same value for every ordered pair of synthetic rows ($key $direction)",
    (sort) => {
      let mismatches = 0;
      let pairs = 0;
      for (const left of POOL) {
        for (const right of POOL) {
          pairs += 1;
          if (!Object.is(compareDistrettoRows(left, right, sort), legacyCompareDistrettoRows(left, right, sort))) {
            mismatches += 1;
          }
        }
      }
      expect(pairs).toBe(POOL.length * POOL.length);
      expect(mismatches).toBe(0);
    },
  );

  test.each(SORT_KEYS.flatMap((key) => DIRECTIONS.map((direction) => ({ key, direction }))))(
    "sorts the synthetic pool into the same stable order ($key $direction)",
    (sort) => {
      const actual = filterAndSortDistrettoRows(POOL, "__all__", sort);
      const expected = [...POOL].sort((left, right) => legacyCompareDistrettoRows(left, right, sort));
      expect(actual.map((row) => POOL.indexOf(row))).toEqual(expected.map((row) => POOL.indexOf(row)));
    },
  );
});

const BASE: DistrettoTableRow = {
  indiceKey: "alta_pressione",
  indiceLabel: "Alta pressione",
  num: "01",
  nome: "Alpha",
  haRiferimento: 10,
  particelle: 1,
  aRuolo: 1,
  conAnagrafica: 1,
  supIrrigata: 1,
  importoRuolo: 1,
  importoRuoloManutenzione: 1,
  importoRuoloIrrigazione: 1,
  importoRuoloIstituzionale: 1,
};

type Case = {
  name: string;
  key: DistrettoSortKey;
  left: Partial<DistrettoTableRow>;
  right: Partial<DistrettoTableRow>;
  asc: number;
};

const CASES: Case[] = [
  { name: "indice is case and accent insensitive, then ties on num", key: "indice", left: { indiceLabel: "àlta pressione", num: "03" }, right: { num: "02" }, asc: 1 },
  { name: "indice compares numerically", key: "indice", left: { indiceLabel: "Indice 9" }, right: { indiceLabel: "Indice 10" }, asc: -1 },
  { name: "indice empty label sorts first", key: "indice", left: { indiceLabel: "" }, right: {}, asc: -1 },
  { name: "num keeps 8 and 08 as a full tie", key: "num", left: { num: "8" }, right: { num: "08" }, asc: 0 },
  { name: "num orders the 291 alias before 29b", key: "num", left: { num: "291" }, right: { num: "29b" }, asc: -1 },
  { name: "num orders 293 after 292", key: "num", left: { num: "293" }, right: { num: "292" }, asc: 1 },
  { name: "num orders plain digits before FD", key: "num", left: { num: "FD1" }, right: { num: "10" }, asc: 1 },
  { name: "num orders FD before generic codes", key: "num", left: { num: "fd1" }, right: { num: "x1" }, asc: -1 },
  { name: "num orders empty code with generic codes", key: "num", left: { num: "" }, right: { num: "x1" }, asc: -1 },
  { name: "nome compares numerically", key: "nome", left: { nome: "Distretto 10" }, right: { nome: "Distretto 2" }, asc: 1 },
  { name: "nome tie falls back to num", key: "nome", left: { nome: "alpha", num: "02" }, right: { num: "01" }, asc: 1 },
  { name: "haRiferimento null sorts last", key: "haRiferimento", left: { haRiferimento: null }, right: { haRiferimento: 0 }, asc: 1 },
  { name: "haRiferimento both null ties on num", key: "haRiferimento", left: { haRiferimento: null, num: "01" }, right: { haRiferimento: null, num: "02" }, asc: -1 },
  { name: "haRiferimento NaN is not a tie", key: "haRiferimento", left: { haRiferimento: NaN, num: "01" }, right: { num: "02" }, asc: NaN },
  { name: "particelle compares numerically", key: "particelle", left: { particelle: 2 }, right: {}, asc: 1 },
  { name: "aRuolo tie falls back to num", key: "aRuolo", left: { num: "02" }, right: {}, asc: 1 },
  { name: "conAnagrafica NaN is not a tie", key: "conAnagrafica", left: { conAnagrafica: NaN, num: "02" }, right: {}, asc: NaN },
  { name: "supIrrigata compares fractional values", key: "supIrrigata", left: { supIrrigata: 0.5 }, right: {}, asc: -1 },
  { name: "importoRuolo infinity sorts last", key: "importoRuolo", left: { importoRuolo: Infinity }, right: {}, asc: 1 },
  { name: "importoRuoloManutenzione negative zero is a tie", key: "importoRuoloManutenzione", left: { importoRuoloManutenzione: -0, num: "02" }, right: { importoRuoloManutenzione: 0 }, asc: 1 },
  { name: "importoRuoloIrrigazione compares numerically", key: "importoRuoloIrrigazione", left: { importoRuoloIrrigazione: 0 }, right: {}, asc: -1 },
  { name: "importoRuoloIstituzionale compares numerically", key: "importoRuoloIstituzionale", left: { importoRuoloIstituzionale: 3 }, right: {}, asc: 1 },
];

describe("compareDistrettoRows explicit cases", () => {
  test.each(CASES)("$name", ({ key, left, right, asc }) => {
    const leftRow = { ...BASE, ...left };
    const rightRow = { ...BASE, ...right };
    const ascending = compareDistrettoRows(leftRow, rightRow, { key, direction: "asc" });
    const descending = compareDistrettoRows(leftRow, rightRow, { key, direction: "desc" });
    if (Number.isNaN(asc)) {
      expect(ascending).toBeNaN();
      expect(descending).toBeNaN();
      return;
    }
    expect(Math.sign(ascending) + 0).toBe(asc);
    expect(Math.sign(descending) + 0).toBe(asc === 0 ? 0 : -asc);
  });
});
