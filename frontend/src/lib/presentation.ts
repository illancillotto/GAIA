import type { EffectivePermission } from "@/types/api";

export function formatDateTime(value: string | null): string {
  if (!value) return "—";

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;

  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(parsed);
}

export function formatDuration(value: number | null): string {
  if (value == null) return "—";
  if (value < 1000) return `${value} ms`;

  return `${(value / 1000).toFixed(1)} s`;
}

export function getPermissionLevel(permission: Pick<EffectivePermission, "can_read" | "can_write" | "is_denied">): "deny" | "rw" | "read" | "none" {
  if (permission.is_denied) return "deny";
  if (permission.can_write) return "rw";
  if (permission.can_read) return "read";
  return "none";
}

export function errorMessageOr(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function optionalNumberText(value: number | null | undefined): string | null {
  return value != null ? String(value) : null;
}

export function surfaceMqText(parcel: { superficie_mq?: number | null; superficie_grafica_mq?: number | null }): string {
  return (parcel.superficie_mq ?? parcel.superficie_grafica_mq)?.toLocaleString("it-IT") ?? "-";
}

export function optionalNumber(value: string): number | null {
  return value ? Number(value) : null;
}
