import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import GroupsPage from "@/app/nas-control/groups/page";

const mockGetStoredAccessToken = vi.fn();
const mockGetNasGroups = vi.fn();
const mockGetEffectivePermissions = vi.fn();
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

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  getNasGroups: (...args: unknown[]) => mockGetNasGroups(...args),
  getEffectivePermissions: (...args: unknown[]) => mockGetEffectivePermissions(...args),
}));

const groups = [
  { id: 1, name: "protocollo", description: "Ufficio Protocollo", last_seen_snapshot_id: 7 },
  { id: 2, name: "root", description: "Superuser", last_seen_snapshot_id: 3 },
  { id: 3, name: "Contabilita", description: null, last_seen_snapshot_id: null },
  { id: 4, name: "users", description: "System default group", last_seen_snapshot_id: 2 },
  { id: 5, name: "http", description: null, last_seen_snapshot_id: null },
  { id: 6, name: "payment", description: "Web services account", last_seen_snapshot_id: null },
  { id: 7, name: "administrators", description: "Amministratori di dominio", last_seen_snapshot_id: 5 },
];

const permissions = [
  { id: 1, nas_user_id: 1, can_read: true, can_write: false, source_summary: "group:administrators:read:allow" },
  { id: 2, nas_user_id: 1, can_read: false, can_write: true, source_summary: "group:administrators:write:allow" },
  { id: 3, nas_user_id: 2, can_read: false, can_write: true, source_summary: "group:administrators:write:allow" },
  { id: 4, nas_user_id: 3, can_read: true, can_write: false, source_summary: "group:administrators:read:allow" },
  { id: 5, nas_user_id: 4, can_read: false, can_write: false, source_summary: "group:administrators:none" },
  { id: 6, nas_user_id: 5, can_read: true, can_write: true, source_summary: "group:protocollo:write:allow" },
  { id: 7, nas_user_id: 6, can_read: true, can_write: true, source_summary: "user:mrossi:write:allow" },
];

type CardSummary = {
  name: string;
  description: string;
  kind: string;
  snapshot: string;
  stats: string[];
  footer: string;
};

function cards(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>("div.grid.gap-4 > article"));
}

function summarize(card: HTMLElement): CardSummary {
  const paragraphs = card.querySelectorAll("p");
  const badges = card.querySelectorAll("span");
  const rows = within(card).getAllByRole("row");
  return {
    name: paragraphs[0].textContent ?? "",
    description: paragraphs[1].textContent ?? "",
    kind: badges[0].textContent ?? "",
    snapshot: badges[1].textContent ?? "",
    stats: within(rows[1]).getAllByRole("cell").map((cell) => cell.textContent ?? ""),
    footer: card.lastElementChild?.textContent ?? "",
  };
}

function cardNames(): string[] {
  return cards().map((card) => summarize(card).name);
}

function metric(label: string): string | null | undefined {
  const card = Array.from(document.querySelectorAll(".metric-card")).find(
    (element) => element.firstElementChild?.textContent === label,
  );
  return card?.children[1].textContent;
}

