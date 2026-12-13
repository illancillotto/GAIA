import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import SharesPage from "@/app/nas-control/shares/page";

const mocks = vi.hoisted(() => ({
  token: vi.fn(),
  getShares: vi.fn(),
  getEffectivePermissions: vi.fn(),
  protectedPageProps: vi.fn(),
  params: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => mocks.params }));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, ...props }: { children: ReactNode; title: string; description: string; breadcrumb: string }) => {
    mocks.protectedPageProps(props);
    return <>{children}</>;
  },
}));

vi.mock("@/components/app/share-detail-panel", () => ({
  ShareDetailPanel: ({ shareId, compact, onClose }: { shareId: number; compact?: boolean; onClose: () => void }) => (
    <div data-testid="share-detail-panel">
      <span>{`panel-${shareId}-${String(compact)}`}</span>
      <button onClick={onClose} type="button">
        panel-close
      </button>
    </div>
  ),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => mocks.token() }));

vi.mock("@/lib/api", () => ({
  getShares: (...args: unknown[]) => mocks.getShares(...args),
  getEffectivePermissions: (...args: unknown[]) => mocks.getEffectivePermissions(...args),
}));

const share = (id: number, name: string, path: string, sector: string | null, description: string | null, snapshot: number | null) => ({
  id,
  name,
  path,
  parent_id: null,
  sector,
  description,
  last_seen_snapshot_id: snapshot,
});

const permission = (id: number, shareId: number, nasUserId: number, canRead: boolean, canWrite: boolean, isDenied: boolean) => ({
  id,
  snapshot_id: 1,
  nas_user_id: nasUserId,
  share_id: shareId,
  can_read: canRead,
  can_write: canWrite,
  is_denied: isDenied,
  source_summary: "",
});

const shares = [
  share(1, "Zeta", "/volume1/zeta", "Legale", "Pratiche legali", 7),
  share(2, "Alfa", "/volume1/alfa", null, null, null),
  share(3, "Èmail", "/volume1/emailsaver", "Ufficio", null, 3),
  share(4, "Beta", "/volume2/beta", null, "Archivio storico", 2),
];

const permissions = [
  permission(1, 1, 10, true, false, false),
  permission(2, 1, 10, false, true, false),
  permission(3, 1, 11, false, false, true),
  permission(4, 1, 12, false, false, true),
  permission(5, 2, 10, false, false, false),
  permission(6, 3, 13, false, true, false),
  permission(7, 99, 10, true, true, true),
];

function cardNames() {
  return screen.queryAllByRole("link", { name: "Apri pagina completa" }).map((link) => link.getAttribute("href"));
}

function cardButton(name: string) {
  return screen.getByText(name).closest("button") as HTMLButtonElement;
}

async function renderLoaded() {
  mocks.getShares.mockResolvedValue(shares);
  mocks.getEffectivePermissions.mockResolvedValue(permissions);
  const view = render(<SharesPage />);
  await screen.findByText("Zeta");
  return view;
}

