import type { ApplicationUser, NetworkDevice, PresenzeCollaborator, PresenzeDailyRecord, PresenzeEventSummary } from "@/types/api";
import type { OperatorDetailResponse } from "@/features/operazioni/api/client";

export type Operator = {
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
  current_fuel_cards?: { id: string }[];
};

export type OperatorLinks = { gaiaUser: ApplicationUser | null; collaborator: PresenzeCollaborator | null; devices: NetworkDevice[] };
export type OperatorCatalogs = { operators: Operator[]; users: ApplicationUser[]; collaborators: PresenzeCollaborator[]; devices: NetworkDevice[] };
export type OperatorRow = OperatorLinks & { operator: Operator; name: string; role: string; issues: string[] };
export type OperatorBundle = OperatorLinks & { detail: OperatorDetailResponse; presenzeSummary: PresenzeEventSummary[]; presenzeAnomalies: number };
export type ModuleAccess = { accessi: boolean; presenze: boolean; rete: boolean };

export type OperatorView = "all" | "active" | "disabled" | "attention";
export type LinkFilter = "all" | "gaia" | "no_gaia" | "presenze" | "no_presenze" | "network" | "fuel_card";
export type OperatorFilters = { search: string; role: string; link: LinkFilter; view: OperatorView };

export const emptyFilters: OperatorFilters = { search: "", role: "all", link: "all", view: "all" };

export const operatorViews: { value: OperatorView; label: string }[] = [
  { value: "all", label: "Tutti" },
  { value: "active", label: "Attivi" },
  { value: "disabled", label: "Disabilitati" },
  { value: "attention", label: "Da verificare" },
];

export const linkFilters: { value: LinkFilter; label: string }[] = [
  { value: "gaia", label: "Con utente GAIA" },
  { value: "no_gaia", label: "Senza utente GAIA" },
  { value: "presenze", label: "Con giornaliere" },
  { value: "no_presenze", label: "Senza giornaliere" },
  { value: "network", label: "Con dispositivi di rete" },
  { value: "fuel_card", label: "Con carta carburante" },
];

export function operatorName(operator: Pick<Operator, "first_name" | "last_name" | "username" | "email" | "wc_id">): string {
  const fullName = `${operator.first_name ?? ""} ${operator.last_name ?? ""}`.trim();
  return fullName || operator.username?.trim() || operator.email || `Operatore ${operator.wc_id}`;
}

export function operatorRole(role: string | null): string {
  if (!role) return "Senza ruolo";
  return role.charAt(0).toUpperCase() + role.slice(1).replaceAll("_", " ");
}

export function hasFuelCard(operator: Operator): boolean {
  return Boolean(operator.current_fuel_cards?.length);
}

export function trafficTotals(devices: NetworkDevice[]) {
  const totals = { allowed: 0, blocked: 0, bytes: 0 };
  for (const { traffic_summary: traffic } of devices) {
    if (!traffic) continue;
    totals.allowed += traffic.allowed_events;
    totals.blocked += traffic.blocked_events;
    totals.bytes += traffic.bytes_in + traffic.bytes_out;
  }
  return totals;
}

/** Collega per sola identità canonica GAIA: nessun confronto per nome, email o matricola. */
export function createLinkResolver({ users, collaborators, devices }: OperatorCatalogs): (gaiaUserId: number | null) => OperatorLinks {
  const userById = new Map(users.map((user) => [user.id, user]));
  const collaboratorByUser = new Map(collaborators.map((collaborator) => [collaborator.application_user_id, collaborator]));
  const devicesByUser = new Map<number | null, NetworkDevice[]>();
  for (const device of devices) {
    const owner = device.assigned_user_id ?? null;
    devicesByUser.set(owner, [...(devicesByUser.get(owner) ?? []), device]);
  }
  return (gaiaUserId) => gaiaUserId === null
    ? { gaiaUser: null, collaborator: null, devices: [] }
    : { gaiaUser: userById.get(gaiaUserId) ?? null, collaborator: collaboratorByUser.get(gaiaUserId) ?? null, devices: devicesByUser.get(gaiaUserId) ?? [] };
}

/** Segnali su cui si può intervenire; per gli operatori disabilitati non c'è nulla da sistemare. */
function operatorIssues(operator: Operator, { gaiaUser, collaborator, devices }: OperatorLinks, access: ModuleAccess): string[] {
  if (!operator.enabled) return [];
  if (operator.gaia_user_id === null) return ["Senza utente GAIA"];
  const { blocked } = trafficTotals(devices);
  return [
    gaiaUser && !gaiaUser.is_active ? "Account GAIA inattivo" : null,
    access.presenze && !collaborator ? "Senza giornaliere" : null,
    blocked > 0 ? `Navigazione bloccata (${blocked})` : null,
  ].filter((issue) => issue !== null);
}

