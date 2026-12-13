import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniSettingsWorkspace } from "@/components/elaborazioni/settings-workspace";

const apiMocks = vi.hoisted(() => ({
  createElaborazioneCredentialTestWebSocket: vi.fn(),
  getElaborazioneBatches: vi.fn(),
  getElaborazioneCredentials: vi.fn(),
  listBonificaOristaneseCredentials: vi.fn(),
  listCapacitasCredentials: vi.fn(),
  testElaborazioneCredentials: vi.fn(),
  updateBonificaOristaneseCredential: vi.fn(),
  updateCapacitasCredential: vi.fn(),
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

const sisterCredential = {
  id: "primary",
  user_id: 1,
  label: "Profilo primario",
  sister_username: "user-primary",
  convenzione: "CONV",
  codice_richiesta: "CODE",
  ufficio_provinciale: "ORISTANO Territorio",
  active: true,
  is_default: true,
  schedule_enabled: false,
  availability_schedule: null,
  verified_at: null,
  created_at: "2026-08-20T08:00:00Z",
  updated_at: "2026-08-20T08:00:00Z",
};
const configuredStatus = {
  configured: true,
  credentials: [sisterCredential],
  default_credential: sisterCredential,
  credential: sisterCredential,
};
const emptyStatus = { configured: false, credentials: [], default_credential: null, credential: null };

function bonificaCredential() {
  return {
    id: 1,
    label: "Bonifica 1",
    login_identifier: "b1@example.test",
    remember_me: false,
    active: true,
    last_used_at: null,
    last_authenticated_url: null,
    last_error: null,
    consecutive_failures: 0,
    created_at: "2026-08-20T08:00:00Z",
    updated_at: "2026-08-20T08:00:00Z",
  };
}

function capacitasCredential() {
  return {
    id: 1,
    label: "Capacitas 1",
    username: "capacitas-1",
    active: true,
    allowed_hours_start: 7,
    allowed_hours_end: 19,
    last_used_at: null,
    last_error: null,
    consecutive_failures: 0,
    created_at: "2026-08-20T08:00:00Z",
    updated_at: "2026-08-20T08:00:00Z",
  };
}

function connectionTestResult(overrides: Record<string, unknown>) {
  return {
    id: "test-1",
    credential_id: "primary",
    status: "completed",
    success: true,
    mode: "worker",
    reachable: true,
    authenticated: true,
    message: "Esito test",
    verified_at: null,
    created_at: "2026-08-20T08:00:00Z",
    started_at: "2026-08-20T08:01:00Z",
    completed_at: "2026-08-20T08:05:00Z",
    ...overrides,
  };
}

async function settle(): Promise<void> {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 15)));
}

function bannerFor(title: string): HTMLElement {
  return screen.getByText(title).parentElement as HTMLElement;
}

describe("ElaborazioniSettingsWorkspace extracted sections", () => {
  beforeEach(() => {
    Object.values(apiMocks).forEach((mock) => mock.mockReset());
    apiMocks.createElaborazioneCredentialTestWebSocket.mockReturnValue(null);
    apiMocks.getElaborazioneBatches.mockResolvedValue([]);
    apiMocks.getElaborazioneCredentials.mockResolvedValue(emptyStatus);
    apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([]);
    apiMocks.listCapacitasCredentials.mockResolvedValue([]);
  });

  test.each([
    { embedded: false, spacing: "py-3" },
    { embedded: true, spacing: "py-2.5" },
  ])("shows one danger banner per failing provider, embedded=$embedded", async ({ embedded, spacing }) => {
    apiMocks.getElaborazioneCredentials.mockRejectedValue(new Error("KO sister"));
    apiMocks.listBonificaOristaneseCredentials.mockRejectedValue(new Error("KO bonifica"));
    apiMocks.listCapacitasCredentials.mockRejectedValue(new Error("KO capacitas"));

    render(<ElaborazioniSettingsWorkspace embedded={embedded} />);
    await settle();

    for (const [title, detail] of [
      ["Errore sezione SISTER", "KO sister"],
      ["Errore sezione Bonifica", "KO bonifica"],
      ["Errore sezione Capacitas", "KO capacitas"],
    ]) {
      const banner = bannerFor(title);
      expect(banner).toHaveClass("border-red-200", spacing);
      expect(within(banner).getByText(detail)).toBeInTheDocument();
    }
    expect(screen.queryByText(/Nessun alert aperto/)).not.toBeInTheDocument();
  });

  test.each([
    {
      tab: "WhiteCompany",
      rowLabel: "Bonifica 1",
      title: "Aggiornamento Bonifica",
      prepare: () => {
        apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([bonificaCredential()]);
        apiMocks.updateBonificaOristaneseCredential.mockResolvedValue(bonificaCredential());
      },
    },
    {
      tab: "Capacitas",
      rowLabel: "Capacitas 1",
      title: "Aggiornamento Capacitas",
      prepare: () => {
        apiMocks.listCapacitasCredentials.mockResolvedValue([capacitasCredential()]);
        apiMocks.updateCapacitasCredential.mockResolvedValue(capacitasCredential());
      },
    },
  ])("replaces the empty notice with the $title success banner", async ({ tab, rowLabel, title, prepare }) => {
    prepare();
    render(<ElaborazioniSettingsWorkspace />);
    await settle();
    expect(screen.getByText(/Nessun alert aperto/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: tab }));
    fireEvent.click(within(screen.getByText(rowLabel).closest("tr") as HTMLElement).getByRole("button", { name: "Modifica" }));
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna account" }));
    await settle();

    expect(bannerFor(title)).toHaveClass("border-emerald-200");
    expect(screen.queryByText(/Nessun alert aperto/)).not.toBeInTheDocument();
  });

  test.each([
    { reachable: null, authenticated: null, expected: /Reachable: n\/d · Auth: n\/d/ },
    { reachable: true, authenticated: false, expected: /Reachable: si · Auth: no/ },
    { reachable: false, authenticated: true, expected: /Reachable: no · Auth: si/ },
  ])("renders tri-state test flags as $expected", async ({ reachable, authenticated, expected }) => {
    apiMocks.getElaborazioneCredentials.mockResolvedValue(configuredStatus);
    apiMocks.testElaborazioneCredentials.mockResolvedValue(connectionTestResult({ reachable, authenticated }));

    render(<ElaborazioniSettingsWorkspace />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Testa connessione" }));
    await settle();

    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});
