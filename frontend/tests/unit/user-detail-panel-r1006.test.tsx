import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { UserDetailPanel } from "@/components/app/user-detail-panel";

const mockGetStoredAccessToken = vi.fn();
const mockGetNasUsersForUsersSection = vi.fn();
const mockGetNasGroups = vi.fn();
const mockGetShares = vi.fn();
const mockGetEffectivePermissions = vi.fn();
const mockGetReviews = vi.fn();

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  getNasUsersForUsersSection: (...args: unknown[]) => mockGetNasUsersForUsersSection(...args),
  getNasGroups: (...args: unknown[]) => mockGetNasGroups(...args),
  getShares: (...args: unknown[]) => mockGetShares(...args),
  getEffectivePermissions: (...args: unknown[]) => mockGetEffectivePermissions(...args),
  getReviews: (...args: unknown[]) => mockGetReviews(...args),
}));

// Synthetic NAS dataset: no real users, shares or reviews.
const users = [
  { id: 1, username: "mrossi", full_name: "Mario Rossi", email: null, source_uid: "1090", is_active: true, last_seen_snapshot_id: 5 },
  { id: 2, username: "lbianchi", full_name: null, email: null, source_uid: null, is_active: false, last_seen_snapshot_id: null },
  { id: 3, username: "gverdi", full_name: "Giulia Verdi", email: null, source_uid: "2001", is_active: true, last_seen_snapshot_id: 7 },
];

const groups = [
  { id: 21, name: "beta", description: null, last_seen_snapshot_id: 1 },
  { id: 22, name: "alpha", description: null, last_seen_snapshot_id: 1 },
];

const share = (id: number, name: string, path: string, parentId: number | null) => ({
  id,
  name,
  path,
  parent_id: parentId,
  sector: null,
  description: null,
  last_seen_snapshot_id: 1,
});

const shares = [
  share(10, "Root A", "/a", null),
  share(11, "Child A1", "/a/b", 10),
  share(12, "Root C", "/c", null),
  share(13, "Root D", "/d", null),
  share(14, "Root E", "/e", null),
  share(15, "Root F", "/f", null),
  share(16, "Root G", "/g", null),
];

const READ = { can_read: true, can_write: false, is_denied: false };
const WRITE = { can_read: true, can_write: true, is_denied: false };
const DENY = { can_read: false, can_write: false, is_denied: true };

const permission = (
  id: number,
  nasUserId: number,
  shareId: number,
  flags: { can_read: boolean; can_write: boolean; is_denied: boolean },
  sourceSummary: string,
) => ({ id, snapshot_id: 5, nas_user_id: nasUserId, share_id: shareId, ...flags, source_summary: sourceSummary });

const permissions = [
  permission(1, 1, 10, READ, "group:alpha:read:allow"),
  permission(2, 1, 11, WRITE, "group:alpha:write:allow, group:beta:read:allow"),
  permission(3, 1, 12, READ, "group:gamma:custom:allow"),
  permission(4, 1, 13, WRITE, "group:alpha:write:allow, group:delta:list:allow"),
  permission(5, 1, 14, WRITE, "group:alpha:write:allow, group:beta:write:allow"),
  permission(6, 1, 15, DENY, "user:mrossi:read:deny"),
  permission(8, 1, 16, WRITE, "group:alpha:write:allow"),
  permission(7, 2, 10, READ, "group:alpha:read:allow, group:beta:read:allow"),
];

const reviews = [
  { id: 31, snapshot_id: 4, nas_user_id: 1, share_id: 10, reviewer_user_id: 9, decision: "approved", note: "Accesso confermato" },
  { id: 32, snapshot_id: null, nas_user_id: 1, share_id: 999, reviewer_user_id: 8, decision: "revoked", note: null },
  { id: 33, snapshot_id: 6, nas_user_id: 1, share_id: 11, reviewer_user_id: 7, decision: "pending", note: "Da verificare" },
  { id: 34, snapshot_id: 6, nas_user_id: 2, share_id: 10, reviewer_user_id: 7, decision: "approved", note: null },
];

