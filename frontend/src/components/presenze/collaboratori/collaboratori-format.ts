import type { ApplicationUser, PresenzeCollaborator } from "@/types/api";

export type CollaboratorRow = {
  id: string;
  employeeCode: string;
  internalCode: string;
  name: string;
  birthDate: string;
  contractKind: PresenzeCollaborator["contract_kind"];
  contractSummary: string;
  operaiGroupCode: PresenzeCollaborator["operai_group"];
  operaiGroup: string;
  lastSeen: string;
  active: boolean;
  dailyRows: number;
  ordinaryHours: string;
  extraHours: string;
  mapped: boolean;
  mappedUser: string;
  suggestedUserId: number | null;
  suggestedUserLabel: string;
  suggestionConfidence: "high" | "medium" | "low" | "none" | "conflict";
};

export type ContractWizardSelection = "unset" | "operaio_agrario" | "operaio_catasto_magazzino" | "impiegato" | "quadro" | "altro";

export const INITIAL_MAPPING_ROWS = 25;
export const MAPPING_ROWS_INCREMENT = 25;

export function currentMonthBounds(): { start: string; end: string } {
  const now = new Date();
  const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const end = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()).padStart(2, "0")}`;
  return { start, end };
}

export function formatHours(minutes: number): string {
  return `${(minutes / 60).toFixed(1)} h`;
}

export function buildSuggestedLabel(user: ApplicationUser | undefined): string {
  if (!user) return "Nessun suggerimento";
  const identity = user.full_name?.trim() || user.username;
  return `${identity} · ${user.email}`;
}

export function formatOperaiGroup(group: PresenzeCollaborator["operai_group"]): string {
  if (group === "agrario") return "Agrario";
  if (group === "catasto_magazzino") return "Catasto / magazzino";
  return "—";
}

function formatContractKind(value: PresenzeCollaborator["contract_kind"]): string {
  if (value === "impiegato") return "Impiegato";
  if (value === "quadro") return "Quadro";
  if (value === "altro") return "Altro";
  return "Non impostato";
}

export function formatContractSummary(contractKind: PresenzeCollaborator["contract_kind"], operaiGroup: PresenzeCollaborator["operai_group"]): string {
  if (contractKind === "operaio") {
    if (operaiGroup === "agrario") return "Operaio agrario";
    if (operaiGroup === "catasto_magazzino") return "Operaio catasto / magazzino";
    return "Operaio da completare";
  }
  return formatContractKind(contractKind);
}

export function contractBadgeVariant(
  contractKind: PresenzeCollaborator["contract_kind"],
  operaiGroup: PresenzeCollaborator["operai_group"],
): "success" | "info" | "warning" | "neutral" {
  if (contractKind === "operaio") return operaiGroup === "agrario" ? "success" : operaiGroup === "catasto_magazzino" ? "info" : "warning";
  if (contractKind === "impiegato" || contractKind === "quadro") return "neutral";
  return "warning";
}

export function contractWizardSelectionForCollaborator(collaborator: PresenzeCollaborator): ContractWizardSelection {
  if (collaborator.contract_kind === "operaio") {
    if (collaborator.operai_group === "agrario") return "operaio_agrario";
    if (collaborator.operai_group === "catasto_magazzino") return "operaio_catasto_magazzino";
    return "unset";
  }
  if (collaborator.contract_kind === "impiegato") return "impiegato";
  if (collaborator.contract_kind === "quadro") return "quadro";
  if (collaborator.contract_kind === "altro") return "altro";
  return "unset";
}

export function isContractProfileIncomplete(collaborator: PresenzeCollaborator): boolean {
  if (!collaborator.contract_kind) return true;
  if (collaborator.contract_kind === "operaio" && !collaborator.operai_group) return true;
  return false;
}

export function payloadFromContractWizardSelection(selection: ContractWizardSelection, collaborator: PresenzeCollaborator) {
  if (selection === "operaio_agrario") {
    return { contract_kind: "operaio" as const, operai_group: "agrario" as const, standard_daily_minutes: 420 };
  }
  if (selection === "operaio_catasto_magazzino") {
    return { contract_kind: "operaio" as const, operai_group: "catasto_magazzino" as const, standard_daily_minutes: 420 };
  }
  if (selection === "impiegato") {
    return { contract_kind: "impiegato" as const, operai_group: null, standard_daily_minutes: collaborator.standard_daily_minutes ?? 385 };
  }
  if (selection === "quadro") {
    return { contract_kind: "quadro" as const, operai_group: null, standard_daily_minutes: collaborator.standard_daily_minutes };
  }
  if (selection === "altro") {
    return { contract_kind: "altro" as const, operai_group: null, standard_daily_minutes: collaborator.standard_daily_minutes };
  }
  return { contract_kind: null, operai_group: null, standard_daily_minutes: collaborator.standard_daily_minutes };
}
