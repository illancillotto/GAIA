import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import GaiaUsersPage from "@/app/gaia/users/page";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn(),
  getPresenceSummary: vi.fn(),
  listAllApplicationUsers: vi.fn(),
  listSectionCatalog: vi.fn(),
  createApplicationUser: vi.fn(),
  updateApplicationUser: vi.fn(),
  getApplicationUserQgisDesktopAccess: vi.fn(),
  provisionApplicationUserQgisDesktopAccess: vi.fn(),
  revokeApplicationUserQgisDesktopAccess: vi.fn(),
  sendApplicationUserInvite: vi.fn(),
  getApplicationUserPermissions: vi.fn(),
  updateApplicationUserPermissions: vi.fn(),
  deleteApplicationUserPermissionOverride: vi.fn(),
  clearPresenceAction: vi.fn(),
  recordPresenceAction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    getCurrentUser: mocks.getCurrentUser,
    getPresenceSummary: mocks.getPresenceSummary,
    listAllApplicationUsers: mocks.listAllApplicationUsers,
    listSectionCatalog: mocks.listSectionCatalog,
    createApplicationUser: mocks.createApplicationUser,
    updateApplicationUser: mocks.updateApplicationUser,
    getApplicationUserQgisDesktopAccess: mocks.getApplicationUserQgisDesktopAccess,
    provisionApplicationUserQgisDesktopAccess: mocks.provisionApplicationUserQgisDesktopAccess,
    revokeApplicationUserQgisDesktopAccess: mocks.revokeApplicationUserQgisDesktopAccess,
    sendApplicationUserInvite: mocks.sendApplicationUserInvite,
    getApplicationUserPermissions: mocks.getApplicationUserPermissions,
    updateApplicationUserPermissions: mocks.updateApplicationUserPermissions,
    deleteApplicationUserPermissionOverride: mocks.deleteApplicationUserPermissionOverride,
  };
});

vi.mock("@/components/gis/user-maps-checklist", () => ({
  UserMapsChecklist: ({ user }: { user: { username: string } }) => <div>Mappe di {user.username}</div>,
}));

vi.mock("@/lib/presence-actions", () => ({
  clearPresenceAction: mocks.clearPresenceAction,
  recordPresenceAction: mocks.recordPresenceAction,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title, topbarActions }: { children: ReactNode; title: string; topbarActions?: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {topbarActions}
      {children}
    </div>
  ),
}));

function buildCurrentUser() {
  return {
    id: 1,
    username: "admin",
    email: "admin@example.local",
    role: "admin",
    is_active: true,
    module_accessi: true,
    module_rete: false,
    module_inventario: false,
    module_gis: false,
    module_catasto: false,
    module_utenze: false,
    module_operazioni: false,
    module_riordino: false,
    module_ruolo: false,
    module_presenze: false,
    enabled_modules: ["accessi"],
  };
}

function buildUser(overrides: Partial<{
  id: number;
  username: string;
  email: string;
  role: string;
  is_active: boolean;
  module_accessi: boolean;
  module_operazioni: boolean;
  module_rete: boolean;
  module_inventario: boolean;
  module_dotazioni: boolean;
  module_gis: boolean;
  module_catasto: boolean;
  module_utenze: boolean;
  module_riordino: boolean;
  module_ruolo: boolean;
  module_presenze: boolean;
  login_count: number;
  last_login_at: string | null;
  last_login_ip: string | null;
  enabled_modules: string[];
  gate_mobile_console: {
    operator_id: string;
    enabled: boolean;
    role: string | null;
  } | null;
}> = {}) {
  return {
    id: 7,
    username: "mrossi",
    email: "mrossi@example.local",
    role: "viewer",
    is_active: true,
    module_accessi: false,
    module_rete: false,
    module_inventario: false,
    module_gis: false,
    module_catasto: false,
    module_utenze: false,
    module_operazioni: false,
    module_riordino: false,
    module_ruolo: false,
    module_presenze: false,
    login_count: 0,
    last_login_at: null,
    last_login_ip: null,
    enabled_modules: [],
    gate_mobile_console: null,
    created_at: "2026-06-23T08:00:00Z",
    updated_at: "2026-06-23T08:00:00Z",
    ...overrides,
  };
}

function buildSection(overrides: Partial<{
  id: number;
  module: string;
  key: string;
  label: string;
  description: string | null;
  min_role: string;
  is_active: boolean;
  sort_order: number;
}> = {}) {
  return {
    id: 101,
    module: "accessi",
    key: "accessi.users",
    label: "Utenti",
    description: "Gestione utenti",
    min_role: "admin",
    is_active: true,
    sort_order: 1,
    created_at: "2026-06-23T08:00:00Z",
    updated_at: "2026-06-23T08:00:00Z",
    ...overrides,
  };
}

