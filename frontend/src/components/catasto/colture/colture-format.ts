export function formatInteger(value: number): string {
  return new Intl.NumberFormat("it-IT").format(value);
}

export function formatDecimal(value: string | number | null | undefined, digits = 1): string {
  const numeric = typeof value === "number" ? value : Number(value ?? 0);
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(numeric);
}

export function formatEuro(value: string | number | null | undefined): string {
  const numeric = typeof value === "number" ? value : Number(value ?? 0);
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(numeric);
}

export function formatEuroOrDash(value: string | null | undefined): string {
  return value ? formatEuro(value) : "—";
}

export function formatMaybe(value: string | null | undefined, suffix: string, digits = 1): string {
  if (value == null) return "—";
  return `${formatDecimal(value, digits)} ${suffix}`;
}
