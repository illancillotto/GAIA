export function formatInteger(value: number): string {
  return new Intl.NumberFormat("it-IT").format(value);
}

export function formatHa(value: string | number): string {
  const numeric = typeof value === "number" ? value : Number(value);
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(numeric);
}

export function formatEuro(value: string | number): string {
  const numeric = typeof value === "number" ? value : Number(value);
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(numeric);
}

export function formatPercent(value: number | null): string {
  if (value == null || Number.isNaN(value)) {
    return "—";
  }
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value) + "%";
}
