import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import EffectivePermissionsPage from "@/app/nas-control/effective-permissions/page";

const mockGetStoredAccessToken = vi.fn();
const mockGetEffectivePermissions = vi.fn();
const mockCalculatePermissionPreview = vi.fn();
const mockUseDomainData = vi.fn();
const protectedPageProps = vi.fn();

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    title,
    description,
    breadcrumb,
  }: {
    children: ReactNode;
    title: string;
    description: string;
    breadcrumb: string;
  }) => {
    protectedPageProps({ title, description, breadcrumb });
    return <>{children}</>;
  },
}));

vi.mock("@/hooks/use-domain-data", () => ({
  useDomainData: () => mockUseDomainData(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  getEffectivePermissions: (...args: unknown[]) => mockGetEffectivePermissions(...args),
  calculatePermissionPreview: (...args: unknown[]) => mockCalculatePermissionPreview(...args),
}));

const users = [
  { id: 1, username: "mrossi" },
  { id: 2, username: "lbianchi" },
];
const groups = [
  { id: 10, name: "administrators" },
  { id: 11, name: "contabilita" },
];
const shares = [
  { id: 100, name: "EmailSaver" },
  { id: 101, name: "Progetti" },
];

const permissions = [
  { id: 1, nas_user_id: 1, share_id: 100, can_read: true, can_write: true, is_denied: false, source_summary: "group:administrators:write:allow" },
  { id: 2, nas_user_id: 2, share_id: 101, can_read: true, can_write: false, is_denied: false, source_summary: "user:lbianchi:read:allow" },
  { id: 3, nas_user_id: 1, share_id: 101, can_read: false, can_write: false, is_denied: true, source_summary: "group:contabilita:read:deny" },
  { id: 4, nas_user_id: 99, share_id: 999, can_read: false, can_write: false, is_denied: false, source_summary: "none" },
];

function domain(overrides: Partial<{ users: unknown[]; groups: unknown[]; shares: unknown[]; error: string | null }> = {}) {
  return { users, groups, shares, error: null, ...overrides };
}

function tableBodyRows(): HTMLElement[] {
  const table = screen.getAllByRole("table")[0];
  return within(table).getAllByRole("row").slice(1);
}

function rowTexts(): string[][] {
  return tableBodyRows().map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent ?? ""));
}