async function renderLoaded() {
  render(<GroupsPage />);
  await waitFor(() => expect(mockGetNasGroups).toHaveBeenCalledWith("token"));
  await waitFor(() => expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token"));
  await waitFor(() => expect(metric("Gruppi operativi")).toBe("4"));
  await screen.findByText("administrators");
}

describe("GroupsPage characterization (R333)", () => {
  beforeEach(() => {
    mockGetStoredAccessToken.mockReset().mockReturnValue("token");
    mockGetNasGroups.mockReset().mockResolvedValue(groups);
    mockGetEffectivePermissions.mockReset().mockResolvedValue(permissions);
    protectedPageProps.mockReset();
  });

  test("renders protected page props, metrics and default operational rows with permission stats", async () => {
    await renderLoaded();

    expect(protectedPageProps).toHaveBeenLastCalledWith({
      title: "Gruppi NAS",
      description: "Vista dei gruppi presenti nel dominio sincronizzato con focus operativo sui gruppi utili all’audit.",
      breadcrumb: "NAS Control",
    });
    expect(mockGetNasGroups).toHaveBeenCalledTimes(1);
    expect(mockGetEffectivePermissions).toHaveBeenCalledTimes(1);

    expect(metric("Gruppi operativi")).toBe("4");
    expect(metric("Gruppi di sistema")).toBe("3");
    expect(metric("Con snapshot")).toBe("4");
    expect(metric("Con descrizione")).toBe("5");
    expect(metric("Senza snapshot")).toBe("3");
    expect(screen.queryByText("boom")).not.toBeInTheDocument();

    expect(cards().map(summarize)).toEqual([
      {
        name: "administrators",
        description: "Amministratori di dominio",
        kind: "Operativo",
        snapshot: "Presente",
        stats: ["1", "1", "1"],
        footer: "Ultimo snapshot: 5",
      },
      {
        name: "Contabilita",
        description: "Descrizione non disponibile",
        kind: "Operativo",
        snapshot: "Da verificare",
        stats: ["0", "0", "0"],
        footer: "Ultimo snapshot: —",
      },
      {
        name: "protocollo",
        description: "Ufficio Protocollo",
        kind: "Operativo",
        snapshot: "Presente",
        stats: ["0", "0", "1"],
        footer: "Ultimo snapshot: 7",
      },
    ]);

    const [adminCard, contabilitaCard] = cards();
    const adminBadges = adminCard.querySelectorAll("span");
    expect(adminBadges[0]).toHaveClass("bg-[#EAF3E8]", "text-[#1D4E35]");
    expect(adminBadges[1]).toHaveClass("bg-green-50", "text-green-700");
    expect(contabilitaCard.querySelectorAll("span")[1]).toHaveClass("bg-amber-50", "text-amber-700");
  });

  test("scope and synology filters reveal system and service rows with their badges", async () => {
    await renderLoaded();

    fireEvent.click(screen.getByLabelText("Mostra gruppi Synology"));
    await waitFor(() => expect(cardNames()).toEqual(["administrators", "Contabilita", "http", "protocollo"]));
    const httpCard = cards()[2];
    expect(summarize(httpCard)).toEqual({
      name: "http",
      description: "Descrizione non disponibile",
      kind: "Servizio Synology",
      snapshot: "Da verificare",
      stats: ["0", "0", "0"],
      footer: "Ultimo snapshot: —",
    });
    expect(httpCard.querySelectorAll("span")[0]).toHaveClass("bg-gray-100", "text-gray-500");

    fireEvent.click(screen.getByLabelText("Mostra gruppi Synology"));
    fireEvent.change(screen.getByLabelText("Tipologia"), { target: { value: "all" } });
    await waitFor(() =>
      expect(cardNames()).toEqual(["administrators", "Contabilita", "protocollo", "root", "users"]),
    );
    const rootCard = cards()[3];
    expect(summarize(rootCard)).toEqual({
      name: "root",
      description: "Superuser",
      kind: "Tecnico / sistema",
      snapshot: "Presente",
      stats: ["0", "0", "0"],
      footer: "Ultimo snapshot: 3",
    });
    expect(rootCard.querySelectorAll("span")[0]).toHaveClass("bg-gray-100", "text-gray-500");
    expect(summarize(cards()[4]).kind).toBe("Tecnico / sistema");

    fireEvent.click(screen.getByLabelText("Mostra gruppi Synology"));
    await waitFor(() =>
      expect(cardNames()).toEqual(["administrators", "Contabilita", "http", "payment", "protocollo", "root", "users"]),
    );
    expect(summarize(cards()[3])).toEqual({
      name: "payment",
      description: "Web services account",
      kind: "Servizio Synology",
      snapshot: "Da verificare",
      stats: ["0", "0", "0"],
      footer: "Ultimo snapshot: —",
    });

    fireEvent.change(screen.getByLabelText("Snapshot"), { target: { value: "with-snapshot" } });
    await waitFor(() => expect(cardNames()).toEqual(["administrators", "protocollo", "root", "users"]));

    fireEvent.change(screen.getByLabelText("Snapshot"), { target: { value: "without-snapshot" } });
    await waitFor(() => expect(cardNames()).toEqual(["Contabilita", "http", "payment"]));

    fireEvent.change(screen.getByLabelText("Snapshot"), { target: { value: "all" } });
    await waitFor(() => expect(cardNames()).toHaveLength(7));
  });

  test("search matches trimmed case-insensitive name or description and shows the empty state", async () => {
    await renderLoaded();

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "  PROTO " } });
    await waitFor(() => expect(cardNames()).toEqual(["protocollo"]));

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "amministratori" } });
    await waitFor(() => expect(cardNames()).toEqual(["administrators"]));

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "inesistente" } });
    await screen.findByText("Nessun gruppo trovato");
    expect(screen.getByText("Nessun gruppo corrisponde ai filtri selezionati.")).toBeInTheDocument();
    expect(cards()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "   " } });
    await waitFor(() => expect(cardNames()).toEqual(["administrators", "Contabilita", "protocollo"]));
  });

  test("shows the error message from a failed load", async () => {
    mockGetEffectivePermissions.mockRejectedValue(new Error("boom"));
    render(<GroupsPage />);

    await screen.findByText("boom");
    expect(mockGetNasGroups).toHaveBeenCalledWith("token");
    expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token");
    expect(metric("Gruppi operativi")).toBe("0");
    expect(cards()).toHaveLength(0);
    expect(screen.getByText("Nessun gruppo trovato")).toBeInTheDocument();
  });

  test("falls back to the default error text for non-Error failures", async () => {
    mockGetNasGroups.mockRejectedValue("offline");
    render(<GroupsPage />);

    await screen.findByText("Errore caricamento gruppi");
    expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token");
    expect(cards()).toHaveLength(0);
  });

  test("skips loading without a stored token", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    render(<GroupsPage />);

    await waitFor(() => expect(mockGetStoredAccessToken).toHaveBeenCalled());
    await screen.findByText("Nessun gruppo trovato");
    expect(mockGetNasGroups).not.toHaveBeenCalled();
    expect(mockGetEffectivePermissions).not.toHaveBeenCalled();
    expect(metric("Gruppi operativi")).toBe("0");
    expect(metric("Senza snapshot")).toBe("0");
  });
});
