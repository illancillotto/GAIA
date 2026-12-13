import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniSettingsWorkspace } from "@/components/elaborazioni/settings-workspace";
import type { BonificaOristaneseCredential } from "@/types/api";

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

function bonificaCredential(
  id: number,
  overrides: Partial<BonificaOristaneseCredential> = {},
): BonificaOristaneseCredential {
  return {
    id,
    label: `Bonifica ${id}`,
    login_identifier: `bonifica-${id}@example.test`,
    remember_me: false,
    active: true,
    last_used_at: null,
    last_authenticated_url: null,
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

async function openWhiteCompany(embedded: boolean): Promise<void> {
  render(<ElaborazioniSettingsWorkspace embedded={embedded} />);
  await waitFor(() => expect(apiMocks.listBonificaOristaneseCredentials).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "WhiteCompany" }));
}

const POOL = [
  bonificaCredential(1, { active: false, consecutive_failures: 4 }),
  bonificaCredential(2, { last_error: "CSRF token mancante", last_used_at: "2026-08-20T09:00:00Z" }),
  bonificaCredential(3, { last_authenticated_url: "https://bonifica.test/home", remember_me: true, active: false }),
];

describe("ElaborazioniSettingsWorkspace Bonifica pool table (characterization)", () => {
  beforeEach(() => {
    Object.values(apiMocks).forEach((mock) => mock.mockReset());
    apiMocks.getElaborazioneCredentials.mockResolvedValue({
      configured: false,
      credentials: [],
      default_credential: null,
      credential: null,
    });
    apiMocks.getElaborazioneBatches.mockResolvedValue([]);
    apiMocks.listCapacitasCredentials.mockResolvedValue([]);
    apiMocks.createElaborazioneCredentialTestWebSocket.mockReturnValue(null);
  });

  test("wires edit, per-row test progress and delete confirmation", async () => {
    apiMocks.listBonificaOristaneseCredentials.mockResolvedValue(POOL);
    const testRun = deferred<{ ok: boolean; authenticated_url: string | null; cookies: string | null; error: string | null }>();
    apiMocks.testBonificaOristaneseCredential.mockReturnValue(testRun.promise);
    await openWhiteCompany(false);
    await screen.findByText("Bonifica 3");

    const row = (id: number) => screen.getByText(`Bonifica ${id}`).closest("tr")!;

    fireEvent.click(within(row(3)).getByRole("button", { name: "Modifica" }));
    expect(screen.getByPlaceholderText("Account Bonifica primario")).toHaveValue("Bonifica 3");
    expect(screen.getByPlaceholderText("utente@example.local")).toHaveValue("bonifica-3@example.test");
    expect(screen.getByPlaceholderText("Lascia vuoto per non cambiarla")).toHaveValue("");
    const [activeBox, rememberBox] = screen.getAllByRole("checkbox");
    expect(activeBox).not.toBeChecked();
    expect(rememberBox).toBeChecked();
    apiMocks.updateBonificaOristaneseCredential.mockResolvedValue(POOL[2]);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna account" }));
    await waitFor(() =>
      expect(apiMocks.updateBonificaOristaneseCredential).toHaveBeenCalledWith("token", 3, {
        label: "Bonifica 3",
        login_identifier: "bonifica-3@example.test",
        password: undefined,
        remember_me: true,
        active: false,
      }),
    );
    expect(apiMocks.updateBonificaOristaneseCredential).toHaveBeenCalledTimes(1);

    fireEvent.click(within(row(1)).getByRole("button", { name: "Test" }));
    expect(apiMocks.testBonificaOristaneseCredential).toHaveBeenCalledWith("token", 1);
    const running = within(row(1)).getByRole("button", { name: "Test..." });
    expect(running).toBeDisabled();
    expect(within(row(2)).getByRole("button", { name: "Test" })).toBeEnabled();
    testRun.resolve({ ok: true, authenticated_url: null, cookies: null, error: null });
    expect(await screen.findByText("Connessione Bonifica confermata.")).toBeInTheDocument();
    expect(within(row(1)).getByRole("button", { name: "Test" })).toBeEnabled();

    fireEvent.click(within(row(2)).getByRole("button", { name: "Elimina" }));
    const dialog = screen.getByText("Conferma eliminazione").closest("div.fixed") as HTMLElement;
    expect(dialog).toHaveTextContent("Bonifica 2");
    apiMocks.deleteBonificaOristaneseCredential.mockResolvedValue(undefined);
    fireEvent.click(within(dialog).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(apiMocks.deleteBonificaOristaneseCredential).toHaveBeenCalledWith("token", 2));
  });

  test("disables edit and delete while a Bonifica save is in flight", async () => {
    apiMocks.listBonificaOristaneseCredentials.mockResolvedValue(POOL);
    const save = deferred<BonificaOristaneseCredential>();
    apiMocks.createBonificaOristaneseCredential.mockReturnValue(save.promise);
    await openWhiteCompany(true);
    await screen.findByText("Bonifica 3");

    fireEvent.change(screen.getByPlaceholderText("Account Bonifica primario"), { target: { value: "Nuova" } });
    fireEvent.change(screen.getByPlaceholderText("utente@example.local"), { target: { value: "nuova@example.test" } });
    fireEvent.change(screen.getByPlaceholderText("Password Bonifica"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi account" }));

    const row = screen.getByText("Bonifica 2").closest("tr")!;
    await waitFor(() => expect(within(row).getByRole("button", { name: "Modifica" })).toBeDisabled());
    expect(within(row).getByRole("button", { name: "Elimina" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Test" })).toBeEnabled();
    save.resolve(bonificaCredential(4));
    await waitFor(() => expect(within(screen.getByText("Bonifica 2").closest("tr")!).getByRole("button", { name: "Modifica" })).toBeEnabled());
  });
});