async function renderLoaded() {
  render(<EffectivePermissionsPage />);
  await waitFor(() => expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token"));
  await screen.findByText("Utente NAS");
  await waitFor(() => expect(screen.getAllByText("mrossi").length).toBeGreaterThan(1));
}

describe("EffectivePermissionsPage characterization (R320)", () => {
  beforeEach(() => {
    mockGetStoredAccessToken.mockReset().mockReturnValue("token");
    mockGetEffectivePermissions.mockReset().mockResolvedValue(permissions);
    mockCalculatePermissionPreview.mockReset();
    mockUseDomainData.mockReset().mockReturnValue(domain());
    protectedPageProps.mockReset();
  });

  test("renders protected page props, metrics and persisted rows with mapped labels and fallbacks", async () => {
    await renderLoaded();

    expect(protectedPageProps).toHaveBeenLastCalledWith({
      title: "Permessi effettivi",
      description: "Ultimo snapshot persistito e simulazione guidata del motore di calcolo permessi.",
      breadcrumb: "NAS Control",
    });

    const metric = (sub: string) => screen.getByText(sub).previousElementSibling?.textContent;
    expect(metric("Record persistiti nell’ultimo snapshot")).toBe("4");
    expect(metric("Utenti con accesso in lettura")).toBe("2");
    expect(metric("Utenti con accesso in scrittura")).toBe("1");
    expect(metric("Record con deny esplicito")).toBe("1");

    expect(rowTexts()).toEqual([
      ["mrossi", "EmailSaver", "R+W", "✓", "✓", "—", "group:administrators:write:allow"],
      ["lbianchi", "Progetti", "Lettura", "✓", "—", "—", "user:lbianchi:read:allow"],
      ["mrossi", "Progetti", "Negato", "—", "—", "✗", "group:contabilita:read:deny"],
      ["99", "999", "Nessun accesso", "—", "—", "—", "none"],
    ]);

    const firstCells = within(tableBodyRows()[0]).getAllByRole("cell");
    expect(firstCells[3].querySelector("span")).toHaveClass("font-medium", "text-green-600");
    expect(firstCells[5].querySelector("span")).toHaveClass("text-gray-300");
    const deniedCells = within(tableBodyRows()[2]).getAllByRole("cell");
    expect(deniedCells[5].querySelector("span")).toHaveClass("font-medium", "text-red-500");
    expect(deniedCells[3].querySelector("span")).toHaveClass("text-gray-300");

    expect(screen.getByText("Nessuna preview disponibile")).toBeInTheDocument();
    expect(screen.queryByText(/Errore/)).not.toBeInTheDocument();
  });

  test("applies access filters and case-insensitive trimmed search", async () => {
    await renderLoaded();
    const accessSelect = screen.getByLabelText("Accesso");
    const search = screen.getByLabelText("Cerca");

    fireEvent.change(accessSelect, { target: { value: "read" } });
    await waitFor(() => expect(rowTexts().map((row) => row[0])).toEqual(["mrossi", "lbianchi"]));

    fireEvent.change(accessSelect, { target: { value: "write" } });
    await waitFor(() => expect(rowTexts().map((row) => row[2])).toEqual(["R+W"]));

    fireEvent.change(accessSelect, { target: { value: "denied" } });
    await waitFor(() => expect(rowTexts().map((row) => row[2])).toEqual(["Negato"]));

    fireEvent.change(accessSelect, { target: { value: "all" } });
    fireEvent.change(search, { target: { value: "  PROGETTI " } });
    await waitFor(() => expect(rowTexts().map((row) => row[0])).toEqual(["lbianchi", "mrossi"]));

    fireEvent.change(search, { target: { value: "DENY" } });
    await waitFor(() => expect(rowTexts().map((row) => row[2])).toEqual(["Negato"]));

    fireEvent.change(search, { target: { value: "nessuno-corrisponde" } });
    expect(await screen.findByText("Nessun permesso trovato")).toBeInTheDocument();
  });

  test("shows load errors from Error instances and the fallback message", async () => {
    mockGetEffectivePermissions.mockRejectedValueOnce(new Error("Backend non raggiungibile"));
    const { unmount } = render(<EffectivePermissionsPage />);
    expect(await screen.findByText("Backend non raggiungibile")).toBeInTheDocument();
    unmount();

    mockGetEffectivePermissions.mockRejectedValueOnce("boom");
    render(<EffectivePermissionsPage />);
    expect(await screen.findByText("Errore caricamento permessi")).toBeInTheDocument();
  });

  test("skips loading without token and shows the domain error", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    mockUseDomainData.mockReturnValue(domain({ users: [], groups: [], shares: [], error: "Dominio non disponibile" }));
    render(<EffectivePermissionsPage />);

    expect(await screen.findByText("Dominio non disponibile")).toBeInTheDocument();
    expect(await screen.findByText("Nessun permesso trovato")).toBeInTheDocument();
    expect(mockGetEffectivePermissions).not.toHaveBeenCalled();

    fireEvent.submit(screen.getByRole("button", { name: "Calcola preview" }).closest("form") as HTMLFormElement);
    expect(await screen.findByText("Accedi prima di eseguire una preview.")).toBeInTheDocument();
    expect(mockCalculatePermissionPreview).not.toHaveBeenCalled();
  });

  test("initializes defaults once domain data arrives and keeps subject aligned with type", async () => {
    mockUseDomainData.mockReturnValue(domain({ users: [], groups: [], shares: [] }));
    const { rerender } = render(<EffectivePermissionsPage />);
    await waitFor(() => expect(mockGetEffectivePermissions).toHaveBeenCalledTimes(1));
    await screen.findByText("99");

    mockUseDomainData.mockReturnValue(domain());
    rerender(<EffectivePermissionsPage />);

    await waitFor(() => expect(screen.getByLabelText("Utente")).toHaveValue("mrossi"));
    expect(screen.getByLabelText("Cartella")).toHaveValue("EmailSaver");
    expect(screen.getByLabelText("Gruppi utente")).toHaveValue("administrators");
    expect(screen.getByLabelText("Soggetto")).toHaveValue("administrators");

    fireEvent.change(screen.getByLabelText("Soggetto"), { target: { value: "contabilita" } });
    expect(screen.getByLabelText("Soggetto")).toHaveValue("contabilita");

    fireEvent.change(screen.getByLabelText("Tipo soggetto"), { target: { value: "user" } });
    await waitFor(() => expect(screen.getByLabelText("Soggetto")).toHaveValue("mrossi"));
    expect(
      within(screen.getByLabelText("Soggetto")).getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["mrossi", "lbianchi"]);

    const datalist = document.getElementById("available-groups");
    expect(Array.from(datalist?.querySelectorAll("option") ?? []).map((option) => option.getAttribute("value"))).toEqual([
      "administrators",
      "contabilita",
    ]);
  });

  test("keeps the subject while candidates are missing and realigns only when it leaves the list", async () => {
    const { rerender } = render(<EffectivePermissionsPage />);
    await waitFor(() => expect(screen.getByLabelText("Soggetto")).toHaveValue("administrators"));
    fireEvent.change(screen.getByLabelText("Soggetto"), { target: { value: "contabilita" } });

    mockUseDomainData.mockReturnValue(domain({ groups: [] }));
    rerender(<EffectivePermissionsPage />);
    await waitFor(() => expect(within(screen.getByLabelText("Soggetto")).queryAllByRole("option")).toEqual([]));

    mockUseDomainData.mockReturnValue(domain({ groups: [{ id: 12, name: "ufficio" }, { id: 11, name: "contabilita" }] }));
    rerender(<EffectivePermissionsPage />);
    await waitFor(() => expect(screen.getByLabelText("Soggetto")).toHaveValue("contabilita"));

    mockUseDomainData.mockReturnValue(domain({ groups: [{ id: 12, name: "ufficio" }] }));
    rerender(<EffectivePermissionsPage />);
    await waitFor(() => expect(screen.getByLabelText("Soggetto")).toHaveValue("ufficio"));
  });

  test("submits the preview payload and renders results", async () => {
    mockCalculatePermissionPreview.mockResolvedValue([
      { username: "lbianchi", share_name: "Progetti", can_read: true, can_write: false, is_denied: true, source_summary: "user:lbianchi:read:deny" },
      { username: "lbianchi", share_name: "EmailSaver", can_read: true, can_write: true, is_denied: false, source_summary: "group:contabilita:write:allow" },
    ]);
    await renderLoaded();
    await waitFor(() => expect(screen.getByLabelText("Soggetto")).toHaveValue("administrators"));

    fireEvent.change(screen.getByLabelText("Utente"), { target: { value: "lbianchi" } });
    fireEvent.change(screen.getByLabelText("Gruppi utente"), { target: { value: " contabilita, ,administrators " } });
    fireEvent.change(screen.getByLabelText("Cartella"), { target: { value: "Progetti" } });
    fireEvent.change(screen.getByLabelText("Livello permesso"), { target: { value: "read" } });
    fireEvent.click(screen.getByLabelText("Applica come deny"));
    fireEvent.click(screen.getByRole("button", { name: "Calcola preview" }));

    await waitFor(() => expect(mockCalculatePermissionPreview).toHaveBeenCalledTimes(1));
    expect(mockCalculatePermissionPreview).toHaveBeenCalledWith(
      "token",
      [{ username: "lbianchi", groups: ["contabilita", "administrators"] }],
      [
        {
          share_name: "Progetti",
          subject_type: "group",
          subject_name: "administrators",
          permission_level: "read",
          is_deny: true,
        },
      ],
    );

    await waitFor(() => expect(screen.queryByText("Nessuna preview disponibile")).not.toBeInTheDocument());
    const previewTable = screen.getAllByRole("table")[1];
    expect(
      within(previewTable)
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent)),
    ).toEqual([
      ["lbianchi", "Progetti", "Negato", "user:lbianchi:read:deny"],
      ["lbianchi", "EmailSaver", "R+W", "group:contabilita:write:allow"],
    ]);
  });

  test("shows preview errors from Error instances and the fallback, clearing them on success", async () => {
    mockCalculatePermissionPreview
      .mockRejectedValueOnce(new Error("Regola non valida"))
      .mockRejectedValueOnce(42)
      .mockResolvedValueOnce([]);
    await renderLoaded();
    const submit = screen.getByRole("button", { name: "Calcola preview" });

    fireEvent.click(submit);
    expect(await screen.findByText("Regola non valida")).toBeInTheDocument();

    fireEvent.click(submit);
    expect(await screen.findByText("Errore preview permessi")).toBeInTheDocument();

    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByText("Errore preview permessi")).not.toBeInTheDocument());
    expect(mockCalculatePermissionPreview).toHaveBeenCalledTimes(3);
    expect(screen.getByText("Nessuna preview disponibile")).toBeInTheDocument();
  });
});