function buildPermissionsView() {
  return {
    user_id: 7,
    username: "mrossi",
    role: "viewer",
    resolved: [
      {
        section_key: "accessi.users",
        section_label: "Utenti",
        module: "accessi",
        is_granted: true,
        source: "user_override",
      },
      {
        section_key: "accessi.audit",
        section_label: "Audit",
        module: "accessi",
        is_granted: false,
        source: "denied",
      },
      {
        section_key: "presenze.dashboard",
        section_label: "Giornaliere dashboard",
        module: "presenze",
        is_granted: true,
        source: "min_role",
      },
    ],
    overrides: [
      {
        id: 501,
        user_id: 7,
        section_id: 101,
        is_granted: true,
        granted_by_id: 1,
        created_at: "2026-06-23T08:00:00Z",
        updated_at: "2026-06-23T08:00:00Z",
      },
    ],
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });

  return { promise, resolve, reject };
}

async function openUser(username: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: `Apri la scheda di ${username}` }));
  return screen.findByRole("dialog", { name: `Scheda di ${username}` });
}

async function openCreate(): Promise<HTMLElement> {
  const button = await screen.findByRole("button", { name: "Nuovo utente" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  return screen.findByRole("dialog", { name: "Nuovo utente" });
}

function fillIdentity(dialog: HTMLElement, username = "nuovo.utente") {
  fireEvent.change(within(dialog).getByLabelText("Username"), { target: { value: username } });
  fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: `${username}@example.local` } });
}

function presenceItem(overrides: Record<string, unknown> = {}) {
  return {
    user_id: 7, username: "mrossi", full_name: null, role: "viewer", module_key: "operazioni", route_label: "Attività",
    action_label: "Apertura pratica", path: "/operazioni/attivita", visible: true, last_seen_at: "2026-06-29T10:00:00Z",
    minutes_since_last_seen: 0, last_login_at: null, recent_routes: [], recent_actions: [], ...overrides,
  };
}

function presenceSummary(items: unknown[]) {
  return { window_minutes: 15, active_users: items.length, visible_users: 0, by_module: [], items };
}

function listedUsers(): string[] {
  return screen.queryAllByRole("button", { name: /^Apri la scheda di/ }).map((button) => button.textContent ?? "");
}

const accessiSections = () => [
  buildSection(),
  buildSection({ id: 102, key: "accessi.audit", label: "Audit", description: null }),
];

