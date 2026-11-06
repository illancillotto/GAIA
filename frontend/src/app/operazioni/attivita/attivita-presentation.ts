export const statusLabels: Record<string, string> = {
  draft: "Bozza",
  in_progress: "In corso",
  submitted: "Inviata",
  under_review: "In revisione",
  approved: "Approvata",
  rejected: "Respinta",
};

export const scopeOptions = [
  { id: "all", label: "Tutte le attività" },
  { id: "mobile_meter", label: "Solo contatori mobile" },
] as const;

export type ScopeFilter = (typeof scopeOptions)[number]["id"];

export type OperatorOption = {
  id: string;
  gaia_user_id: number | null;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
};

export function operatorDisplayName(operator: OperatorOption): string {
  const fullName = [operator.first_name, operator.last_name].filter(Boolean).join(" ").trim();
  return fullName || operator.username || operator.email || `Operatore ${operator.id.slice(0, 8)}`;
}
