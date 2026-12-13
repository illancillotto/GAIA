export function miniappContextQuery(context: string | null): string {
  return context === "miniapp" ? "?context=miniapp" : "";
}

// Detail text: only null/undefined fall back, so 0 and "" are printed as they are.
export function textOr(value: unknown, fallback: string): string {
  return value != null ? String(value) : fallback;
}

// Operator, team and vehicle references: every falsy id (0 and "" included) shows "—".
export function idText(value: unknown): string {
  return value ? `ID ${String(value)}` : "—";
}

// Report timestamps in it-IT local format: every falsy value ("" included) shows "—".
export function dateTimeText(value: unknown): string {
  return value ? new Date(value as string).toLocaleString("it-IT") : "—";
}