describe("Gaia users page", () => {
  beforeEach(() => {
    vi.useRealTimers();
    mocks.getStoredAccessToken.mockReset();
    mocks.getCurrentUser.mockReset();
    mocks.getPresenceSummary.mockReset();
    mocks.listAllApplicationUsers.mockReset();
    mocks.listSectionCatalog.mockReset();
    mocks.createApplicationUser.mockReset();
    mocks.updateApplicationUser.mockReset();
    mocks.getApplicationUserQgisDesktopAccess.mockReset();
    mocks.provisionApplicationUserQgisDesktopAccess.mockReset();
    mocks.revokeApplicationUserQgisDesktopAccess.mockReset();
    mocks.sendApplicationUserInvite.mockReset();
    mocks.getApplicationUserPermissions.mockReset();
    mocks.updateApplicationUserPermissions.mockReset();
    mocks.deleteApplicationUserPermissionOverride.mockReset();
    mocks.clearPresenceAction.mockReset();
    mocks.recordPresenceAction.mockReset();

    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getCurrentUser.mockResolvedValue(buildCurrentUser());
    mocks.getPresenceSummary.mockResolvedValue({
      window_minutes: 15,
      active_users: 0,
      visible_users: 0,
      items: [],
      by_module: [],
    });
    mocks.listSectionCatalog.mockResolvedValue([]);
    mocks.createApplicationUser.mockImplementation(async (_token: string, payload: { username: string; email: string; role: string }) =>
      buildUser({ id: 99, username: payload.username || "nuovo", email: payload.email || "nuovo@example.local", role: payload.role }),
    );
    mocks.updateApplicationUser.mockResolvedValue(buildUser());
    mocks.getApplicationUserQgisDesktopAccess.mockResolvedValue({
      enabled: false,
      username: "gaia_qgis_u_7",
      layer_count: 0,
    });
    mocks.provisionApplicationUserQgisDesktopAccess.mockResolvedValue({
      enabled: true,
      username: "gaia_qgis_u_7",
      password: "qgis-once",
      layer_count: 1,
    });
    mocks.revokeApplicationUserQgisDesktopAccess.mockResolvedValue({
      enabled: false,
      username: "gaia_qgis_u_7",
      layer_count: 0,
    });
    mocks.sendApplicationUserInvite.mockResolvedValue({
      user_id: 7,
      email: "mrossi@example.local",
      expires_at: "2026-06-24T08:00:00Z",
      activation_url: "https://gaia.local/activate",
      activation_url_path: "/activate",
      email_sent: true,
    });
    mocks.getApplicationUserPermissions.mockResolvedValue(buildPermissionsView());
    mocks.updateApplicationUserPermissions.mockResolvedValue(buildPermissionsView());
    mocks.deleteApplicationUserPermissionOverride.mockResolvedValue(undefined);
  });

  describe("elenco", () => {
    test("shows each user once with role, modules, last access and status", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([
        buildUser({ id: 1, username: "root", role: "super_admin", module_accessi: true, module_rete: true, module_inventario: true, module_gis: true, module_catasto: true, last_login_at: "2026-06-29T09:30:00Z" }),
        buildUser({ id: 2, username: "capo", role: "admin", is_active: false }),
        { ...buildUser({ id: 3, username: "verdi.anna", role: "ruolo_ignoto", module_dotazioni: true }), full_name: "Anna Verdi" },
        buildUser({ id: 4, username: "zeta", gate_mobile_console: { operator_id: "op-4", enabled: true, role: null } }),
      ]);
      mocks.getPresenceSummary.mockResolvedValue(presenceSummary([
        presenceItem({ user_id: 1 }),
        presenceItem({ user_id: 3, route_label: null, module_key: null, minutes_since_last_seen: 6 }),
      ]));
      render(<GaiaUsersPage />);

      await screen.findByRole("button", { name: "Apri la scheda di root" });
      expect(listedUsers()).toEqual(["capo", "root", "Anna Verdi", "zeta"]);
      const row = (name: string) => within(screen.getByRole("button", { name: `Apri la scheda di ${name}` }).closest("tr") as HTMLElement);
      expect(row("root").getByText("Super Admin")).toBeInTheDocument();
      expect(row("root").getByText("+2").parentElement).toHaveAttribute("title", "NAS Control, Rete, Inventario, GIS Platform, Catasto");
      expect(row("root").getByText("Attività · adesso")).toBeInTheDocument();
      expect(row("root").getByText(/29\/06\/2026/)).toBeInTheDocument();
      expect(row("capo").getByText("Inattivo")).toBeInTheDocument();
      expect(row("capo").getByText("Nessuno")).toBeInTheDocument();
      expect(row("capo").getByText("Mai")).toBeInTheDocument();
      expect(row("verdi.anna").getByText("ruolo_ignoto")).toBeInTheDocument();
      expect(row("verdi.anna").getByText("verdi.anna · mrossi@example.local")).toBeInTheDocument();
      expect(row("verdi.anna").getByText("6 min fa")).toBeInTheDocument();
      expect(row("zeta").getByTitle("Collegato a un operatore WhiteCompany")).toBeInTheDocument();
      expect(row("zeta").getByText("Attivo")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /^Stato/ }));
      expect(listedUsers().slice(-1)).toEqual(["capo"]);
      fireEvent.click(screen.getByRole("button", { name: /^Moduli/ }));
      expect(listedUsers()[0]).toBe("root");
    });

    test("combines quick filters, search, role and module", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([
        buildUser({ id: 1, username: "entrato", module_catasto: true, last_login_at: "2026-06-29T09:30:00Z" }),
        buildUser({ id: 2, username: "mai-entrato", role: "admin" }),
        buildUser({ id: 3, username: "spento", is_active: false, module_catasto: true }),
      ]);
      mocks.getPresenceSummary.mockResolvedValue(presenceSummary([presenceItem({ user_id: 1 })]));
      render(<GaiaUsersPage />);
      await screen.findByRole("button", { name: "Apri la scheda di entrato" });

      const expected: [string, string[]][] = [
        ["Attivi 2", ["entrato", "mai-entrato"]], ["Inattivi 1", ["spento"]], ["Online ora 1", ["entrato"]],
        ["Attivi mai entrati 1", ["mai-entrato"]], ["Tutti 3", ["entrato", "mai-entrato", "spento"]],
      ];
      for (const [name, usernames] of expected) {
        fireEvent.click(screen.getByRole("button", { name }));
        expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
        await waitFor(() => expect(listedUsers()).toEqual(usernames));
      }

      fireEvent.change(screen.getByLabelText("Filtra per modulo"), { target: { value: "catasto" } });
      expect(screen.getByRole("option", { name: "Catasto (2)" })).toBeInTheDocument();
      await waitFor(() => expect(listedUsers()).toEqual(["entrato", "spento"]));
      expect(screen.getByRole("button", { name: "Inattivi 1" })).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Cerca utenti"), { target: { value: "catasto ENTR" } });
      await waitFor(() => expect(listedUsers()).toEqual(["entrato"]));
      fireEvent.change(screen.getByLabelText("Filtra per ruolo"), { target: { value: "admin" } });
      expect(await screen.findByText("Nessun utente trovato")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Azzera filtri" }));
      await waitFor(() => expect(listedUsers()).toHaveLength(3));
      expect(screen.queryByRole("button", { name: "Azzera filtri" })).not.toBeInTheDocument();
    });

    test("handles missing token, denied access and load failures", async () => {
      mocks.getStoredAccessToken.mockReturnValueOnce(null);
      const missingToken = render(<GaiaUsersPage />);
      expect(screen.getByText("Caricamento utenti...")).toBeInTheDocument();
      expect(mocks.getCurrentUser).not.toHaveBeenCalled();
      missingToken.unmount();

      mocks.getCurrentUser.mockResolvedValueOnce({ ...buildCurrentUser(), role: "viewer", enabled_modules: [] });
      const denied = render(<GaiaUsersPage />);
      expect(await screen.findByText("Nessun utente trovato")).toBeInTheDocument();
      expect(mocks.listAllApplicationUsers).not.toHaveBeenCalled();
      denied.unmount();

      mocks.getCurrentUser.mockRejectedValueOnce("boom");
      const unknownFailure = render(<GaiaUsersPage />);
      expect(await screen.findByRole("alert")).toHaveTextContent("Errore caricamento utenti GAIA");
      unknownFailure.unmount();

      mocks.getCurrentUser.mockRejectedValueOnce(new Error("Backend non disponibile"));
      render(<GaiaUsersPage />);
      expect(await screen.findByRole("alert")).toHaveTextContent("Backend non disponibile");
      fireEvent.click(screen.getByRole("button", { name: "Chiudi notifica" }));
      expect(screen.queryByText("Backend non disponibile")).not.toBeInTheDocument();
    });

    test("hides notifications on their own and keeps working without presence data", async () => {
      vi.useFakeTimers();
      mocks.getCurrentUser.mockRejectedValueOnce(new Error("Backend non disponibile"));
      const failed = render(<GaiaUsersPage />);
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(screen.getByText("Backend non disponibile")).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
      expect(screen.queryByText("Backend non disponibile")).not.toBeInTheDocument();
      failed.unmount();
      vi.useRealTimers();

      mocks.getPresenceSummary.mockRejectedValue(new Error("Presence KO"));
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser()]);
      render(<GaiaUsersPage />);
      const dialog = await openUser("mrossi");
      fireEvent.click(within(dialog).getByRole("tab", { name: "Attività" }));
      expect(within(dialog).getByText("Non è online: nessuna attività negli ultimi 15 minuti.")).toBeVisible();
    });

    test("limits CED to standard users, roles and modules", async () => {
      mocks.getCurrentUser.mockResolvedValue({ ...buildCurrentUser(), role: "ced", enabled_modules: [] });
      mocks.listSectionCatalog.mockResolvedValue([buildSection({ module: "catasto", key: "catasto.x", label: "Particelle" })]);
      mocks.listAllApplicationUsers.mockResolvedValue([
        buildUser({ module_catasto: true, gate_mobile_console: { operator_id: "op-1", enabled: true, role: null } }),
        buildUser({ id: 2, username: "root", role: "super_admin" }), buildUser({ id: 3, username: "ced-peer", role: "ced" }),
      ]);
      render(<GaiaUsersPage />);
      const create = await openCreate();
      expect(within(create).queryByRole("checkbox", { name: "NAS Control" })).not.toBeInTheDocument();
      expect(within(create).queryByRole("checkbox", { name: "Rete" })).not.toBeInTheDocument();
      expect(within(create).getAllByRole("option").map((option) => option.textContent)).toEqual(["Operatore", "Viewer", "Reviewer", "HR Manager"]);
      fireEvent.click(within(create).getByRole("button", { name: "Chiudi" }));

      expect(listedUsers()).toEqual(["mrossi"]);
      const dialog = await openUser("mrossi");
      expect(mocks.getApplicationUserQgisDesktopAccess).not.toHaveBeenCalled();
      expect(within(dialog).getByText("Gestisci in Operazioni")).toBeInTheDocument();
      expect(within(dialog).queryByText("Apri nel cruscotto operatori")).not.toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("tab", { name: "Moduli e permessi" }));
      expect(await within(dialog).findByText(/permessi di dettaglio di questo utente sono in sola lettura/)).toBeVisible();
      fireEvent.click(within(dialog).getByRole("button", { name: "Permessi Catasto" }));
      expect(within(dialog).getByLabelText("Permesso Particelle")).toBeDisabled();
    });
  });

  describe("nuovo utente", () => {
    test("sends the activation email and opens the new user on modules", async () => {
      const created = buildUser({ id: 99, username: "nuovo.utente", module_accessi: true });
      mocks.listAllApplicationUsers.mockResolvedValueOnce([]).mockResolvedValue([created]);
      render(<GaiaUsersPage />);
      const dialog = await openCreate();
      const submit = within(dialog).getByRole("button", { name: "Crea utente" });
      expect(submit).toBeDisabled();
      expect(within(dialog).getAllByRole("checkbox").every((box) => !(box as HTMLInputElement).checked)).toBe(true);
      expect(within(dialog).getByText("Inserisci lo username.")).toBeInTheDocument();
      fireEvent.change(within(dialog).getByLabelText("Username"), { target: { value: " nuovo.utente " } });
      expect(within(dialog).getByText("Inserisci l'email.")).toBeInTheDocument();
      fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: "nuovo.utente@example.local" } });
      fireEvent.change(within(dialog).getByRole("combobox", { name: /^Ruolo/ }), { target: { value: "reviewer" } });
      fireEvent.click(within(dialog).getByRole("checkbox", { name: "NAS Control" }));
      fireEvent.click(submit);

      expect(await screen.findByText("Utente nuovo.utente creato: email di attivazione inviata.")).toBeInTheDocument();
      expect(mocks.createApplicationUser).toHaveBeenCalledWith("token", expect.objectContaining({
        username: "nuovo.utente", email: "nuovo.utente@example.local", password: undefined, role: "reviewer", module_accessi: true, module_rete: false,
      }));
      expect(mocks.sendApplicationUserInvite).toHaveBeenCalledWith("token", 99);
      const edit = await screen.findByRole("dialog", { name: "Scheda di nuovo.utente" });
      expect(within(edit).getByRole("tab", { name: "Moduli e permessi" })).toHaveAttribute("aria-selected", "true");
    });

    test("requires a valid password when no email is sent and allows a retry", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([]);
      mocks.createApplicationUser.mockRejectedValueOnce(new Error("Username duplicato")).mockRejectedValueOnce("boom");
      render(<GaiaUsersPage />);
      const dialog = await openCreate();
      fillIdentity(dialog);
      fireEvent.click(within(dialog).getByRole("radio", { name: /Imposto io la password/ }));
      const submit = within(dialog).getByRole("button", { name: "Crea utente" });
      expect(within(dialog).getByText("Inserisci una password di almeno 8 caratteri.")).toBeInTheDocument();
      fireEvent.change(within(dialog).getByLabelText("Password"), { target: { value: "corta" } });
      expect(within(dialog).getByText("Servono almeno 8 caratteri.")).toBeInTheDocument();
      expect(submit).toBeDisabled();
      fireEvent.change(within(dialog).getByLabelText("Password"), { target: { value: "password123" } });
      fireEvent.click(submit);
      expect(await screen.findByText("Username duplicato")).toBeInTheDocument();
      await waitFor(() => expect(submit).toBeEnabled());
      fireEvent.click(submit);
      expect(await screen.findByText("Creazione utente non riuscita")).toBeInTheDocument();
      await waitFor(() => expect(submit).toBeEnabled());
      fireEvent.click(submit);
      expect(await screen.findByText("Utente nuovo.utente creato.")).toBeInTheDocument();
      expect(mocks.createApplicationUser).toHaveBeenLastCalledWith("token", expect.objectContaining({ password: "password123" }));
      expect(mocks.sendApplicationUserInvite).not.toHaveBeenCalled();
    });

    test("opens the created user even when the activation email fails", async () => {
      mocks.listAllApplicationUsers.mockResolvedValueOnce([]).mockResolvedValue([buildUser({ id: 99, username: "nuovo.utente" })]);
      mocks.sendApplicationUserInvite.mockRejectedValueOnce(new Error("SMTP KO"));
      render(<GaiaUsersPage />);
      const dialog = await openCreate();
      fillIdentity(dialog);
      fireEvent.click(within(dialog).getByRole("button", { name: "Crea utente" }));
      expect(await screen.findByText(/nuovo.utente creato, ma l'email di attivazione non è partita: SMTP KO/)).toBeInTheDocument();
      expect(screen.getByRole("dialog", { name: "Scheda di nuovo.utente" })).toBeInTheDocument();
      expect(mocks.createApplicationUser).toHaveBeenCalledTimes(1);
    });

    test("does nothing without a session and asks before discarding", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([]);
      render(<GaiaUsersPage />);
      const dialog = await openCreate();
      fillIdentity(dialog);
      mocks.getStoredAccessToken.mockReturnValue(null);
      fireEvent.click(within(dialog).getByRole("button", { name: "Crea utente" }));
      expect(await screen.findByText("Sessione scaduta: accedi di nuovo.")).toBeInTheDocument();
      expect(mocks.createApplicationUser).not.toHaveBeenCalled();

      fireEvent.keyDown(window, { key: "Enter" });
      expect(within(dialog).queryByText("Hai modifiche non salvate.")).not.toBeInTheDocument();
      fireEvent.keyDown(window, { key: "Escape" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Continua a modificare" }));
      expect(within(dialog).getByLabelText("Username")).toHaveValue("nuovo.utente");
      fireEvent.click(screen.getByRole("button", { name: "Chiudi scheda" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Esci senza salvare" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Nuovo utente" })).toBeInTheDocument();
    });
  });

  describe("scheda utente", () => {
    test("keeps keyboard focus inside and returns it on close", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser()]);
      render(<GaiaUsersPage />);
      const trigger = await screen.findByRole("button", { name: "Apri la scheda di mrossi" });
      trigger.focus();
      const dialog = await openUser("mrossi");
      expect(dialog).toHaveFocus();
      expect(mocks.recordPresenceAction).toHaveBeenCalledWith("Modifica utente GAIA: mrossi");
      within(dialog).getByLabelText("Email").focus();
      expect(within(dialog).getByLabelText("Email")).toHaveFocus();
      screen.getByLabelText("Cerca utenti").focus();
      expect(dialog).toHaveFocus();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
      expect(mocks.clearPresenceAction).toHaveBeenCalled();
    });

    test("saves profile and modules with one button", async () => {
      const user = buildUser({ module_accessi: true });
      mocks.listAllApplicationUsers.mockResolvedValueOnce([user]).mockResolvedValue([{ ...user, email: "new@example.local", role: "reviewer", is_active: false }]);
      render(<GaiaUsersPage />);
      const dialog = await openUser("mrossi");
      const save = within(dialog).getByRole("button", { name: "Salva modifiche" });
      expect(save).toBeDisabled();
      fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: "scartata@example.local" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
      expect(within(dialog).getByLabelText("Email")).toHaveValue("mrossi@example.local");

      const password = within(dialog).getByLabelText("Nuova password");
      fireEvent.change(password, { target: { value: "corta" } });
      expect(save).toBeDisabled();
      fireEvent.change(password, { target: { value: "newpass123" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Mostra password" }));
      expect(password).toHaveAttribute("type", "text");
      fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: "new@example.local" } });
      fireEvent.change(within(dialog).getByRole("combobox", { name: /^Ruolo/ }), { target: { value: "reviewer" } });
      fireEvent.click(within(dialog).getByRole("checkbox", { name: "Account attivo" }));
      fireEvent.click(within(dialog).getByRole("tab", { name: "Moduli e permessi" }));
      expect(within(dialog).getByRole("checkbox", { name: "NAS Control" })).toBeChecked();
      fireEvent.click(within(dialog).getByRole("checkbox", { name: "Catasto" }));
      fireEvent.click(save);
      expect(save).toHaveTextContent("Salvataggio...");

      expect(await screen.findByText("Modifiche a mrossi salvate.")).toBeInTheDocument();
      expect(within(dialog).getByText("Inattivo")).toBeInTheDocument();
      expect(mocks.updateApplicationUser).toHaveBeenCalledWith("token", 7, expect.objectContaining({
        email: "new@example.local", password: "newpass123", role: "reviewer", is_active: false, module_accessi: true, module_catasto: true,
      }));
      expect(mocks.updateApplicationUserPermissions).not.toHaveBeenCalled();
      expect(within(dialog).getByText("Tutto salvato")).toBeInTheDocument();
      expect(password).toHaveValue("");
    });

    test("reports save and invite outcomes", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser()]);
      mocks.updateApplicationUser.mockRejectedValueOnce("boom");
      mocks.sendApplicationUserInvite.mockRejectedValueOnce("boom");
      render(<GaiaUsersPage />);
      const dialog = await openUser("mrossi");
      const invite = within(dialog).getByRole("button", { name: "Invia email di accesso" });
      fireEvent.click(invite);
      expect(await screen.findByText("Invio email non riuscito")).toBeInTheDocument();
      await waitFor(() => expect(invite).toBeEnabled());
      fireEvent.click(invite);
      expect(await screen.findByText("Email di accesso inviata a mrossi@example.local.")).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("checkbox", { name: "Account attivo" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Salva modifiche" }));
      expect(await screen.findByText("Salvataggio non riuscito")).toBeInTheDocument();
      expect(within(dialog).getByText("Modifiche non salvate")).toBeInTheDocument();
    });

    test("edits, filters and resets module permissions", async () => {
      mocks.listSectionCatalog.mockResolvedValue([
        ...accessiSections(),
        buildSection({ id: 201, module: "presenze", key: "presenze.dashboard", label: "Dashboard giornaliere" }),
        buildSection({ id: 202, module: "organigramma", key: "organigramma.read", label: "Organigramma" }),
      ]);
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser({ module_accessi: true })]);
      render(<GaiaUsersPage />);
      const dialog = await openUser("mrossi");
      const panel = within(dialog);
      fireEvent.click(panel.getByRole("tab", { name: "Moduli e permessi" }));
      expect(await panel.findByText("1 personalizzato")).toBeInTheDocument();
      fireEvent.click(panel.getByRole("button", { name: "Permessi NAS Control" }));
      expect(panel.getByLabelText("Permesso Utenti")).toHaveValue("grant");
      expect(panel.getByText("Oggi consentito")).toBeInTheDocument();
      expect(panel.getByText("Oggi negato")).toBeInTheDocument();
      expect(panel.getByText("accessi.audit")).toBeInTheDocument();

      fireEvent.change(panel.getByLabelText("Permesso Audit"), { target: { value: "deny" } });
      expect(panel.getByText("2 personalizzati")).toBeInTheDocument();
      fireEvent.click(panel.getByRole("button", { name: "Annulla" }));
      expect(panel.getByLabelText("Permesso Audit")).toHaveValue("inherit");

      fireEvent.click(panel.getByRole("button", { name: "Permessi Giornaliere" }));
      expect(panel.getByText("Abilita il modulo per rendere effettivi questi permessi.")).toBeInTheDocument();
      expect(panel.getByLabelText("Permesso Organigramma")).toBeDisabled();

      fireEvent.change(panel.getByLabelText("Cerca un permesso"), { target: { value: "audit" } });
      expect(panel.getByLabelText("Permesso Audit")).toBeInTheDocument();
      expect(panel.queryByRole("checkbox", { name: "Giornaliere" })).not.toBeInTheDocument();
      fireEvent.click(panel.getByLabelText("Solo personalizzati"));
      expect(panel.getByText("Nessun permesso trovato.")).toBeInTheDocument();
      fireEvent.change(panel.getByLabelText("Cerca un permesso"), { target: { value: "" } });
      expect(panel.getByLabelText("Permesso Utenti")).toBeInTheDocument();
      fireEvent.click(panel.getByLabelText("Solo personalizzati"));

      fireEvent.change(panel.getByLabelText("Permesso Utenti"), { target: { value: "inherit" } });
      fireEvent.change(panel.getByLabelText("Permesso Audit"), { target: { value: "grant" } });
      fireEvent.click(panel.getByRole("button", { name: "Salva modifiche" }));
      expect(await screen.findByText("Modifiche a mrossi salvate.")).toBeInTheDocument();
      expect(mocks.deleteApplicationUserPermissionOverride).toHaveBeenCalledWith("token", 7, 101);
      expect(mocks.updateApplicationUserPermissions).toHaveBeenCalledWith("token", 7, [{ section_id: 102, is_granted: true }]);
      expect(mocks.updateApplicationUser).not.toHaveBeenCalled();
    });

    test("removes the only custom permission and surfaces permission failures", async () => {
      mocks.listSectionCatalog.mockResolvedValue(accessiSections());
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser({ module_accessi: true })]);
      render(<GaiaUsersPage />);
      const panel = within(await openUser("mrossi"));
      await panel.findByText("1 personalizzato");
      fireEvent.click(panel.getByRole("tab", { name: "Moduli e permessi" }));
      fireEvent.click(panel.getByRole("button", { name: "Permessi NAS Control" }));
      mocks.deleteApplicationUserPermissionOverride.mockRejectedValueOnce(new Error("Permessi KO"));
      fireEvent.change(panel.getByLabelText("Permesso Utenti"), { target: { value: "inherit" } });
      const save = panel.getByRole("button", { name: "Salva modifiche" });
      fireEvent.click(save);
      expect(await screen.findByText("Permessi KO")).toBeInTheDocument();
      await waitFor(() => expect(save).toBeEnabled());

      mocks.getApplicationUserPermissions.mockResolvedValue({ ...buildPermissionsView(), overrides: [] });
      fireEvent.click(save);
      expect(await screen.findByText("Modifiche a mrossi salvate.")).toBeInTheDocument();
      expect(mocks.updateApplicationUserPermissions).not.toHaveBeenCalled();
      expect(panel.queryByText("1 personalizzato")).not.toBeInTheDocument();
    });

    test("stays usable when current permissions cannot be read", async () => {
      mocks.listSectionCatalog.mockResolvedValue(accessiSections());
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser({ module_accessi: true })]);
      mocks.getApplicationUserPermissions.mockRejectedValue(new Error("KO"));
      const failed = render(<GaiaUsersPage />);
      const panel = within(await openUser("mrossi"));
      expect(await panel.findByText("Permessi attuali non disponibili.")).toBeInTheDocument();
      fireEvent.click(panel.getByRole("tab", { name: "Moduli e permessi" }));
      fireEvent.click(panel.getByRole("button", { name: "Permessi NAS Control" }));
      expect(panel.queryByText("Oggi negato")).not.toBeInTheDocument();
      failed.unmount();

      render(<GaiaUsersPage />);
      const trigger = await screen.findByRole("button", { name: "Apri la scheda di mrossi" });
      mocks.getStoredAccessToken.mockReturnValue(null);
      fireEvent.click(trigger);
      expect(await screen.findByText("Permessi attuali non disponibili.")).toBeInTheDocument();
    });

    test("ignores permissions that arrive after closing", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser()]);
      const resolved = createDeferred<ReturnType<typeof buildPermissionsView>>();
      const rejected = createDeferred<ReturnType<typeof buildPermissionsView>>();
      mocks.getApplicationUserPermissions.mockReturnValueOnce(resolved.promise).mockReturnValueOnce(rejected.promise);
      render(<GaiaUsersPage />);
      for (const settle of [() => resolved.resolve(buildPermissionsView()), () => rejected.reject(new Error("tardi"))]) {
        const dialog = await openUser("mrossi");
        expect(within(dialog).getByText("Caricamento permessi...")).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole("button", { name: "Chiudi" }));
        await act(async () => { settle(); });
      }
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    test("shows access history and what the user is doing", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([
        buildUser({ last_login_at: "2026-06-29T08:00:00Z", last_login_ip: "192.0.2.7", login_count: 12 }),
        buildUser({ id: 8, username: "minimo" }), buildUser({ id: 9, username: "percorso" }),
      ]);
      mocks.getPresenceSummary.mockResolvedValue(presenceSummary([
        presenceItem({ recent_routes: [
          { path: "/operazioni/mezzi", route_label: "Mezzi", module_key: "operazioni", seen_at: "2026-06-29T09:58:00Z" },
          { path: "/catasto/mappa", route_label: null, module_key: "catasto", seen_at: "2026-06-29T09:57:00Z" },
        ] }),
        presenceItem({ user_id: 8, module_key: null, route_label: null, action_label: null, path: "", visible: false, minutes_since_last_seen: 2 }),
        presenceItem({ user_id: 9, module_key: "catasto", route_label: null, path: "/catasto" }),
      ]));
      render(<GaiaUsersPage />);
      let panel = within(await openUser("mrossi"));
      fireEvent.click(panel.getByRole("tab", { name: "Attività" }));
      expect(panel.getByText("192.0.2.7")).toBeVisible();
      expect(panel.getByText("12")).toBeVisible();
      expect(panel.getByText("Apertura pratica")).toBeVisible();
      expect(panel.getByText("Mezzi")).toBeVisible();
      expect(panel.getByText("/catasto/mappa")).toBeVisible();
      expect(panel.getByRole("link", { name: "Apri la stessa pagina" })).toHaveAttribute("href", "/operazioni/attivita");
      expect(panel.getByRole("link", { name: "Vedi attività operatore" })).toHaveAttribute("href", "/operazioni/attivita?operator_user_id=7");
      fireEvent.click(panel.getByRole("button", { name: "Chiudi" }));

      panel = within(await openUser("minimo"));
      fireEvent.click(panel.getByRole("tab", { name: "Attività" }));
      expect(panel.getByText("2 min fa (scheda in secondo piano)")).toBeVisible();
      expect(panel.queryByRole("link", { name: "Apri la stessa pagina" })).not.toBeInTheDocument();
      fireEvent.click(panel.getByRole("button", { name: "Chiudi" }));

      panel = within(await openUser("percorso"));
      fireEvent.click(panel.getByRole("tab", { name: "Attività" }));
      expect(panel.getByRole("link", { name: "Apri la stessa pagina" })).toHaveAttribute("href", "/catasto");
      expect(panel.queryByRole("link", { name: "Vedi attività operatore" })).not.toBeInTheDocument();
    });

    test("keeps the one-time QGIS password while switching tabs", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser({ module_gis: true })]);
      render(<GaiaUsersPage />);
      const panel = within(await openUser("mrossi"));
      fireEvent.click(panel.getByRole("tab", { name: "Mappe" }));
      await waitFor(() => expect(panel.getByRole("button", { name: "Crea password QGIS" })).toBeEnabled());
      fireEvent.click(panel.getByRole("button", { name: "Crea password QGIS" }));
      expect(await panel.findByText("qgis-once")).toBeVisible();
      fireEvent.click(panel.getByRole("tab", { name: "Profilo" }));
      expect(panel.getByText("qgis-once")).not.toBeVisible();
      fireEvent.click(panel.getByRole("tab", { name: "Mappe" }));
      expect(panel.getByText("qgis-once")).toBeVisible();
    });

    test("hides the maps tab from the CED role", async () => {
      mocks.getCurrentUser.mockResolvedValue({ ...buildCurrentUser(), role: "ced" });
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser({ module_gis: true })]);
      render(<GaiaUsersPage />);
      const panel = within(await openUser("mrossi"));
      expect(panel.getByRole("tab", { name: "Collegamenti" })).toBeInTheDocument();
      expect(panel.queryByRole("tab", { name: "Mappe" })).not.toBeInTheDocument();
    });

    test.each([
      ["console_admin", true, "Console admin", "Attivo"], ["device_manager", true, "Device manager", "Attivo"],
      ["team_manager", false, "Team manager", "Non attivo"], ["viewer", true, "Viewer", "Attivo"], [null, false, "Ruolo non assegnato", "Non attivo"],
    ])("shows the GaTe Mobile console role %s", async (role, enabled, label, status) => {
      mocks.listAllApplicationUsers.mockResolvedValue([buildUser({ role: "operator", gate_mobile_console: { operator_id: "op-1", enabled, role } })]);
      render(<GaiaUsersPage />);
      const dialog = await openUser("mrossi");
      fireEvent.click(within(dialog).getByRole("tab", { name: "Collegamenti" }));
      const links = within(within(dialog).getByRole("tabpanel", { name: "Collegamenti" }));
      expect(links.getByText(label)).toBeVisible();
      expect(links.getByText(status)).toBeVisible();
      expect(links.getByRole("link", { name: "Gestisci in Operazioni" })).toHaveAttribute("href", "/operazioni/operatori?operatorId=op-1&from=gaia-users");
    });

    test("opens the user requested by URL and links admins to the operator dashboard", async () => {
      mocks.listAllApplicationUsers.mockResolvedValue([
        buildUser(),
        { ...buildUser({ id: 9, username: "operatore", gate_mobile_console: { operator_id: "wc-op-9", enabled: false, role: null } }), full_name: "Olga Neri" },
      ]);
      window.history.replaceState(null, "", "/gaia/users?userId=9");
      try {
        const requested = render(<GaiaUsersPage />);
        const dialog = await screen.findByRole("dialog", { name: "Scheda di operatore" });
        expect(within(dialog).getByRole("heading", { name: "Olga Neri" })).toBeInTheDocument();
        expect(within(dialog).getByText("Apri nel cruscotto operatori")).toHaveAttribute("href", "/gaia/users/operatori-cruscotto?operatorId=wc-op-9");
        requested.unmount();

        window.history.replaceState(null, "", "/gaia/users?userId=404");
        render(<GaiaUsersPage />);
        const unlinked = await openUser("mrossi");
        expect(within(unlinked).getByText("Nessun operatore collegato a questo utente.")).toBeInTheDocument();
      } finally {
        window.history.replaceState(null, "", "/");
      }
    });
  });
});
