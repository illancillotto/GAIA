import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import UsersPage from "@/app/nas-control/users/page";

const mockGetStoredAccessToken = vi.fn();
const mockGetNasUsersForUsersSection = vi.fn();
const mockGetNasGroups = vi.fn();
const mockGetEffectivePermissions = vi.fn();
const mockUseSearchParams = vi.fn();
const protectedPageProps = vi.fn();
const detailPanelProps = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => mockUseSearchParams(),
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    title,
    description,
    breadcrumb,
    requiredSection,
  }: {
    children: ReactNode;
    title: string;
    description: string;
    breadcrumb: string;
    requiredSection: string;
  }) => {
    protectedPageProps({ title, description, breadcrumb, requiredSection });
    return <>{children}</>;
  },
}));

vi.mock("@/components/app/user-detail-panel", () => ({
  UserDetailPanel: ({ userId, compact, onClose }: { userId: number; compact: boolean; onClose: () => void }) => {
    detailPanelProps({ userId, compact });
    return (
      <div data-testid="user-detail-panel">
        <button onClick={onClose} type="button">
          Chiudi pannello
        </button>
      </div>
    );
  },
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  getNasUsersForUsersSection: (...args: unknown[]) => mockGetNasUsersForUsersSection(...args),
  getNasGroups: (...args: unknown[]) => mockGetNasGroups(...args),
  getEffectivePermissions: (...args: unknown[]) => mockGetEffectivePermissions(...args),
}));

const users = [
  { id: 1, username: "mrossi", full_name: "Mario Rossi", source_uid: "1090", is_active: true, last_seen_snapshot_id: 5 },
  { id: 2, username: "lbianchi", full_name: null, source_uid: null, is_active: false, last_seen_snapshot_id: null },
  { id: 3, username: "gverdi", full_name: "Giulia Verdi", source_uid: "2001", is_active: true, last_seen_snapshot_id: 7 },
  { id: 4, username: "svc_naap", full_name: "Servizio Naap", source_uid: "3001", is_active: true, last_seen_snapshot_id: null },
];

const groups = [
  { id: 1, name: "beta", description: null, last_seen_snapshot_id: 1 },
  { id: 2, name: "alpha", description: null, last_seen_snapshot_id: 1 },
  { id: 3, name: "gamma", description: null, last_seen_snapshot_id: null },
];

const permission = (
  id: number,
  nasUserId: number,
  shareId: number,
  flags: { can_read: boolean; can_write: boolean; is_denied: boolean },
  sourceSummary: string,
) => ({ id, nas_user_id: nasUserId, share_id: shareId, ...flags, source_summary: sourceSummary });

const READ = { can_read: true, can_write: false, is_denied: false };
const WRITE = { can_read: true, can_write: true, is_denied: false };
const DENY = { can_read: false, can_write: false, is_denied: true };

const permissions = [
  permission(1, 1, 10, READ, "group:alpha:read:allow"),
  permission(2, 1, 11, WRITE, "group:alpha:write:allow, group:beta:read:allow"),
  permission(3, 2, 12, DENY, "user:lbianchi:read:deny"),
  permission(4, 3, 13, READ, "group:alpha:read:allow, group:beta:read:allow"),
  permission(5, 3, 14, READ, "group:beta:read:allow, group:alpha:read:allow"),
];

function searchParams(query: string | null) {
  return { get: (key: string) => (key === "q" ? query : null) };
}

function metric(label: string): string | null | undefined {
  const card = Array.from(document.querySelectorAll(".metric-card")).find(
    (element) => element.firstElementChild?.textContent === label,
  );
  return card?.children[1].textContent;
}

function bodyRows(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>("table tbody tr"));
}

function usernames(): string[] {
  return bodyRows().map((row) => row.querySelector("td p")?.textContent ?? "");
}

function rowCells(username: string): string[] {
  const row = bodyRows().find((item) => item.querySelector("td p")?.textContent === username);
  return within(row as HTMLElement).getAllByRole("cell").map((cell) => cell.textContent ?? "");
}