function mockLoadedData() {
  mockGetStoredAccessToken.mockReturnValue("token");
  mockGetNasUsersForUsersSection.mockResolvedValue(users);
  mockGetNasGroups.mockResolvedValue(groups);
  mockGetShares.mockResolvedValue(shares);
  mockGetEffectivePermissions.mockResolvedValue(permissions);
  mockGetReviews.mockResolvedValue(reviews);
}

function tabButton(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

function bodyRows(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>("table tbody tr"));
}

function badge(text: string): HTMLElement {
  return screen.getByText(text, { selector: "span" });
}

async function renderPanel(props: { userId: number; compact?: boolean; onClose?: () => void }) {
  const view = render(<UserDetailPanel {...props} />);
  await waitFor(() => expect(mockGetReviews).toHaveBeenCalledWith("token"));
  return view;
}

describe("UserDetailPanel (R1006 characterization)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadedData();
  });

  test("does not call the API without a stored token and shows the not-found state", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);

    render(<UserDetailPanel userId={1} />);

    expect(await screen.findByText("Utente non trovato")).toBeInTheDocument();
    expect(screen.getByText("Il record richiesto non è disponibile nel dominio sincronizzato.")).toBeInTheDocument();
    expect(mockGetNasUsersForUsersSection).not.toHaveBeenCalled();
    expect(mockGetNasGroups).not.toHaveBeenCalled();
    expect(mockGetShares).not.toHaveBeenCalled();
    expect(mockGetEffectivePermissions).not.toHaveBeenCalled();
    expect(mockGetReviews).not.toHaveBeenCalled();
  });

  test.each([
    ["an Error", new Error("Backend non raggiungibile"), "Backend non raggiungibile"],
    ["a non-Error value", "boom", "Errore caricamento dettaglio utente"],
  ])("shows the load error message when the API rejects with %s", async (_label, rejection, message) => {
    mockGetReviews.mockRejectedValue(rejection);

    render(<UserDetailPanel userId={1} />);

    const error = await screen.findByText(message);
    expect(error).toHaveClass("text-sm", "text-red-600");
    expect(screen.getByText("Utente non trovato")).toBeInTheDocument();
    expect(mockGetNasUsersForUsersSection).toHaveBeenCalledWith("token");
    expect(mockGetNasGroups).toHaveBeenCalledWith("token");
    expect(mockGetShares).toHaveBeenCalledWith("token");
    expect(mockGetEffectivePermissions).toHaveBeenCalledWith("token");
  });

  test("renders the full detail of a user with groups, anomalies, permissions, reviews and activity", async () => {
    const onClose = vi.fn();
    await renderPanel({ userId: 1, onClose });

    expect(await screen.findByRole("heading", { name: "Mario Rossi" })).toBeInTheDocument();
    expect(screen.queryByText("Utente non trovato")).not.toBeInTheDocument();
    expect(badge("Attivo")).toHaveClass("bg-green-50");
    expect(screen.getByText("@mrossi · UID 1090 · Snapshot 5")).toBeInTheDocument();
    expect(badge("alpha")).toHaveClass("bg-amber-50");
    expect(badge("beta")).toHaveClass("bg-blue-50");
    expect(screen.queryByText("gamma", { selector: "span.rounded-full" })).not.toBeInTheDocument();
    expect(screen.queryByText("Gruppi non dedotti")).not.toBeInTheDocument();
    const groupBadges = Array.from(document.querySelectorAll(".mt-3.flex.flex-wrap.gap-2 > span")).map((item) => item.textContent);
    expect(groupBadges).toEqual(["alpha", "beta"]);

    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    expect(screen.getByText("Permessi da origini multiple rilevati")).toBeInTheDocument();
    expect(
      screen.getByText(
        "3 cartelle hanno livelli di accesso derivanti da gruppi secondari. Verificare le origini nella colonna Origine e valutare una review.",
      ),
    ).toBeInTheDocument();
    const tabs = tabButton("Permessi effettivi").parentElement as HTMLElement;
    expect(tabs).toHaveClass("mt-4", "mb-4");
    expect(tabButton("Permessi effettivi")).toHaveClass("btn-primary");
    expect(tabButton("Review")).toHaveClass("btn-secondary");
    expect(tabButton("Attività")).toHaveClass("btn-secondary");

    const tableWrapper = document.querySelector("table")?.parentElement as HTMLElement;
    expect(tableWrapper.className).toBe("overflow-hidden rounded-xl border border-gray-100");
    expect(within(document.querySelector("thead") as HTMLElement).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Cartella",
      "Permesso",
      "Lettura",
      "Scrittura",
      "Deny",
      "Origine",
    ]);

    const rows = bodyRows();
    expect(rows.map((row) => row.querySelector("td span:last-child")?.textContent)).toEqual([
      "Root A",
      "Child A1",
      "Root C",
      "Root D",
      "Root E",
      "Root F",
      "Root G",
    ]);

    const [rootA, childA1, rootC, rootD, rootE, rootF, rootG] = rows;
    expect(rootA).not.toHaveClass("bg-amber-50");
    expect(rootA.querySelector("td div")).toHaveStyle({ paddingLeft: "0px" });
    expect(rootA.querySelector("td div")?.textContent).toBe("Root A");
    expect(within(rootA).getByText("Root A")).toHaveClass("font-medium", "text-gray-900");
    expect(within(rootA).queryByText("↑")).not.toBeInTheDocument();
    expect(within(rootA).queryByText("!")).not.toBeInTheDocument();
    expect(within(rootA).getAllByRole("cell").slice(2, 5).map((cell) => cell.textContent)).toEqual(["✓", "—", "—"]);

    expect(childA1).toHaveClass("bg-amber-50");
    expect(childA1.querySelector("td div")).toHaveStyle({ paddingLeft: "16px" });
    expect(within(childA1).getByText("↳")).toHaveClass("select-none", "text-gray-300");
    expect(within(childA1).getByText("Child A1")).toHaveClass("text-sm", "text-gray-700");
    expect(within(childA1).getByText("↑")).toHaveAttribute(
      "title",
      "Livello di accesso superiore alla cartella padre. Verificare l'origine.",
    );
    expect(within(childA1).getByText("!")).toHaveClass("text-amber-800");
    expect(within(childA1).getAllByRole("cell").slice(2, 5).map((cell) => cell.textContent)).toEqual(["✓", "✓", "—"]);

    expect(rootC).not.toHaveClass("bg-amber-50");
    expect(rootD).toHaveClass("bg-amber-50");
    expect(rootE).toHaveClass("bg-amber-50");
    expect(rootG).not.toHaveClass("bg-amber-50");
    expect(within(rootF).getAllByRole("cell").slice(2, 5).map((cell) => cell.textContent)).toEqual(["—", "—", "✗"]);

    fireEvent.click(tabButton("Review"));
    expect(tabButton("Review")).toHaveClass("btn-primary");
    expect(tabButton("Permessi effettivi")).toHaveClass("btn-secondary");
    expect(document.querySelector("table")).toBeNull();
    const reviewList = screen.getByText("Root A").closest(".space-y-3") as HTMLElement;
    expect(reviewList.className).toBe("space-y-3");
    const reviewCards = Array.from(reviewList.children) as HTMLElement[];
    expect(reviewCards).toHaveLength(3);
    expect(within(reviewCards[0]).getByText("Snapshot #4 · Reviewer #9")).toBeInTheDocument();
    expect(within(reviewCards[0]).getByText("approved")).toHaveClass("bg-green-50");
    expect(within(reviewCards[0]).getByText("Accesso confermato")).toBeInTheDocument();
    expect(within(reviewCards[1]).getByText("999")).toBeInTheDocument();
    expect(within(reviewCards[1]).getByText("Snapshot #— · Reviewer #8")).toBeInTheDocument();
    expect(within(reviewCards[1]).getByText("revoked")).toHaveClass("bg-red-50");
    expect(within(reviewCards[1]).getByText("Nessuna nota disponibile.")).toBeInTheDocument();
    expect(within(reviewCards[2]).getByText("Child A1")).toBeInTheDocument();
    expect(within(reviewCards[2]).getByText("pending")).toHaveClass("bg-amber-50");

    fireEvent.click(tabButton("Attività"));
    expect(tabButton("Attività")).toHaveClass("btn-primary");
    expect(screen.getByText("Record ultimo snapshot: 5")).toBeInTheDocument();
    expect(screen.getByText("Permessi persistiti: 7")).toBeInTheDocument();
    expect(screen.getByText("Review associate: 3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Torna all’elenco utenti" })).toHaveAttribute("href", "/nas-control/users");
    expect(screen.queryByText("Accesso confermato")).not.toBeInTheDocument();
  });

  test("uses compact scroll containers, hides the close button and the back link", async () => {
    await renderPanel({ userId: 1, compact: true });

    await screen.findByRole("heading", { name: "Mario Rossi" });
    expect(screen.queryByRole("button", { name: "Chiudi" })).not.toBeInTheDocument();
    const tableWrapper = document.querySelector("table")?.parentElement as HTMLElement;
    expect(tableWrapper.className).toBe("overflow-hidden rounded-xl border border-gray-100 max-h-[26rem] overflow-y-auto");

    fireEvent.click(tabButton("Review"));
    const reviewList = screen.getByText("Root A").closest(".space-y-3") as HTMLElement;
    expect(reviewList.className).toBe("space-y-3 max-h-[26rem] overflow-y-auto pr-1");

    fireEvent.click(tabButton("Attività"));
    expect(screen.getByText("Review associate: 3")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  test("falls back to the username and placeholders and reports a single anomaly", async () => {
    await renderPanel({ userId: 2 });

    expect(await screen.findByRole("heading", { name: "lbianchi" })).toBeInTheDocument();
    expect(badge("Inattivo")).toHaveClass("bg-gray-100");
    expect(screen.getByText("@lbianchi · UID — · Snapshot —")).toBeInTheDocument();
    expect(badge("beta")).toHaveClass("bg-blue-50");
    expect(badge("alpha")).toHaveClass("bg-blue-50");
    expect(
      screen.getByText(
        "1 cartella ha un livello di accesso derivante da un gruppo secondario. Verificare le origini nella colonna Origine e valutare una review.",
      ),
    ).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(1);

    fireEvent.click(tabButton("Attività"));
    expect(screen.getByText("Record ultimo snapshot: —")).toBeInTheDocument();
    expect(screen.getByText("Permessi persistiti: 1")).toBeInTheDocument();
    expect(screen.getByText("Review associate: 1")).toBeInTheDocument();
  });

  test("shows the empty states for a user without groups, permissions and reviews", async () => {
    await renderPanel({ userId: 3 });

    expect(await screen.findByRole("heading", { name: "Giulia Verdi" })).toBeInTheDocument();
    expect(badge("Gruppi non dedotti")).toHaveClass("bg-gray-100");
    expect(screen.queryByText("Permessi da origini multiple rilevati")).not.toBeInTheDocument();
    expect(tabButton("Permessi effettivi").parentElement?.className).toBe("flex flex-wrap gap-2 mb-4");
    expect(screen.getByText("Nessun permesso effettivo")).toBeInTheDocument();
    expect(screen.getByText("Per questo utente non risultano record nel calcolo dell’ultimo snapshot.")).toBeInTheDocument();
    expect(document.querySelector("table")).toBeNull();

    fireEvent.click(tabButton("Review"));
    expect(screen.getByText("Nessuna review")).toBeInTheDocument();
    expect(screen.getByText("Non risultano review associate a questo utente.")).toBeInTheDocument();
    expect(screen.queryByText("Nessun permesso effettivo")).not.toBeInTheDocument();

    fireEvent.click(tabButton("Attività"));
    expect(screen.getByText("Record ultimo snapshot: 7")).toBeInTheDocument();
    expect(screen.getByText("Permessi persistiti: 0")).toBeInTheDocument();
    expect(screen.getByText("Review associate: 0")).toBeInTheDocument();
    expect(screen.queryByText("Nessuna review")).not.toBeInTheDocument();
  });
});
