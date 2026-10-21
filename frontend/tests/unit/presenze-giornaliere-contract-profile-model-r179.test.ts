import { describe, expect, test } from "vitest";

import {
  defaultContractProfileEditorState,
  normalizeContractProfileForKind,
} from "@/app/presenze/giornaliere/contract-profile-editor-model";
import type { ContractProfileEditorState } from "@/app/presenze/giornaliere/contract-profile-editor-model";
import type { PresenzeCollaborator } from "@/types/api";

describe("R179 contract profile editor model", () => {
  const collaborator = {
    contract_kind: "operaio",
    operai_group: "agrario",
    standard_daily_minutes: 420,
  } as PresenzeCollaborator;

  test("loads the profile editor from the collaborator", () => {
    expect(defaultContractProfileEditorState(collaborator)).toEqual({ contractKind: "operaio", operaiGroup: "agrario", standardDailyMinutes: "420" });
    expect(defaultContractProfileEditorState({ ...collaborator, contract_kind: null, operai_group: null, standard_daily_minutes: null })).toEqual({
      contractKind: "",
      operaiGroup: "",
      standardDailyMinutes: "",
    });
    expect(defaultContractProfileEditorState({ ...collaborator, standard_daily_minutes: 0 }).standardDailyMinutes).toBe("0");
  });

  test("keeps a closed editor closed for every kind", () => {
    for (const kind of ["operaio", "impiegato", "quadro", "altro", ""] as const) {
      expect(normalizeContractProfileForKind(null, kind)).toBeNull();
    }
  });

  test("operaio keeps the group and defaults minutes to 420 with a new object", () => {
    const empty: ContractProfileEditorState = { contractKind: "operaio", operaiGroup: "agrario", standardDailyMinutes: "" };
    const filled: ContractProfileEditorState = { contractKind: "operaio", operaiGroup: "", standardDailyMinutes: "300" };
    expect(normalizeContractProfileForKind(empty, "operaio")).toEqual({ contractKind: "operaio", operaiGroup: "agrario", standardDailyMinutes: "420" });
    const next = normalizeContractProfileForKind(filled, "operaio");
    expect(next).toEqual(filled);
    expect(next).not.toBe(filled);
  });

  test("impiegato drops the group and defaults minutes to 385 with a new object", () => {
    const empty: ContractProfileEditorState = { contractKind: "impiegato", operaiGroup: "agrario", standardDailyMinutes: "" };
    const filled: ContractProfileEditorState = { contractKind: "impiegato", operaiGroup: "", standardDailyMinutes: "420" };
    expect(normalizeContractProfileForKind(empty, "impiegato")).toEqual({ contractKind: "impiegato", operaiGroup: "", standardDailyMinutes: "385" });
    const next = normalizeContractProfileForKind(filled, "impiegato");
    expect(next).toEqual(filled);
    expect(next).not.toBe(filled);
  });

  test.each(["quadro", "altro", ""] as const)("%s drops the group and returns the same object when there is none", (kind) => {
    const withGroup: ContractProfileEditorState = { contractKind: kind, operaiGroup: "catasto_magazzino", standardDailyMinutes: "" };
    const withoutGroup: ContractProfileEditorState = { contractKind: kind, operaiGroup: "", standardDailyMinutes: "" };
    expect(normalizeContractProfileForKind(withGroup, kind)).toEqual({ contractKind: kind, operaiGroup: "", standardDailyMinutes: "" });
    expect(normalizeContractProfileForKind(withoutGroup, kind)).toBe(withoutGroup);
  });
});
