import {
  getNetworkDevices,
  listPresenzeDailyRecords,
} from "@/lib/api";
import type {
  ApplicationUser,
  CurrentUser,
  NetworkDevice,
  PresenzeCollaborator,
  PresenzeDailyRecord,
  PresenzeEventSummary,
} from "@/types/api";
import {
  getOperators,
  type OperatorDetailResponse,
} from "@/features/operazioni/api/client";

export const NETWORK_TRACKING_WIKI_HREF =
  "/wiki?q=La%20pagina%20Tracking%20Rete%20e%20in%20costruzione.%20Indicami%20come%20verificare%20operatori%2C%20device%20assegnati%20e%20segnali%20di%20rete%20dal%20modulo%20network%20di%20GAIA.";

export type OperatorListItem = {
  id: string;
  wc_id: number;
  username: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  tax: string | null;
  role: string | null;
  enabled: boolean;
  gaia_user_id: number | null;
  wc_synced_at: string | null;
  created_at: string;
  updated_at: string;
  current_fuel_cards: { id: string; codice: string | null; pan: string; is_blocked: boolean; expires_at: string | null }[];
};

export type SelectedOperatorBundle = {
  detail: OperatorDetailResponse;
  collaborator: PresenzeCollaborator | null;
  presenzeSummary: PresenzeEventSummary[];
  presenzeRecords: PresenzeDailyRecord[];
  gaiaUser: ApplicationUser | null;
  devices: NetworkDevice[];
};

export type OperatorHealthRow = {
  operator: OperatorListItem;
  gaiaUser: ApplicationUser | undefined;
  collaborator: PresenzeCollaborator | undefined;
  devices: NetworkDevice[];
  anomalyScore: number;
  flags: string[];
};

const integerFormatter = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 });
const decimalFormatter = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });

export function currentMonthBounds(): { start: string; end: string; label: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const format = (value: Date) =>
    `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  return {
    start: format(start),
    end: format(end),
    label: new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(start),
  };
}

export function displayOperatorName(operator: Pick<OperatorListItem, "first_name" | "last_name" | "username" | "email" | "wc_id">): string {
  const fullName = `${operator.first_name ?? ""} ${operator.last_name ?? ""}`.trim();
  return fullName || operator.username || operator.email || `Operatore ${operator.wc_id}`;
}

export function initialsForOperator(operator: Pick<OperatorListItem, "first_name" | "last_name" | "username" | "email" | "wc_id">): string {
  const parts = displayOperatorName(operator).split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("it-IT");
}

function parseNumeric(value: string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatNumeric(value: string | number | null | undefined, suffix: string): string {
  const parsed = typeof value === "number" ? value : parseNumeric(value);
  if (parsed == null) return "—";
  const formatted = Number.isInteger(parsed) ? integerFormatter.format(parsed) : decimalFormatter.format(parsed);
  return `${formatted} ${suffix}`;
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const mins = absolute % 60;
  const prefix = minutes < 0 ? "-" : "";
  return `${prefix}${hours}h ${String(mins).padStart(2, "0")}m`;
}

export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size >= 100 || index === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}`;
}

export function hasPresenzeAnomaly(record: PresenzeDailyRecord): boolean {
  return (
    record.detail_anomalies.length > 0 ||
    Boolean(record.detail_error) ||
    Boolean(record.detail_status?.toLowerCase().includes("anom")) ||
    Boolean(record.stato?.toLowerCase().includes("anom"))
  );
}

export async function listAllOperators(): Promise<OperatorListItem[]> {
  const items: OperatorListItem[] = [];
  let page = 1;
  const pageSize = 100;

  while (true) {
    const response = await getOperators({ page: String(page), page_size: String(pageSize) }) as {
      items?: OperatorListItem[];
      total?: number;
    };
    const batch = response.items ?? [];
    items.push(...batch);
    if (batch.length === 0 || items.length >= (response.total ?? items.length)) {
      return items;
    }
    page += 1;
  }
}

export async function listAllNetworkDevices(token: string): Promise<NetworkDevice[]> {
  const items: NetworkDevice[] = [];
  let page = 1;
  const pageSize = 100;

  while (true) {
    const response = await getNetworkDevices(token, { page, pageSize });
    items.push(...response.items);
    if (response.items.length === 0 || items.length >= response.total) {
      return items;
    }
    page += 1;
  }
}

export async function listAllPresenzeRecordsForCollaborator(
  token: string,
  collaboratorId: string,
  dateFrom: string,
  dateTo: string,
): Promise<PresenzeDailyRecord[]> {
  const items: PresenzeDailyRecord[] = [];
  let page = 1;
  const pageSize = 100;

  while (true) {
    const response = await listPresenzeDailyRecords(token, { collaboratorId, dateFrom, dateTo, page, pageSize });
    items.push(...response.items);
    if (response.items.length === 0 || items.length >= response.total) {
      return items;
    }
    page += 1;
  }
}

export function canAccessModule(currentUser: CurrentUser, moduleKey: string): boolean {
  if (currentUser.role === "admin" || currentUser.role === "super_admin") {
    return true;
  }
  if (moduleKey === "presenze") {
    return currentUser.enabled_modules.includes("presenze");
  }
  return currentUser.enabled_modules.includes(moduleKey);
}

export function buildHealthRows(
  operators: OperatorListItem[],
  gaiaUserMap: Map<number, ApplicationUser>,
  collaboratorByUserId: Map<number, PresenzeCollaborator>,
  devicesByUserId: Map<number, NetworkDevice[]>,
): OperatorHealthRow[] {
  return operators.map((operator) => {
    // Le tre mappe non hanno mai chiavi null/undefined: per un operatore non collegato get() restituisce undefined.
    const gaiaUser = gaiaUserMap.get(operator.gaia_user_id as number);
    const collaborator = collaboratorByUserId.get(operator.gaia_user_id as number);
    const devices = devicesByUserId.get(operator.gaia_user_id as number) ?? [];
    const blockedEvents = devices.reduce((sum, device) => sum + (device.traffic_summary?.blocked_events ?? 0), 0);
    const flags: string[] = [];

    if (!operator.enabled) flags.push("Operatore disabilitato");
    if (!operator.gaia_user_id) flags.push("Non collegato a GAIA");
    if (gaiaUser && !gaiaUser.is_active) flags.push("Account GAIA inattivo");
    if (operator.gaia_user_id && !collaborator) flags.push("Nessun mapping giornaliere");
    if (operator.gaia_user_id && devices.length === 0) flags.push("Nessun device rete");
    if (blockedEvents > 0) flags.push(`${blockedEvents} eventi rete bloccati`);
    if ((operator.current_fuel_cards?.length ?? 0) === 0) flags.push("Nessuna fuel card");

    return {
      operator,
      gaiaUser,
      collaborator,
      devices,
      anomalyScore: flags.length,
      flags,
    };
  });
}

export function formatOperatorRole(operator: Pick<OperatorListItem, "role">): string {
  return operator.role?.replaceAll("_", " ") || "Senza ruolo";
}

export function warningVariant(count: number): "warning" | "default" {
  return count > 0 ? "warning" : "default";
}
