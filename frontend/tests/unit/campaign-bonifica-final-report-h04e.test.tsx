import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniBonificaSyncWorkspace } from "@/components/elaborazioni/bonifica-sync-workspace";
import type { BonificaOristaneseCredential, BonificaSyncEntityStatus, CurrentUser } from "@/types/api";

const apiMocks = vi.hoisted(() => ({
  deleteBonificaSyncJob: vi.fn(),
  getBonificaSyncStatus: vi.fn(),
  getCurrentUser: vi.fn(),
  listBonificaOristaneseCredentials: vi.fn(),
  runBonificaSync: vi.fn(),
}));
const authMocks = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/lib/auth", () => authMocks);
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const COMPLETED: BonificaSyncEntityStatus = {
  job_id: "job-report_types",
  entity: "report_types",
  status: "completed",
  last_started_at: null,
  last_finished_at: "2026-10-19T08:00:00Z",
  records_synced: 4,
  records_skipped: 0,
  records_errors: 0,
  error_detail: null,
  params_json: { report_summary: { outcome: "completed", source_total: 4 } },
};

function setup(entities: Record<string, BonificaSyncEntityStatus>) {
  apiMocks.getCurrentUser.mockResolvedValue({ id: 1, username: "op", role: "admin" } as unknown as CurrentUser);
  apiMocks.getBonificaSyncStatus.mockResolvedValue({ entities });
  apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([{ id: 1, active: true, last_error: null } as BonificaOristaneseCredential]);
}

async function reportBody(embedded: boolean): Promise<HTMLElement> {
  render(<ElaborazioniBonificaSyncWorkspace embedded={embedded} />);
  await waitFor(() => expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument());
  const panel = screen.getByText("Report finale importazione").closest("article") as HTMLElement;
  return panel.lastElementChild as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.getStoredAccessToken.mockReturnValue("tkn");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("pannello report finale: esportazioni e griglia oppure stato vuoto", () => {
  test.each([true, false])("con report: barra esportazioni poi griglia, in quest'ordine (embedded=%s)", async (embedded) => {
    setup({ report_types: COMPLETED });
    const body = await reportBody(embedded);

    expect(body.children).toHaveLength(2);
    const [toolbar, grid] = Array.from(body.children);
    expect(toolbar.getAttribute("class")).toBe("mb-4 flex flex-wrap gap-2");
    expect(Array.from(toolbar.children).map((button) => button.textContent)).toEqual(["Esporta JSON", "Esporta CSV"]);
    expect(Array.from(toolbar.children).map((button) => button.getAttribute("type"))).toEqual(["button", "button"]);
    expect(grid.getAttribute("class")).toBe(embedded ? "grid gap-3" : "grid gap-4");
    expect(grid.children).toHaveLength(1);
    expect(screen.queryByText("Nessun report finale disponibile")).not.toBeInTheDocument();
  });

  test.each([true, false])("senza report: solo stato vuoto, nessuna esportazione (embedded=%s)", async (embedded) => {
    setup({ report_types: { ...COMPLETED, params_json: null } });
    const body = await reportBody(embedded);

    expect(body.children).toHaveLength(1);
    expect(body.textContent).toContain("Nessun report finale disponibile");
    expect(body.textContent).toContain("Avvia almeno una sync per generare il riepilogo finale persistito nel job.");
    expect(screen.queryByRole("button", { name: "Esporta JSON" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Esporta CSV" })).not.toBeInTheDocument();
  });
});
