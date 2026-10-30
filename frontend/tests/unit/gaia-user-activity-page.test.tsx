import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import GaiaUsersActivityPage from "@/app/gaia/users/attivita/page";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getPresenceSummary: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    getPresenceSummary: mocks.getPresenceSummary,
  };
});

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

describe("Gaia user activity page", () => {
  beforeEach(() => {
    mocks.getStoredAccessToken.mockReset();
    mocks.getPresenceSummary.mockReset();
    mocks.getStoredAccessToken.mockReturnValue("token");
  });

  test("renders recent user presence summary", async () => {
    mocks.getPresenceSummary.mockResolvedValue({
      window_minutes: 15,
      active_users: 2,
      visible_users: 1,
      by_module: [{ module_key: "operazioni", count: 2 }],
      items: [
        {
          user_id: 7,
          username: "mrossi",
          full_name: "Mario Rossi",
          role: "admin",
          module_key: "operazioni",
          route_label: "Operazioni",
          action_label: "Consultazione dashboard operativa",
          path: "/operazioni",
          visible: true,
          last_seen_at: "2026-06-29T10:00:00Z",
          minutes_since_last_seen: 1,
          last_login_at: "2026-06-29T09:00:00Z",
          recent_routes: [
            {
              path: "/operazioni",
              route_label: "Operazioni",
              module_key: "operazioni",
              seen_at: "2026-06-29T10:00:00Z",
            },
            {
              path: "/operazioni/attivita",
              route_label: "Operazioni / Attività",
              module_key: "operazioni",
              seen_at: "2026-06-29T09:58:00Z",
            },
          ],
          recent_actions: [
            {
              action_label: "Consultazione dashboard operativa",
              occurred_at: "2026-06-29T10:00:00Z",
            },
            {
              action_label: "Apertura lista attivita",
              occurred_at: "2026-06-29T09:59:00Z",
            },
          ],
        },
      ],
    });

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.getByText("Mario Rossi")).toBeInTheDocument();
    });

    expect(screen.getByText("Attività utenti GAIA")).toBeInTheDocument();
    expect(screen.getByText("operazioni: 2")).toBeInTheDocument();
    expect(screen.getByText("1 min fa")).toBeInTheDocument();
    expect(screen.getByText("Operazioni / Attività")).toBeInTheDocument();
    expect(screen.getByText("Consultazione dashboard operativa")).toBeInTheDocument();
    expect(screen.getByText("Percorso più frequente")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri pagina" })).toHaveAttribute("href", "/operazioni");
    expect(screen.getByRole("link", { name: "Vedi attività operatore" })).toHaveAttribute(
      "href",
      "/operazioni/attivita?operator_user_id=7",
    );
  });

  test("filters users by search term, module and route", async () => {
    mocks.getPresenceSummary.mockResolvedValue({
      window_minutes: 15,
      active_users: 2,
      visible_users: 1,
      by_module: [
        { module_key: "operazioni", count: 1 },
        { module_key: "wiki", count: 1 },
      ],
      items: [
        {
          user_id: 7,
          username: "mrossi",
          full_name: "Mario Rossi",
          role: "admin",
          module_key: "operazioni",
          route_label: "Operazioni",
          action_label: null,
          path: "/operazioni",
          visible: true,
          last_seen_at: "2026-06-29T10:00:00Z",
          minutes_since_last_seen: 1,
          last_login_at: "2026-06-29T09:00:00Z",
          recent_routes: [],
          recent_actions: [],
        },
        {
          user_id: 8,
          username: "lbianchi",
          full_name: "Luca Bianchi",
          role: "viewer",
          module_key: "wiki",
          route_label: "Wiki",
          action_label: "Consultazione pagina wiki",
          path: "/wiki",
          visible: false,
          last_seen_at: "2026-06-29T10:02:00Z",
          minutes_since_last_seen: 3,
          last_login_at: "2026-06-29T09:30:00Z",
          recent_routes: [],
          recent_actions: [
            {
              action_label: "Consultazione pagina wiki",
              occurred_at: "2026-06-29T10:02:00Z",
            },
          ],
        },
      ],
    });

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.getByText("Mario Rossi")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText("Utente, ruolo, modulo o path"), {
      target: { value: "luca" },
    });

    expect(screen.queryByText("Mario Rossi")).not.toBeInTheDocument();
    expect(screen.getByText("Luca Bianchi")).toBeInTheDocument();

    fireEvent.change(screen.getByDisplayValue("Tutti i moduli"), {
      target: { value: "operazioni" },
    });

    expect(screen.getByText("Nessun utente corrisponde ai filtri correnti.")).toBeInTheDocument();

    fireEvent.change(screen.getByDisplayValue("operazioni (1)"), {
      target: { value: "all" },
    });
    fireEvent.change(screen.getByDisplayValue("Tutti i percorsi"), {
      target: { value: "Wiki" },
    });

    expect(screen.getByText("Luca Bianchi")).toBeInTheDocument();
    expect(screen.queryByText("Mario Rossi")).not.toBeInTheDocument();
  });

  test("renders api error when summary load fails", async () => {
    mocks.getPresenceSummary.mockRejectedValue(new Error("backend KO"));

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.getByText("backend KO")).toBeInTheDocument();
    });
  });
});

