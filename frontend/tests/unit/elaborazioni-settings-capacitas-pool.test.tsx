import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniSettingsWorkspace } from "@/components/elaborazioni/settings-workspace";
import { formatDateTime } from "@/lib/presentation";
import type { CapacitasCredential } from "@/types/api";

const apiMocks = vi.hoisted(() => ({
  createBonificaOristaneseCredential: vi.fn(),
  createCapacitasCredential: vi.fn(),
  createElaborazioneCredentialTestWebSocket: vi.fn(),
  deleteBonificaOristaneseCredential: vi.fn(),
  deleteCapacitasCredential: vi.fn(),
  deleteElaborazioneCredential: vi.fn(),
  getElaborazioneBatches: vi.fn(),
  getElaborazioneCredentialTest: vi.fn(),
  getElaborazioneCredentials: vi.fn(),
  listBonificaOristaneseCredentials: vi.fn(),
  listCapacitasCredentials: vi.fn(),
  releaseElaborazioneCredentials: vi.fn(),
  saveElaborazioneCredentials: vi.fn(),
  startElaborazioneBatch: vi.fn(),
  testBonificaOristaneseCredential: vi.fn(),
  testCapacitasCredential: vi.fn(),
  testElaborazioneCredentials: vi.fn(),
  updateBonificaOristaneseCredential: vi.fn(),
  updateCapacitasCredential: vi.fn(),
  updateElaborazioneCredential: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number | null = null;
    detailData: unknown = null;
  },
  ...apiMocks,
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => "token" }));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

