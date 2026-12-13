import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ShareDetailPanel } from "@/components/app/share-detail-panel";

const mocks = vi.hoisted(() => ({
  token: vi.fn(),
  getEffectivePermissions: vi.fn(),
  domain: { users: [] as unknown[], shares: [] as unknown[] },
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => mocks.token() }));

vi.mock("@/lib/api", () => ({
  getEffectivePermissions: (...args: unknown[]) => mocks.getEffectivePermissions(...args),
}));

vi.mock("@/hooks/use-domain-data", () => ({ useDomainData: () => mocks.domain }));

const share = (id: number, name: string, sector: string | null, description: string | null) => ({
  id,
  name,
  path: `/volume1/${name.toLowerCase()}`,
  parent_id: null,
  sector,
  description,
  last_seen_snapshot_id: 1,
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

const permissions = [
  permission(1, 1, 10, true, false, false),
  permission(2, 1, 11, false, true, false),
  permission(3, 1, 12, false, false, true),
  permission(4, 1, 10, false, false, false),
  permission(5, 2, 10, false, false, false),
  permission(6, 9, 10, true, true, true),
];

function bodyRows() {
  const table = screen.getByRole("table");
  const [, body] = within(table).getAllByRole("rowgroup");
  return within(body).getAllByRole("row").map((row) =>
    within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent),
  );
}

describe("ShareDetailPanel", () => {
  beforeEach(() => {
    mocks.token.mockReset().mockReturnValue("token-1");
    mocks.getEffectivePermissions.mockReset().mockResolvedValue(permissions);
    mocks.domain = {
      users: [{ id: 10, username: "mario" }, { id: 11, username: "luisa" }],
      shares: [share(1, "Zeta", "Legale", "Pratiche legali"), share(2, "Alfa", null, null)],
    };
  });

  test("renders share header, filtered permissions and toggles users without access", async () => {
    const onClose = vi.fn();
    const { container } = render(<ShareDetailPanel onClose={onClose} shareId={1} />);

    expect(screen.getByRole("heading", { level: 3, name: "Zeta" })).toBeInTheDocument();
    expect(screen.getByText("Legale")).toBeInTheDocument();
    expect(screen.getByText("/volume1/zeta")).toBeInTheDocument();
    expect(screen.getByText("Pratiche legali")).toBeInTheDocument();
    expect(screen.getByText("Permessi effettivi")).toBeInTheDocument();

    await waitFor(() => expect(screen.getByRole("table")).toBeInTheDocument());
    expect(mocks.getEffectivePermissions).toHaveBeenCalledTimes(1);
    expect(mocks.getEffectivePermissions).toHaveBeenCalledWith("token-1");
    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Utente NAS",
      "Permesso",
      "Lettura",
      "Scrittura",
      "Deny",
      "Origine",
    ]);
    expect(bodyRows().map((row) => [row[0], row[2], row[3], row[4]])).toEqual([
      ["mario", "✓", "—", "—"],
      ["luisa", "—", "✓", "—"],
      ["12", "—", "—", "✗"],
    ]);
    expect(container.querySelector(".overflow-x-auto")?.className).toBe("overflow-x-auto");

    const toggle = screen.getByRole("checkbox", { name: "Mostra utenti senza accesso" });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(bodyRows()).toHaveLength(4);
    expect(bodyRows()[3].slice(0, 1).concat(bodyRows()[3].slice(2, 5))).toEqual(["mario", "—", "—", "—"]);

    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("uses compact scroll classes, hides the close button and shows defaults for missing sector/description", async () => {
    const { container } = render(<ShareDetailPanel compact shareId={2} />);

    expect(screen.getByRole("heading", { level: 3, name: "Alfa" })).toBeInTheDocument();
    expect(screen.getByText("Descrizione non disponibile")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Chiudi" })).not.toBeInTheDocument();
    expect(container.querySelector("h3")?.parentElement?.children).toHaveLength(1);

    await waitFor(() => expect(mocks.getEffectivePermissions).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText("I record disponibili risultano tutti senza accesso. Attivare il toggle per visualizzarli."),
    ).toBeInTheDocument();
    expect(screen.getByText("Nessun accesso visibile")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Mostra utenti senza accesso" }));
    expect(bodyRows()).toHaveLength(1);
    expect(container.querySelector(".overflow-x-auto")?.className).toBe(
      "overflow-x-auto max-h-[26rem] overflow-y-auto",
    );
  });

  test("shows the empty snapshot message when the share has no persisted permissions", async () => {
    mocks.getEffectivePermissions.mockResolvedValue([]);
    render(<ShareDetailPanel shareId={1} />);

    await waitFor(() => expect(mocks.getEffectivePermissions).toHaveBeenCalledTimes(1));
    expect(
      screen.getByText("Per questa cartella non risultano permessi persistiti nell’ultimo snapshot."),
    ).toBeInTheDocument();
  });

  test("renders the not-found state when the share is missing", async () => {
    render(<ShareDetailPanel shareId={404} />);

    expect(screen.getByText("Cartella non trovata")).toBeInTheDocument();
    expect(screen.getByText("La share richiesta non è disponibile nel dominio sincronizzato.")).toBeInTheDocument();
    expect(screen.queryByText("Permessi effettivi")).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.getEffectivePermissions).toHaveBeenCalledTimes(1));
  });

  test("skips loading without a stored token", async () => {
    mocks.token.mockReturnValue(null);
    render(<ShareDetailPanel shareId={1} />);

    await waitFor(() => expect(mocks.token).toHaveBeenCalled());
    expect(mocks.getEffectivePermissions).not.toHaveBeenCalled();
    expect(
      screen.getByText("Per questa cartella non risultano permessi persistiti nell’ultimo snapshot."),
    ).toBeInTheDocument();
  });

  test("shows the error message of a thrown Error", async () => {
    mocks.getEffectivePermissions.mockRejectedValue(new Error("Backend non raggiungibile"));
    const { container } = render(<ShareDetailPanel shareId={1} />);

    const message = await screen.findByText("Backend non raggiungibile");
    expect(message.tagName).toBe("P");
    expect(message.className).toBe("text-sm text-red-600");
    expect(container.firstElementChild?.firstElementChild).toBe(message);
  });

  test("falls back to the default error message for non-Error rejections", async () => {
    mocks.getEffectivePermissions.mockRejectedValue("boom");
    render(<ShareDetailPanel shareId={1} />);

    expect(await screen.findByText("Errore caricamento dettaglio share")).toBeInTheDocument();
  });
});
