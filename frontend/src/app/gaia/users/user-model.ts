import { gaiaRoleOptions } from "@/lib/user-management-policy";
import type { ApplicationUser, ApplicationUserCreateInput, UserPresenceSummary } from "@/types/api";

export type UserPresence = UserPresenceSummary["items"][number];
export type DirectoryView = "all" | "active" | "inactive" | "online" | "never";
export type DirectoryFilters = { search: string; role: string; module: string; view: DirectoryView };
export type UserRow = { user: ApplicationUser; presence: UserPresence | null; username: string; lastLoginAt: string; roleLabel: string };
export type UserForm = { username: string; email: string; password: string; role: string; isActive: boolean; modules: Record<string, boolean> };
export type ModuleOption = { moduleKey: string; label: string; description: string };
export type BadgeTone = "danger" | "warning" | "info";

export const moduleOptions: ModuleOption[] = [
  { moduleKey: "accessi", label: "NAS Control", description: "Utenti, gruppi, share e permessi" },
  { moduleKey: "rete", label: "Rete", description: "Dispositivi, alert e tracking di rete" },
  { moduleKey: "inventario", label: "Inventario", description: "Asset e schede inventariali" },
  { moduleKey: "dotazioni", label: "Dotazioni", description: "Beni operativi, assegnazioni e custodie" },
  { moduleKey: "posta", label: "Posta", description: "Archivio PEC ed email: le caselle si assegnano da Posta, Caselle e accessi" },
  { moduleKey: "gis", label: "GIS Platform", description: "Catalogo layer e governance geospaziale" },
  { moduleKey: "catasto", label: "Catasto", description: "Particelle, anomalie, contatori e archivio" },
  { moduleKey: "utenze", label: "Utenze", description: "Anagrafica soggetti e import" },
  { moduleKey: "operazioni", label: "Operazioni", description: "Operatori, mezzi, attività e pratiche" },
  { moduleKey: "riordino", label: "Riordino", description: "Workflow pratiche e configurazione" },
  { moduleKey: "ruolo", label: "Ruolo", description: "Avvisi, particelle e import ruolo" },
  { moduleKey: "presenze", label: "Giornaliere", description: "Collaboratori, giornaliere e organigramma" },
];

export const emptyFilters: DirectoryFilters = { search: "", role: "all", module: "all", view: "all" };

export const directoryViews: { value: DirectoryView; label: string }[] = [
  { value: "all", label: "Tutti" },
  { value: "active", label: "Attivi" },
  { value: "inactive", label: "Inattivi" },
  { value: "online", label: "Online ora" },
  { value: "never", label: "Attivi mai entrati" },
];

export function emptyForm(): UserForm {
  return {
    username: "", email: "", password: "", role: "viewer", isActive: true,
    modules: Object.fromEntries(moduleOptions.map(({ moduleKey }) => [moduleKey, false])),
  };
}

export function hasModule(user: ApplicationUser, moduleKey: string): boolean {
  return Boolean(user[`module_${moduleKey}` as keyof ApplicationUser]);
}

export function formForUser(user: ApplicationUser): UserForm {
  return {
    username: user.username, email: user.email, password: "", role: user.role, isActive: user.is_active,
    modules: Object.fromEntries(moduleOptions.map(({ moduleKey }) => [moduleKey, hasModule(user, moduleKey)])),
  };
}

export function formPayload(form: UserForm) {
  const modules = Object.fromEntries(Object.entries(form.modules).map(([key, enabled]) => [`module_${key}`, enabled]));
  return {
    email: form.email.trim(),
    password: form.password.trim() ? form.password : undefined,
    role: form.role,
    is_active: form.isActive,
    ...modules,
  } as Omit<ApplicationUserCreateInput, "username" | "password"> & { password?: string };
}

export function isSameForm(left: UserForm, right: UserForm): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function roleLabel(role: string): string {
  return gaiaRoleOptions.find((option) => option.value === role)?.label ?? role;
}

export function roleTone(role: string): BadgeTone {
  if (role === "super_admin") return "danger";
  return role === "admin" ? "warning" : "info";
}

export function moduleLabel(moduleKey: string | null): string | null {
  return moduleOptions.find((option) => option.moduleKey === moduleKey)?.label ?? moduleKey;
}

export function enabledModuleLabels(user: ApplicationUser): string[] {
  return moduleOptions.filter(({ moduleKey }) => hasModule(user, moduleKey)).map(({ label }) => label);
}

export function formatDateTime(value: string | null): string {
  if (!value) return "Mai";
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(value));
}

export function formatRecency(minutes: number): string {
  return minutes <= 0 ? "adesso" : `${minutes} min fa`;
}

export function buildRows(users: ApplicationUser[], presence: UserPresenceSummary): UserRow[] {
  const presenceByUser = new Map(presence.items.map((item) => [item.user_id, item]));
  return users.map((user) => ({
    user,
    presence: presenceByUser.get(user.id) ?? null,
    username: user.username,
    lastLoginAt: user.last_login_at ?? "",
    roleLabel: roleLabel(user.role),
  }));
}

const viewMatchers: Record<DirectoryView, (row: UserRow) => boolean> = {
  all: () => true,
  active: ({ user }) => user.is_active,
  inactive: ({ user }) => !user.is_active,
  online: ({ presence }) => presence !== null,
  never: ({ user }) => user.is_active && !user.last_login_at,
};

function matchesSearch({ user, presence }: UserRow, words: string[]): boolean {
  const text = [user.username, user.full_name, user.email, ...enabledModuleLabels(user), presence?.route_label, presence?.path]
    .filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

/** Righe che rispettano ricerca, ruolo e modulo; la vista rapida si applica a parte per poterne mostrare i conteggi. */
export function filterRows(rows: UserRow[], { search, role, module }: DirectoryFilters): UserRow[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => (role === "all" || row.user.role === role)
    && (module === "all" || hasModule(row.user, module))
    && matchesSearch(row, words));
}

export function rowsInView(rows: UserRow[], view: DirectoryView): UserRow[] {
  return rows.filter(viewMatchers[view]);
}