function capacitasCredential(id: number, overrides: Partial<CapacitasCredential> = {}): CapacitasCredential {
  return {
    id,
    label: `Capacitas ${id}`,
    username: `capacitas-${id}`,
    active: true,
    allowed_hours_start: 7,
    allowed_hours_end: 19,
    last_used_at: null,
    last_error: null,
    consecutive_failures: 0,
    created_at: "2026-08-20T08:00:00Z",
    updated_at: "2026-08-20T08:00:00Z",
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

async function openCapacitas(embedded: boolean): Promise<void> {
  render(<ElaborazioniSettingsWorkspace embedded={embedded} />);
  await waitFor(() => expect(apiMocks.listCapacitasCredentials).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Capacitas" }));
}

function poolArticle(): HTMLElement {
  return screen.getByText("Pool Capacitas", { selector: "p.text-lg" }).closest("article") as HTMLElement;
}

const USED_AT = "2026-08-20T09:00:00Z";
const POOL = [
  capacitasCredential(1, { active: false, consecutive_failures: 4, allowed_hours_start: 22, allowed_hours_end: 6 }),
  capacitasCredential(2, { last_error: "Login SSO rifiutato", last_used_at: USED_AT }),
  capacitasCredential(3, { last_used_at: USED_AT, consecutive_failures: 1 }),
  capacitasCredential(4),
];

describe("ElaborazioniSettingsWorkspace Capacitas pool table (characterization)", () => {
  beforeEach(() => {
    Object.values(apiMocks).forEach((mock) => mock.mockReset());
    apiMocks.getElaborazioneCredentials.mockResolvedValue({
      configured: false,
      credentials: [],
      default_credential: null,
      credential: null,
    });
    apiMocks.getElaborazioneBatches.mockResolvedValue([]);
    apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([]);
    apiMocks.createElaborazioneCredentialTestWebSocket.mockReturnValue(null);
  });

  test("renders headers, status, window, usage and failures per row", async () => {
    apiMocks.listCapacitasCredentials.mockResolvedValue(POOL);
    await openCapacitas(false);
    await screen.findByText("Capacitas 4");

    const article = poolArticle();
    expect(article).toHaveTextContent(
      "Account disponibili per la ricerca anagrafica `inVOLTURE`, con visibilita immediata su fascia oraria, utilizzo e fallimenti consecutivi.",
    );
    expect(within(article).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Label",
      "Username",
      "Stato",
      "Finestra",
      "Ultimo uso",
      "Fallimenti",
      "Azioni",
    ]);
    const cells = (id: number) =>
      within(screen.getByText(`Capacitas ${id}`, { selector: "td" }).closest("tr")!)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells(1)).toEqual(["Capacitas 1", "capacitas-1", "Disattiva", "22:00 - 06:00", formatDateTime(null), "4", "ModificaTestElimina"]);
    expect(cells(2)).toEqual([
      "Capacitas 2",
      "capacitas-2",
      "Attiva con warningLogin SSO rifiutato",
      "07:00 - 19:00",
      formatDateTime(USED_AT),
      "0",
      "ModificaTestElimina",
    ]);
    expect(cells(3)).toEqual(["Capacitas 3", "capacitas-3", "Operativa", "07:00 - 19:00", formatDateTime(USED_AT), "1", "ModificaTestElimina"]);
    expect(cells(4)).toEqual(["Capacitas 4", "capacitas-4", "Pronta", "07:00 - 19:00", formatDateTime(null), "0", "ModificaTestElimina"]);
    expect(screen.getByText("Login SSO rifiutato", { selector: "td p" })).toHaveAttribute("title", "Login SSO rifiutato");
  });

  test("shows embedded copy with loading and empty states", async () => {
    const list = deferred<CapacitasCredential[]>();
    apiMocks.listCapacitasCredentials.mockReturnValue(list.promise);
    await openCapacitas(true);

    expect(poolArticle()).toHaveTextContent(
      "Account disponibili per la ricerca anagrafica `inVOLTURE`, con fascia oraria, utilizzo e fallimenti consecutivi.",
    );
    expect(within(poolArticle()).getByText("Caricamento credenziali Capacitas.")).toBeInTheDocument();
    list.resolve([]);
    expect(await within(poolArticle()).findByText("Nessuna credenziale Capacitas configurata.")).toBeInTheDocument();
    expect(within(poolArticle()).queryByRole("table")).not.toBeInTheDocument();
  });

  test("wires edit, per-row test progress and delete confirmation", async () => {
    apiMocks.listCapacitasCredentials.mockResolvedValue(POOL);
    const testRun = deferred<{ ok: boolean; token: string | null; error: string | null }>();
    apiMocks.testCapacitasCredential.mockReturnValue(testRun.promise);
    await openCapacitas(false);
    await screen.findByText("Capacitas 4");

    const row = (id: number) => screen.getByText(`Capacitas ${id}`, { selector: "td" }).closest("tr")!;

    fireEvent.click(within(row(1)).getByRole("button", { name: "Modifica" }));
    expect(screen.getByPlaceholderText("Account principale")).toHaveValue("Capacitas 1");
    expect(screen.getByPlaceholderText("capacitas-user")).toHaveValue("capacitas-1");
    expect(screen.getByPlaceholderText("Lascia vuoto per non cambiarla")).toHaveValue("");
    apiMocks.updateCapacitasCredential.mockResolvedValue(POOL[0]);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna account" }));
    await waitFor(() =>
      expect(apiMocks.updateCapacitasCredential).toHaveBeenCalledWith("token", 1, {
        label: "Capacitas 1",
        username: "capacitas-1",
        password: undefined,
        active: false,
        allowed_hours_start: 22,
        allowed_hours_end: 6,
      }),
    );
    expect(apiMocks.updateCapacitasCredential).toHaveBeenCalledTimes(1);

    fireEvent.click(within(row(2)).getByRole("button", { name: "Test" }));
    expect(apiMocks.testCapacitasCredential).toHaveBeenCalledWith("token", 2);
    expect(within(row(2)).getByRole("button", { name: "Test..." })).toBeDisabled();
    expect(within(row(3)).getByRole("button", { name: "Test" })).toBeEnabled();
    testRun.resolve({ ok: true, token: null, error: null });
    expect(await screen.findByText("Connessione Capacitas confermata.")).toBeInTheDocument();
    expect(within(row(2)).getByRole("button", { name: "Test" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));

    fireEvent.click(within(row(3)).getByRole("button", { name: "Elimina" }));
    const dialog = screen.getByText("Conferma eliminazione").closest("div.fixed") as HTMLElement;
    expect(dialog).toHaveTextContent("Capacitas 3");
    apiMocks.deleteCapacitasCredential.mockResolvedValue(undefined);
    fireEvent.click(within(dialog).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(apiMocks.deleteCapacitasCredential).toHaveBeenCalledWith("token", 3));
  });

  test("disables edit and delete while a Capacitas save is in flight", async () => {
    apiMocks.listCapacitasCredentials.mockResolvedValue(POOL);
    const save = deferred<CapacitasCredential>();
    apiMocks.createCapacitasCredential.mockReturnValue(save.promise);
    await openCapacitas(true);
    await screen.findByText("Capacitas 4");

    fireEvent.change(screen.getByPlaceholderText("Account principale"), { target: { value: "Nuova" } });
    fireEvent.change(screen.getByPlaceholderText("capacitas-user"), { target: { value: "nuova" } });
    fireEvent.change(screen.getByPlaceholderText("Password Capacitas"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi account" }));

    const row = screen.getByText("Capacitas 2", { selector: "td" }).closest("tr")!;
    await waitFor(() => expect(within(row).getByRole("button", { name: "Modifica" })).toBeDisabled());
    expect(within(row).getByRole("button", { name: "Elimina" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Test" })).toBeEnabled();
    save.resolve(capacitasCredential(5));
    await waitFor(() =>
      expect(within(screen.getByText("Capacitas 2", { selector: "td" }).closest("tr")!).getByRole("button", { name: "Modifica" })).toBeEnabled(),
    );
  });
});
