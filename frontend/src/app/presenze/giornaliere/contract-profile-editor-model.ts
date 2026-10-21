import type { PresenzeCollaborator } from "@/types/api";

/** Values of the collaborator contract profile editor. */
export type ContractProfileEditorState = {
  contractKind: NonNullable<PresenzeCollaborator["contract_kind"]> | "";
  operaiGroup: NonNullable<PresenzeCollaborator["operai_group"]> | "";
  standardDailyMinutes: string;
};

export function defaultContractProfileEditorState(collaborator: PresenzeCollaborator): ContractProfileEditorState {
  return {
    contractKind: collaborator.contract_kind ?? "",
    operaiGroup: collaborator.operai_group ?? "",
    standardDailyMinutes: collaborator.standard_daily_minutes != null ? String(collaborator.standard_daily_minutes) : "",
  };
}

/**
 * State update applied when the contract kind changes: operai keep their group and default to 420 minutes,
 * impiegati drop the group and default to 385 minutes, every other kind drops the group.
 * The same object is returned when nothing has to change, so React can skip the update.
 */
export function normalizeContractProfileForKind(
  current: ContractProfileEditorState | null,
  contractKind: ContractProfileEditorState["contractKind"],
): ContractProfileEditorState | null {
  if (!current) return current;
  if (contractKind === "operaio") {
    return {
      ...current,
      standardDailyMinutes: current.standardDailyMinutes || "420",
    };
  }
  if (contractKind === "impiegato") {
    return {
      ...current,
      operaiGroup: "",
      standardDailyMinutes: current.standardDailyMinutes || "385",
    };
  }
  if (!current.operaiGroup) return current;
  return { ...current, operaiGroup: "" };
}