export function buildOperatorRows(catalogs: OperatorCatalogs, access: ModuleAccess): OperatorRow[] {
  const resolve = createLinkResolver(catalogs);
  return catalogs.operators.map((operator) => {
    const links = resolve(operator.gaia_user_id);
    return { ...links, operator, name: operatorName(operator), role: operatorRole(operator.role), issues: operatorIssues(operator, links, access) };
  });
}

const viewMatchers: Record<OperatorView, (row: OperatorRow) => boolean> = {
  all: () => true,
  active: ({ operator }) => operator.enabled,
  disabled: ({ operator }) => !operator.enabled,
  attention: ({ issues }) => issues.length > 0,
};

const linkMatchers: Record<LinkFilter, (row: OperatorRow) => boolean> = {
  all: () => true,
  gaia: ({ operator }) => operator.gaia_user_id !== null,
  no_gaia: ({ operator }) => operator.gaia_user_id === null,
  presenze: ({ collaborator }) => collaborator !== null,
  no_presenze: ({ collaborator }) => collaborator === null,
  network: ({ devices }) => devices.length > 0,
  fuel_card: ({ operator }) => hasFuelCard(operator),
};

function matchesSearch({ operator, gaiaUser, collaborator, name }: OperatorRow, words: string[]): boolean {
  const text = [name, operator.username, operator.email, operator.tax, gaiaUser?.username, gaiaUser?.full_name, collaborator?.employee_code, collaborator?.name]
    .filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

export function filterOperators(rows: OperatorRow[], { search, role, link }: OperatorFilters): OperatorRow[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => (role === "all" || row.role === role) && linkMatchers[link](row) && matchesSearch(row, words));
}

export function operatorsInView(rows: OperatorRow[], view: OperatorView): OperatorRow[] {
  return rows.filter(viewMatchers[view]);
}

export function hasPresenzeAnomaly(record: PresenzeDailyRecord): boolean {
  return record.detail_anomalies.length > 0
    || Boolean(record.detail_error)
    || [record.detail_status, record.stato].some((status) => status?.toLowerCase().includes("anom"));
}

export function topPeers(devices: NetworkDevice[]) {
  const peers = new Map<string, { label: string; count: number; bytes: number }>();
  for (const peer of devices.flatMap((device) => device.traffic_summary?.top_peers ?? [])) {
    const label = peer.label || peer.ip_address;
    const current = peers.get(label) ?? { label, count: 0, bytes: 0 };
    peers.set(label, { label, count: current.count + peer.events_count, bytes: current.bytes + peer.bytes_in + peer.bytes_out });
  }
  return [...peers.values()].sort((a, b) => b.count - a.count).slice(0, 5);
}

function timestamp(value: string): number {
  return new Date(value).getTime();
}

/** Ultimo segnale di ogni dominio, dal più recente. */
export function latestSignals({ gaiaUser, collaborator, devices, detail }: OperatorBundle) {
  const [fuel] = detail.recent_fuel_logs;
  const [session] = detail.recent_usage_sessions;
  const [network] = devices.flatMap((device) => device.traffic_summary?.recent_events ?? [])
    .sort((a, b) => timestamp(b.observed_at) - timestamp(a.observed_at));
  return [
    { label: "Accesso a GAIA", at: gaiaUser?.last_login_at, note: gaiaUser?.last_login_ip },
    { label: "Giornaliere", at: collaborator?.last_seen_at, note: collaborator?.name },
    { label: "Rifornimento", at: fuel?.fueled_at, note: fuel?.vehicle_label },
    { label: "Uso di un mezzo", at: session?.started_at, note: session?.vehicle_label },
    { label: "Navigazione in rete", at: network?.observed_at, note: network?.peer_label },
  ]
    .flatMap(({ label, at, note }) => (at && !Number.isNaN(timestamp(at)) ? [{ label, at, note }] : []))
    .sort((a, b) => timestamp(b.at) - timestamp(a.at));
}

export function currentMonth() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const isoDate = (value: Date) => [value.getFullYear(), value.getMonth() + 1, value.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  return { start: isoDate(first), end: isoDate(last), label: new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(first) };
}

export function formatDateTime(value: string | null | undefined, fallback = "—"): string {
  if (!value || Number.isNaN(timestamp(value))) return fallback;
  return new Date(value).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatDate(value: string | null): string {
  if (!value) return "—";
  return Number.isNaN(timestamp(value)) ? value : new Date(value).toLocaleDateString("it-IT");
}

export function formatQuantity(value: string | number | null | undefined, unit: string): string {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "—";
  return `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(Number(value))} ${unit}`;
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  const absolute = Math.abs(minutes);
  return `${minutes < 0 ? "-" : ""}${Math.floor(absolute / 60)}h ${String(absolute % 60).padStart(2, "0")}m`;
}

export function formatBytes(value: number): string {
  if (value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log2(value) / 10), units.length - 1);
  const size = value / 1024 ** index;
  return formatQuantity(size >= 100 ? Math.round(size) : size, units[index]);
}
