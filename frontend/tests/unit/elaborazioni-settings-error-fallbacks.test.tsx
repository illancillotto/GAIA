import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniSettingsWorkspace } from "@/components/elaborazioni/settings-workspace";
import type { ElaborazioneCredential, ElaborazioneCredentialTestResult } from "@/types/api";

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

type Rejection = { kind: string; value: () => unknown; expected: (fallback: string) => string };

class CustomCommandError extends Error {}

// Each site must show Error.message (also for Error subclasses and empty messages)
// and the exact literal fallback for any non-Error rejection.
const rejections: Rejection[] = [
  { kind: "Error", value: () => new Error("boom object"), expected: () => "boom object" },
  { kind: "Error subclass", value: () => new CustomCommandError("boom subclass"), expected: () => "boom subclass" },
  { kind: "string", value: () => "boom raw", expected: (fallback) => fallback },
  { kind: "plain object", value: () => ({ message: "not an error" }), expected: (fallback) => fallback },
];

function credential(id: string, overrides: Partial<ElaborazioneCredential> = {}): ElaborazioneCredential {
  return {
    id,
    user_id: 1,
    label: `Profilo ${id}`,
    sister_username: `user-${id}`,
    convenzione: "CONSORZIO DI BONIFICA DELL'ORISTANESE",
    codice_richiesta: `CODE-${id}`,
    ufficio_provinciale: "ORISTANO Territorio",
    active: true,
    is_default: false,
    schedule_enabled: false,
    availability_schedule: null,
    verified_at: null,
    created_at: "2026-08-20T08:00:00Z",
    updated_at: "2026-08-20T08:00:00Z",
    ...overrides,
  };
}

function pendingTest(): ElaborazioneCredentialTestResult {
  return {
    id: "pending-test",
    credential_id: "primary",
    status: "pending",
    success: null,
    mode: "worker",
    reachable: true,
    authenticated: null,
    message: "In attesa",
    verified_at: null,
    created_at: "2026-08-20T08:00:00Z",
    started_at: null,
    completed_at: null,
  };
}

function mockSocket() {
  const socket = {
    close: vi.fn(),
    onmessage: null as ((event: { data: string }) => void) | null,
    onerror: null as (() => void) | null,
  };
  apiMocks.createElaborazioneCredentialTestWebSocket.mockReturnValue(socket);
  apiMocks.testElaborazioneCredentials.mockResolvedValue(pendingTest());
  return socket;
}

async function renderReady(): Promise<void> {
  render(<ElaborazioniSettingsWorkspace embedded />);
  await screen.findByText("Profilo primary");
}

function confirmDialogDelete(cardLabel: string): HTMLElement {
  fireEvent.click(within(screen.getByText(cardLabel).closest("article")!).getByRole("button", { name: "Elimina" }));
  const dialog = screen.getByText("Conferma eliminazione").closest("div.fixed") as HTMLElement;
  fireEvent.click(within(dialog).getByRole("button", { name: "Elimina" }));
  return dialog;
}