type SyntheticItem = Record<string, unknown>;

function syntheticItem(overrides: SyntheticItem = {}): SyntheticItem {
  return {
    user_id: 100,
    username: "utente.sintetico",
    full_name: "Utente Sintetico",
    role: "viewer",
    module_key: "wiki",
    route_label: "Wiki",
    action_label: null,
    path: "/wiki",
    visible: true,
    last_seen_at: "2026-06-29T10:00:00Z",
    minutes_since_last_seen: 2,
    last_login_at: null,
    recent_routes: [],
    recent_actions: [],
    ...overrides,
  };
}

function syntheticSummary(items: SyntheticItem[], byModule: Array<{ module_key: string; count: number }>) {
  return {
    window_minutes: 15,
    active_users: items.length,
    visible_users: items.filter((item) => item.visible).length,
    by_module: byModule,
    items,
  };
}

function rowNames(): string[] {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("td p")?.textContent ?? row.textContent ?? "");
}

describe("Gaia user activity page characterization", () => {
  beforeEach(() => {
    mocks.getStoredAccessToken.mockReset();
    mocks.getPresenceSummary.mockReset();
    mocks.getStoredAccessToken.mockReturnValue("token");
  });

  test("renders empty window placeholders without module or route chips", async () => {
    mocks.getPresenceSummary.mockResolvedValue(syntheticSummary([], []));

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.queryByText("Aggiornamento…")).not.toBeInTheDocument();
    });
    expect(mocks.getPresenceSummary).toHaveBeenCalledWith("token", { windowMinutes: 15 });
    expect(screen.getByText("Attivi negli ultimi 15 minuti")).toBeInTheDocument();
    expect(screen.getByText("Nessuna attività registrata nella finestra corrente.")).toBeInTheDocument();
    expect(screen.getByText("Nessun modulo rilevato")).toBeInTheDocument();
    expect(screen.getByText("n/d")).toBeInTheDocument();
    expect(screen.getByText("Nessun percorso rilevato")).toBeInTheDocument();
    expect(screen.queryByText("Reset percorso")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Torna a utenti GAIA" })).toHaveAttribute("href", "/gaia/users");
  });

  test("skips the API call when no access token is stored", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.queryByText("Aggiornamento…")).not.toBeInTheDocument();
    });
    expect(mocks.getPresenceSummary).not.toHaveBeenCalled();
    expect(screen.getByText("Nessuna attività registrata nella finestra corrente.")).toBeInTheDocument();
  });

  test("uses the fallback message when the rejection is not an Error", async () => {
    mocks.getPresenceSummary.mockRejectedValue("offline");

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.getByText("Errore caricamento attività utenti")).toBeInTheDocument();
    });
  });

  test("clears a previous error and shows loading on manual refresh", async () => {
    let resolveSecond: (value: unknown) => void = () => undefined;
    mocks.getPresenceSummary
      .mockRejectedValueOnce(new Error("primo KO"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.getByText("primo KO")).toBeInTheDocument();
    });
    expect(screen.queryByText("Aggiornamento…")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna ora" }));

    expect(screen.getByText("Aggiornamento…")).toBeInTheDocument();
    expect(mocks.getPresenceSummary).toHaveBeenCalledTimes(2);

    resolveSecond(syntheticSummary([syntheticItem()], [{ module_key: "wiki", count: 1 }]));

    await waitFor(() => {
      expect(screen.getByText("Utente Sintetico")).toBeInTheDocument();
    });
    expect(screen.queryByText("primo KO")).not.toBeInTheDocument();
    expect(screen.queryByText("Aggiornamento…")).not.toBeInTheDocument();
  });

  test("polls every minute and ignores ticks after unmount", async () => {
    const callbacks: Array<() => void> = [];
    const setIntervalSpy = vi.spyOn(window, "setInterval").mockImplementation(((handler: () => void) => {
      callbacks.push(handler);
      return 4242;
    }) as unknown as typeof window.setInterval);
    const clearIntervalSpy = vi.spyOn(window, "clearInterval").mockImplementation(() => undefined);
    mocks.getPresenceSummary.mockResolvedValue(syntheticSummary([], []));

    try {
      const view = render(<GaiaUsersActivityPage />);

      await waitFor(() => {
        expect(mocks.getPresenceSummary).toHaveBeenCalledTimes(1);
      });
      expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 60_000);

      callbacks[0]();
      await waitFor(() => {
        expect(mocks.getPresenceSummary).toHaveBeenCalledTimes(2);
      });

      view.unmount();
      expect(clearIntervalSpy).toHaveBeenCalledWith(4242);

      callbacks[0]();
      await Promise.resolve();
      expect(mocks.getPresenceSummary).toHaveBeenCalledTimes(2);
    } finally {
      setIntervalSpy.mockRestore();
      clearIntervalSpy.mockRestore();
    }
  });

  test("renders row fallbacks, recent history slices and links", async () => {
    mocks.getPresenceSummary.mockResolvedValue(
      syntheticSummary(
        [
          syntheticItem({
            user_id: 201,
            username: "anonimo.sintetico",
            full_name: null,
            role: "operator",
            module_key: null,
            route_label: null,
            action_label: null,
            path: "relativo/senza-slash",
            visible: false,
            minutes_since_last_seen: 0,
            recent_routes: [
              { path: "/r0", route_label: "Rotta zero", module_key: null, seen_at: "2026-06-29T10:00:00Z" },
              { path: "/r1", route_label: null, module_key: null, seen_at: "2026-06-29T09:59:00Z" },
              { path: "/r2", route_label: "Rotta due", module_key: null, seen_at: "2026-06-29T09:58:00Z" },
              { path: "/r3", route_label: "Rotta tre", module_key: null, seen_at: "2026-06-29T09:57:00Z" },
              { path: "/r4", route_label: "Rotta quattro", module_key: null, seen_at: "2026-06-29T09:56:00Z" },
            ],
            recent_actions: [
              { action_label: "Azione zero", occurred_at: "2026-06-29T10:00:00Z" },
              { action_label: "Azione uno", occurred_at: "2026-06-29T09:59:00Z" },
              { action_label: "Azione due", occurred_at: "2026-06-29T09:58:00Z" },
              { action_label: "Azione tre", occurred_at: "2026-06-29T09:57:00Z" },
            ],
          }),
          syntheticItem({
            user_id: 202,
            username: "sintetico.due",
            full_name: "Seconda Persona",
            action_label: "Lettura pagina",
            minutes_since_last_seen: 5,
            recent_routes: [{ path: "/wiki", route_label: "Wiki", module_key: "wiki", seen_at: "2026-06-29T10:00:00Z" }],
            recent_actions: [{ action_label: "Lettura pagina", occurred_at: "2026-06-29T10:00:00Z" }],
          }),
        ],
        [{ module_key: "wiki", count: 1 }],
      ),
    );

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.getByText("Seconda Persona")).toBeInTheDocument();
    });

    const [firstRow, secondRow] = screen.getAllByRole("row").slice(1);
    const firstCells = within(firstRow).getAllByRole("cell");
    expect(firstCells[0]).toHaveTextContent("anonimo.sinteticoanonimo.sintetico · operator");
    expect(firstCells[1]).toHaveTextContent(/^n\/d$/);
    expect(firstCells[2].querySelectorAll("p")[0]).toHaveTextContent(/^relativo\/senza-slash$/);
    expect(Array.from(firstCells[2].querySelectorAll(":scope > div p")).map((node) => node.textContent)).toEqual([
      "/r1",
      "Rotta due",
      "Rotta tre",
    ]);
    expect(firstCells[3].querySelector("p")).toHaveTextContent("Nessuna azione esplicita");
    expect(Array.from(firstCells[3].querySelectorAll(":scope > div p")).map((node) => node.textContent)).toEqual([
      "Azione uno",
      "Azione due",
    ]);
    expect(firstCells[4]).toHaveTextContent(/^No$/);
    expect(firstCells[5].querySelectorAll("p")[0].textContent).toMatch(/^29\/06\/2026, \d{2}:\d{2}$/);
    expect(firstCells[5].querySelectorAll("p")[1]).toHaveTextContent(/^adesso$/);
    expect(within(firstCells[6]).getByRole("link", { name: "Apri pagina" })).toHaveAttribute("href", "/");
    expect(within(firstCells[6]).queryByRole("link", { name: "Vedi attività operatore" })).not.toBeInTheDocument();

    const secondCells = within(secondRow).getAllByRole("cell");
    expect(secondCells[0]).toHaveTextContent("Seconda Personasintetico.due · viewer");
    expect(secondCells[1]).toHaveTextContent(/^wiki$/);
    expect(secondCells[2].querySelector(":scope > div")).toBeNull();
    expect(secondCells[3].querySelector("p")).toHaveTextContent("Lettura pagina");
    expect(secondCells[3].querySelector(":scope > div")).toBeNull();
    expect(secondCells[4]).toHaveTextContent(/^Si$/);
    expect(secondCells[5].querySelectorAll("p")[1]).toHaveTextContent(/^5 min fa$/);
    expect(within(secondCells[6]).getByRole("link", { name: "Apri pagina" })).toHaveAttribute("href", "/wiki");
  });

  test("sorts route chips, filters by chip and resets the route filter", async () => {
    mocks.getPresenceSummary.mockResolvedValue(
      syntheticSummary(
        [
          syntheticItem({ user_id: 1, full_name: "Persona Beta", route_label: "Beta", path: "/beta" }),
          syntheticItem({ user_id: 2, full_name: "Persona Wiki Uno" }),
          syntheticItem({ user_id: 3, full_name: "Persona Alfa", route_label: null, path: "/alfa" }),
          syntheticItem({ user_id: 4, full_name: "Persona Wiki Due" }),
        ],
        [
          { module_key: "wiki", count: 4 },
          { module_key: "operazioni", count: 0 },
        ],
      ),
    );

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.getByText("Persona Beta")).toBeInTheDocument();
    });

    expect(screen.getByText("Più usato: wiki")).toBeInTheDocument();
    expect(screen.getByText("2 utenti nella finestra corrente")).toBeInTheDocument();
    expect(screen.getByText("operazioni: 0")).toBeInTheDocument();
    const chipLabels = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter((label) => label?.includes(" · "));
    expect(chipLabels).toEqual(["Wiki · 2", "/alfa · 1", "Beta · 1"]);
    expect(
      Array.from((screen.getByDisplayValue("Tutti i percorsi") as HTMLSelectElement).options).map((option) => option.textContent),
    ).toEqual(["Tutti i percorsi", "Wiki (2)", "/alfa (1)", "Beta (1)"]);

    fireEvent.click(screen.getByRole("button", { name: "/alfa · 1" }));

    expect(rowNames()).toEqual(["Persona Alfa"]);
    expect(screen.getByDisplayValue("/alfa (1)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset percorso" }));

    expect(rowNames()).toEqual(["Persona Beta", "Persona Wiki Uno", "Persona Alfa", "Persona Wiki Due"]);
    expect(screen.queryByRole("button", { name: "Reset percorso" })).not.toBeInTheDocument();
  });

  test("filters by tab visibility and by normalized search over nullable fields", async () => {
    mocks.getPresenceSummary.mockResolvedValue(
      syntheticSummary(
        [
          syntheticItem({ user_id: 11, full_name: "Persona Visibile", role: "admin", visible: true }),
          syntheticItem({
            user_id: 12,
            username: "nascosto.sintetico",
            full_name: null,
            role: "viewer",
            module_key: null,
            route_label: null,
            path: "/catasto/pratiche",
            visible: false,
          }),
        ],
        [{ module_key: "wiki", count: 1 }],
      ),
    );

    render(<GaiaUsersActivityPage />);

    await waitFor(() => {
      expect(screen.getByText("Persona Visibile")).toBeInTheDocument();
    });

    const visibility = screen.getByDisplayValue("Tutte");
    fireEvent.change(visibility, { target: { value: "visible" } });
    expect(rowNames()).toEqual(["Persona Visibile"]);

    fireEvent.change(visibility, { target: { value: "hidden" } });
    expect(rowNames()).toEqual(["nascosto.sintetico"]);

    fireEvent.change(visibility, { target: { value: "all" } });
    const search = screen.getByPlaceholderText("Utente, ruolo, modulo o path");
    fireEvent.change(search, { target: { value: "  CATASTO/PRAT  " } });
    expect(rowNames()).toEqual(["nascosto.sintetico"]);

    fireEvent.change(search, { target: { value: "admin" } });
    expect(rowNames()).toEqual(["Persona Visibile"]);

    fireEvent.change(search, { target: { value: "nessuna corrispondenza" } });
    expect(screen.getByText("Nessun utente corrisponde ai filtri correnti.")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "   " } });
    expect(rowNames()).toEqual(["Persona Visibile", "nascosto.sintetico"]);
  });
});