async function renderLoaded() {
  const view = render(<UsersPage />);
  await waitFor(() => expect(mockGetNasUsersForUsersSection).toHaveBeenCalledWith("token"));
  await waitFor(() => expect(mockGetNasGroups).toHaveBeenCalledWith("token"));
  await waitFor(() => expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token"));
  await waitFor(() => expect(metric("Utenti NAS")).toBe("4"));
  await waitFor(() => expect(usernames()).toHaveLength(4));
  return view;
}

describe("UsersPage characterization (R403)", () => {
  beforeEach(() => {
    mockGetStoredAccessToken.mockReset().mockReturnValue("token");
    mockGetNasUsersForUsersSection.mockReset().mockResolvedValue(users);
    mockGetNasGroups.mockReset().mockResolvedValue(groups);
    mockGetEffectivePermissions.mockReset().mockResolvedValue(permissions);
    mockUseSearchParams.mockReset().mockReturnValue(searchParams(null));
    protectedPageProps.mockReset();
    detailPanelProps.mockReset();
    document.body.style.overflow = "";
  });

  test("renders gating props, metrics, group options and computed rows", async () => {
    await renderLoaded();

    expect(protectedPageProps).toHaveBeenLastCalledWith({
      title: "Utenti NAS",
      description: "Vista amministrativa degli utenti sincronizzati con ricerca, stato operativo e accessi calcolati.",
      breadcrumb: "NAS Control",
      requiredSection: "accessi.users",
    });
    expect(mockGetNasUsersForUsersSection).toHaveBeenCalledTimes(1);
    expect(mockGetNasGroups).toHaveBeenCalledTimes(1);
    expect(mockGetEffectivePermissions).toHaveBeenCalledTimes(1);

    expect(metric("Utenti NAS")).toBe("4");
    expect(metric("Utenti attivi")).toBe("3");
    expect(metric("Con accessi")).toBe("2");
    expect(metric("Con snapshot")).toBe("2");

    const groupSelect = screen.getByLabelText("Gruppo") as HTMLSelectElement;
    expect(Array.from(groupSelect.options).map((option) => option.value)).toEqual(["all", "alpha", "beta"]);
    expect(screen.getByLabelText("Cerca")).toHaveValue("");

    expect(usernames()).toEqual(["mrossi", "lbianchi", "gverdi", "svc_naap"]);
    expect(rowCells("mrossi")).toEqual(["MRmrossiMario Rossi", "alpha, beta", "2", "R+W!", "Attivo"]);
    expect(rowCells("lbianchi")).toEqual(["LlbianchiNome non disponibile", "Nessun gruppo dedotto", "0", "Negato", "Inattivo"]);
    expect(rowCells("gverdi")).toEqual(["GVgverdiGiulia Verdi", "alpha, beta", "2", "Lettura!", "Attivo"]);
    expect(rowCells("svc_naap")).toEqual(["SNsvc_naapServizio Naap", "Nessun gruppo dedotto", "0", "Nessun accesso", "Attivo"]);

    const anomalyTitles = Array.from(document.querySelectorAll("span[title]")).map((span) => span.getAttribute("title"));
    expect(anomalyTitles).toEqual([
      "Permessi da 1 cartella derivano da gruppi multipli. Aprire il dettaglio per analizzare le origini.",
      "Permessi da 2 cartelle derivano da gruppi multipli. Aprire il dettaglio per analizzare le origini.",
    ]);
  });

  test("activity, group and search filters narrow rows and show the empty state", async () => {
    await renderLoaded();

    fireEvent.change(screen.getByLabelText("Stato"), { target: { value: "active" } });
    await waitFor(() => expect(usernames()).toEqual(["mrossi", "gverdi", "svc_naap"]));

    fireEvent.change(screen.getByLabelText("Stato"), { target: { value: "inactive" } });
    await waitFor(() => expect(usernames()).toEqual(["lbianchi"]));

    fireEvent.change(screen.getByLabelText("Stato"), { target: { value: "all" } });
    await waitFor(() => expect(usernames()).toHaveLength(4));

    fireEvent.change(screen.getByLabelText("Gruppo"), { target: { value: "beta" } });
    await waitFor(() => expect(usernames()).toEqual(["mrossi", "gverdi"]));

    fireEvent.change(screen.getByLabelText("Stato"), { target: { value: "inactive" } });
    await screen.findByText("Nessun utente trovato");
    expect(screen.getByText("Nessun utente corrisponde ai filtri selezionati.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Stato"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Gruppo"), { target: { value: "all" } });
    await waitFor(() => expect(usernames()).toHaveLength(4));

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "  GIULIA " } });
    await waitFor(() => expect(usernames()).toEqual(["gverdi"]));

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "3001" } });
    await waitFor(() => expect(usernames()).toEqual(["svc_naap"]));

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "lbian" } });
    await waitFor(() => expect(usernames()).toEqual(["lbianchi"]));

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "   " } });
    await waitFor(() => expect(usernames()).toHaveLength(4));

    fireEvent.change(screen.getByLabelText("Mostra"), { target: { value: "10" } });
    expect(screen.getByLabelText("Mostra")).toHaveValue("10");
    expect(usernames()).toHaveLength(4);
  });

  test("page size slices the filtered rows before the table", async () => {
    const manyUsers = Array.from({ length: 12 }, (_, index) => ({
      id: index + 1,
      username: `user${String(index + 1).padStart(2, "0")}`,
      full_name: null,
      source_uid: null,
      is_active: true,
      last_seen_snapshot_id: null,
    }));
    mockGetNasUsersForUsersSection.mockResolvedValue(manyUsers);
    mockGetEffectivePermissions.mockResolvedValue([]);
    render(<UsersPage />);
    await waitFor(() => expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token"));
    await waitFor(() => expect(metric("Utenti NAS")).toBe("12"));
    expect(screen.getByLabelText("Mostra")).toHaveValue("30");
    expect(screen.getByText("Pagina 1 di 2")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Mostra"), { target: { value: "10" } });
    await screen.findByText("Pagina 1 di 1");
    expect(usernames()).toHaveLength(10);
  });

  test("initial and updated q search params seed the search term", async () => {
    mockUseSearchParams.mockReturnValue(searchParams("  mario "));
    const { rerender } = render(<UsersPage />);
    await waitFor(() => expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token"));
    await waitFor(() => expect(metric("Utenti NAS")).toBe("4"));

    expect(screen.getByLabelText("Cerca")).toHaveValue("mario");
    await waitFor(() => expect(usernames()).toEqual(["mrossi"]));

    mockUseSearchParams.mockReturnValue(searchParams(" verdi "));
    rerender(<UsersPage />);
    await waitFor(() => expect(screen.getByLabelText("Cerca")).toHaveValue("verdi"));
    await waitFor(() => expect(usernames()).toEqual(["gverdi"]));
  });

  test("row click opens the detail modal and every close path resets it", async () => {
    await renderLoaded();

    fireEvent.click(bodyRows()[0]);
    await screen.findByTestId("user-detail-panel");
    expect(detailPanelProps).toHaveBeenLastCalledWith({ userId: 1, compact: true });
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByText("Dettaglio utente")).toBeInTheDocument();
    expect(screen.getByText("Vista rapida operativa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri pagina completa" })).toHaveAttribute("href", "/nas-control/users/1");

    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByTestId("user-detail-panel")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("user-detail-panel")).not.toBeInTheDocument());
    expect(document.body.style.overflow).toBe("");

    fireEvent.click(bodyRows()[2]);
    await screen.findByTestId("user-detail-panel");
    expect(screen.getByRole("link", { name: "Apri pagina completa" })).toHaveAttribute("href", "/nas-control/users/3");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio utente" }));
    await waitFor(() => expect(screen.queryByTestId("user-detail-panel")).not.toBeInTheDocument());

    fireEvent.click(bodyRows()[1]);
    await screen.findByTestId("user-detail-panel");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    await waitFor(() => expect(screen.queryByTestId("user-detail-panel")).not.toBeInTheDocument());

    fireEvent.click(bodyRows()[3]);
    await screen.findByTestId("user-detail-panel");
    expect(detailPanelProps).toHaveBeenLastCalledWith({ userId: 4, compact: true });
    fireEvent.click(screen.getByRole("button", { name: "Chiudi pannello" }));
    await waitFor(() => expect(screen.queryByTestId("user-detail-panel")).not.toBeInTheDocument());
    expect(document.body.style.overflow).toBe("");
  });

  test("shows the error message from a failed load", async () => {
    mockGetEffectivePermissions.mockRejectedValue(new Error("boom"));
    render(<UsersPage />);

    await screen.findByText("boom");
    expect(mockGetNasUsersForUsersSection).toHaveBeenCalledWith("token");
    expect(mockGetNasGroups).toHaveBeenCalledWith("token");
    expect(metric("Utenti NAS")).toBe("0");
    expect(screen.getByText("Nessun utente trovato")).toBeInTheDocument();
  });

  test("falls back to the default error text for non-Error failures", async () => {
    mockGetNasGroups.mockRejectedValue("offline");
    render(<UsersPage />);

    await screen.findByText("Errore caricamento utenti");
    expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token");
    expect(usernames()).toHaveLength(0);
  });

  test("skips loading without a stored token", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    render(<UsersPage />);

    await waitFor(() => expect(mockGetStoredAccessToken).toHaveBeenCalled());
    await screen.findByText("Nessun utente trovato");
    expect(mockGetNasUsersForUsersSection).not.toHaveBeenCalled();
    expect(mockGetNasGroups).not.toHaveBeenCalled();
    expect(mockGetEffectivePermissions).not.toHaveBeenCalled();
    expect(metric("Utenti NAS")).toBe("0");
    expect(metric("Con accessi")).toBe("0");
  });
});