describe("ElaborazioniSettingsWorkspace error fallbacks", () => {
  beforeEach(() => {
    Object.values(apiMocks).forEach((mock) => mock.mockReset());
    const primary = credential("primary", { is_default: true });
    const secondary = credential("secondary");
    apiMocks.getElaborazioneCredentials.mockResolvedValue({
      configured: true,
      credentials: [primary, secondary],
      default_credential: primary,
      credential: primary,
    });
    apiMocks.getElaborazioneBatches.mockResolvedValue([
      {
        id: "released",
        name: "Released",
        status: "cancelled",
        current_operation: "Release requested by user",
        skipped_items: 1,
        created_at: "2026-08-20T08:00:00Z",
      },
    ]);
    apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([]);
    apiMocks.listCapacitasCredentials.mockResolvedValue([]);
    apiMocks.createElaborazioneCredentialTestWebSocket.mockReturnValue(null);
  });

  describe.each(rejections)("with a $kind rejection", ({ value, expected }) => {
    test("release SISTER sessions", async () => {
      apiMocks.releaseElaborazioneCredentials.mockRejectedValue(value());
      await renderReady();
      fireEvent.click(screen.getByRole("button", { name: "Pausa e libera sessioni" }));
      expect(await screen.findByText(expected("Errore rilascio utenze SISTER"))).toBeInTheDocument();
    });

    test("resume released batch", async () => {
      apiMocks.startElaborazioneBatch.mockRejectedValue(value());
      await renderReady();
      fireEvent.click(screen.getByRole("button", { name: "Riprendi batch" }));
      expect(await screen.findByText(expected("Errore ripresa batch rilasciato"))).toBeInTheDocument();
    });

    test("initial SISTER, Capacitas and Bonifica loads", async () => {
      apiMocks.getElaborazioneCredentials.mockRejectedValue(value());
      apiMocks.listCapacitasCredentials.mockRejectedValue(value());
      apiMocks.listBonificaOristaneseCredentials.mockRejectedValue(value());
      render(<ElaborazioniSettingsWorkspace embedded />);
      const sister = expected("Errore caricamento credenziali");
      const capacitas = expected("Errore caricamento credenziali Capacitas");
      const bonifica = expected("Errore caricamento credenziali Bonifica");
      if (sister === capacitas) {
        await waitFor(() => expect(screen.getAllByText(sister)).toHaveLength(3));
      } else {
        expect(await screen.findByText(sister)).toBeInTheDocument();
        expect(await screen.findByText(capacitas)).toBeInTheDocument();
        expect(await screen.findByText(bonifica)).toBeInTheDocument();
      }
    });

    test("save SISTER credential", async () => {
      apiMocks.updateElaborazioneCredential.mockRejectedValue(value());
      await renderReady();
      fireEvent.click(screen.getByRole("button", { name: "Aggiorna credenziale" }));
      expect(await screen.findByText(expected("Errore salvataggio credenziali"))).toBeInTheDocument();
    });

    test("delete SISTER credential reports page and dialog errors", async () => {
      apiMocks.deleteElaborazioneCredential.mockRejectedValue(value());
      await renderReady();
      const dialog = confirmDialogDelete("Profilo secondary");
      expect(await within(dialog).findByText(expected("Errore eliminazione credenziale"))).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("button", { name: "Annulla" }));
      expect(await screen.findByText(expected("Errore eliminazione credenziali"))).toBeInTheDocument();
    });

    test("SISTER connection test", async () => {
      apiMocks.testElaborazioneCredentials.mockRejectedValue(value());
      await renderReady();
      fireEvent.click(screen.getByRole("button", { name: "Testa connessione" }));
      expect(await screen.findByText(expected("Errore test connessione SISTER"))).toBeInTheDocument();
    });

    test("make default credential", async () => {
      apiMocks.updateElaborazioneCredential.mockRejectedValue(value());
      await renderReady();
      fireEvent.click(within(screen.getByText("Profilo secondary").closest("article")!).getByRole("button", { name: "Rendi default" }));
      expect(await screen.findByText(expected("Errore aggiornamento credenziale"))).toBeInTheDocument();
    });

    test("HTTP refresh after a socket failure", async () => {
      const socket = mockSocket();
      apiMocks.getElaborazioneCredentialTest.mockRejectedValue(value());
      await renderReady();
      fireEvent.click(screen.getByRole("button", { name: "Testa connessione" }));
      await waitFor(() => expect(socket.onerror).not.toBeNull());
      act(() => socket.onerror?.());
      expect(await screen.findByText(expected("Errore refresh test connessione SISTER"))).toBeInTheDocument();
    });

    test("realtime socket message handling", async () => {
      const socket = mockSocket();
      await renderReady();
      fireEvent.click(screen.getByRole("button", { name: "Testa connessione" }));
      await waitFor(() => expect(socket.onmessage).not.toBeNull());
      const thrown = value();
      act(() =>
        socket.onmessage?.({
          get data(): string {
            throw thrown;
          },
        }),
      );
      expect(await screen.findByText(expected("Errore parsing aggiornamento realtime"))).toBeInTheDocument();
    });
  });

  test("empty Error messages are kept instead of the fallback", async () => {
    apiMocks.releaseElaborazioneCredentials.mockRejectedValue(new Error(""));
    await renderReady();
    fireEvent.click(screen.getByRole("button", { name: "Pausa e libera sessioni" }));
    await waitFor(() => expect(apiMocks.releaseElaborazioneCredentials).toHaveBeenCalled());
    await act(async () => Promise.resolve());
    expect(screen.queryByText("Errore rilascio utenze SISTER")).not.toBeInTheDocument();
  });

  test("JSON parse SyntaxError messages are shown verbatim", async () => {
    const socket = mockSocket();
    let syntaxMessage = "";
    try {
      JSON.parse("not json");
    } catch (error) {
      syntaxMessage = (error as SyntaxError).message;
    }
    await renderReady();
    fireEvent.click(screen.getByRole("button", { name: "Testa connessione" }));
    await waitFor(() => expect(socket.onmessage).not.toBeNull());
    act(() => socket.onmessage?.({ data: "not json" }));
    expect(await screen.findByText(syntaxMessage)).toBeInTheDocument();
    expect(screen.queryByText("Errore parsing aggiornamento realtime")).not.toBeInTheDocument();
  });
});