describe("SharesPage characterization (R442)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.params = new URLSearchParams();
    mocks.token.mockReturnValue("token-1");
    document.body.style.overflow = "";
  });

  test("without a token it skips the API and renders zero metrics and the empty state", () => {
    mocks.token.mockReturnValue(null);
    render(<SharesPage />);

    expect(mocks.getShares).not.toHaveBeenCalled();
    expect(mocks.getEffectivePermissions).not.toHaveBeenCalled();
    expect(mocks.protectedPageProps).toHaveBeenCalledWith({
      title: "Cartelle condivise",
      description: "Catalogo delle share del NAS con indicatori di accesso, deny e classificazione settoriale.",
      breadcrumb: "NAS Control",
    });
    expect(screen.getByText("Nessuna cartella trovata")).toBeInTheDocument();
    expect(screen.getByText("Nessuna share corrisponde ai filtri selezionati.")).toBeInTheDocument();
    expect(screen.getByText("Ricerca su nome, path, settore e descrizione.")).toBeInTheDocument();
    expect(screen.getAllByText("0")).toHaveLength(4);
  });

  test("loads both APIs with the token and renders sorted cards with counts, badges and fallbacks", async () => {
    const { container } = await renderLoaded();

    expect(mocks.getShares).toHaveBeenCalledWith("token-1");
    expect(mocks.getEffectivePermissions).toHaveBeenCalledWith("token-1");
    expect(cardNames()).toEqual(["/nas-control/shares/2", "/nas-control/shares/4", "/nas-control/shares/3", "/nas-control/shares/1"]);

    const cards = Array.from(container.querySelectorAll("div.grid > button"));
    expect(cards.map((card) => card.textContent)).toEqual([
      "Alfa/volume1/alfa0 utenti·— snapshotApri pagina completa",
      "Beta/volume2/beta0 utenti·2 snapshotApri pagina completa",
      "Èmail/volume1/emailsaver1 utenti·3 snapshotApri pagina completaUfficio",
      "Zeta/volume1/zeta2 deny1 utenti·7 snapshotApri pagina completaLegale",
    ]);
    expect(screen.getByText("2 deny")).toBeInTheDocument();

    const metrics = Array.from(container.querySelectorAll(".surface-grid > *")).map((card) => card.textContent);
    expect(metrics[0]).toContain("Share NAS");
    expect(metrics[0]).toContain("4");
    expect(metrics[1]).toContain("Con settore");
    expect(metrics[1]).toContain("2");
    expect(metrics[2]).toContain("Con deny");
    expect(metrics[2]).toContain("1");
    expect(metrics[3]).toContain("Con utenti");
    expect(metrics[3]).toContain("2");
    expect(screen.queryByText(/Errore/)).not.toBeInTheDocument();
  });

  test("filters by sector presence and by search on name, path, sector and description", async () => {
    await renderLoaded();
    const select = screen.getByRole("combobox");
    const input = screen.getByPlaceholderText("Es. EmailSaver, /volume1, legali");

    fireEvent.change(select, { target: { value: "with-sector" } });
    expect(cardNames()).toEqual(["/nas-control/shares/3", "/nas-control/shares/1"]);
    fireEvent.change(select, { target: { value: "without-sector" } });
    expect(cardNames()).toEqual(["/nas-control/shares/2", "/nas-control/shares/4"]);
    fireEvent.change(select, { target: { value: "all" } });
    expect(cardNames()).toHaveLength(4);

    const search = async (value: string, expected: string[]) => {
      fireEvent.change(input, { target: { value } });
      await waitFor(() => expect(cardNames()).toEqual(expected.map((id) => `/nas-control/shares/${id}`)));
    };

    await search("  ALFA ", ["2"]);
    await search("volume2", ["4"]);
    await search("ufficio", ["3"]);
    await search("storico", ["4"]);
    await search("volume1", ["2", "3", "1"]);
    await search("   ", ["2", "4", "3", "1"]);

    fireEvent.change(select, { target: { value: "without-sector" } });
    await search("volume1", ["2"]);

    fireEvent.change(input, { target: { value: "nessuna" } });
    await screen.findByText("Nessuna cartella trovata");
  });

  test("initialises and resyncs the search term from the trimmed q parameter", async () => {
    mocks.getShares.mockResolvedValue(shares);
    mocks.getEffectivePermissions.mockResolvedValue(permissions);
    mocks.params = new URLSearchParams("q=%20beta%20");
    const { rerender } = render(<SharesPage />);
    const input = screen.getByPlaceholderText("Es. EmailSaver, /volume1, legali");

    expect(input).toHaveValue("beta");
    await waitFor(() => expect(cardNames()).toEqual(["/nas-control/shares/4"]));

    mocks.params = new URLSearchParams("q=legale");
    rerender(<SharesPage />);
    expect(input).toHaveValue("legale");
    await waitFor(() => expect(cardNames()).toEqual(["/nas-control/shares/1"]));
  });

  test("shows the API error message or the default for non-Error rejections", async () => {
    mocks.getShares.mockRejectedValueOnce(new Error("NAS offline"));
    mocks.getEffectivePermissions.mockResolvedValue([]);
    const { unmount } = render(<SharesPage />);
    expect(await screen.findByText("NAS offline")).toHaveClass("text-sm", "text-red-600");
    unmount();

    mocks.getShares.mockResolvedValue([]);
    mocks.getEffectivePermissions.mockRejectedValueOnce("boom");
    render(<SharesPage />);
    expect(await screen.findByText("Errore caricamento share")).toBeInTheDocument();
  });

  test("opens the quick view, locks scroll and closes it via backdrop, buttons, panel and Escape", async () => {
    const addListener = vi.spyOn(window, "addEventListener");
    const removeListener = vi.spyOn(window, "removeEventListener");
    await renderLoaded();

    expect(screen.queryByTestId("share-detail-panel")).not.toBeInTheDocument();
    expect(addListener).not.toHaveBeenCalledWith("keydown", expect.any(Function));

    const openWith = (name: string) => {
      fireEvent.click(cardButton(name));
      expect(screen.getByTestId("share-detail-panel")).toBeInTheDocument();
      expect(document.body.style.overflow).toBe("hidden");
    };
    const expectClosed = () => {
      expect(screen.queryByTestId("share-detail-panel")).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe("");
    };

    openWith("Zeta");
    expect(screen.getByText("panel-1-true")).toBeInTheDocument();
    expect(screen.getByText("Dettaglio cartella")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Vista rapida operativa" })).toBeInTheDocument();
    expect(cardNames()).toContain("/nas-control/shares/1");
    expect(cardNames()).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio cartella" }));
    expectClosed();

    openWith("Alfa");
    expect(screen.getByText("panel-2-true")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expectClosed();

    openWith("Beta");
    fireEvent.click(screen.getByRole("button", { name: "panel-close" }));
    expectClosed();

    openWith("Èmail");
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByTestId("share-detail-panel")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expectClosed();
    const handler = addListener.mock.calls.find(([type]) => type === "keydown")?.[1];
    expect(removeListener).toHaveBeenCalledWith("keydown", handler);
  });

  test("the card link to the full page does not open the quick view", async () => {
    await renderLoaded();
    const link = screen.getAllByRole("link", { name: "Apri pagina completa" })[0];
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(screen.queryByTestId("share-detail-panel")).not.toBeInTheDocument();
  });

  test("Suspense wrapper renders the content", async () => {
    await renderLoaded();
    expect(screen.queryByText("Caricamento cartelle NAS...")).not.toBeInTheDocument();
  });
});
