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

// Classi attese dei pannelli "Stato" e "Report finale" scritte per esteso (byte per byte, spazi inclusi).
const EXPECTED = {
  compact: {
    panelBody: "p-4",
    table: "data-table text-[12px]",
    reportGrid: "grid gap-3",
    reportMetrics: "mt-3 grid gap-2 sm:grid-cols-2",
  },
  regular: {
    panelBody: "p-6",
    table: "data-table ",
    reportGrid: "grid gap-4",
    reportMetrics: "mt-3 grid gap-3 sm:grid-cols-4",
  },
};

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

function setup(role: string, entities: Record<string, BonificaSyncEntityStatus>) {
  apiMocks.getCurrentUser.mockResolvedValue({ id: 1, username: "op", role } as unknown as CurrentUser);
  apiMocks.getBonificaSyncStatus.mockResolvedValue({ entities });
  apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([{ id: 1, active: true, last_error: null } as BonificaOristaneseCredential]);
}

async function renderLoaded(embedded: boolean) {
  render(<ElaborazioniBonificaSyncWorkspace embedded={embedded} />);
  await waitFor(() => expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument());
}

function classOf(element: Element | null | undefined): string | null {
  return element ? element.getAttribute("class") : null;
}

function panelBody(title: string): HTMLElement {
  const panel = screen.getByText(title).closest("article") as HTMLElement;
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

const MODES = [
  ["compact", true, "admin"],
  ["regular", false, "admin"],
  ["compact", true, "viewer"],
  ["regular", false, "viewer"],
] as const;

describe("classi compact/regular dei pannelli stato e report finale", () => {
  test.each(MODES)("classi esatte in formato %s con report (embedded=%s, ruolo %s)", async (mode, embedded, role) => {
    setup(role, { report_types: COMPLETED });
    await renderLoaded(embedded);
    const expected = EXPECTED[mode];

    const statusBody = panelBody("Stato per entity");
    expect(classOf(statusBody)).toBe(expected.panelBody);
    const table = screen.getByRole("table");
    expect(classOf(table)).toBe(expected.table);
    expect(classOf(table.parentElement)).toBe("overflow-x-auto");
    expect(table.parentElement?.parentElement).toBe(statusBody);

    const reportBody = panelBody("Report finale importazione");
    expect(classOf(reportBody)).toBe(expected.panelBody);
    const grid = reportBody.lastElementChild as HTMLElement;
    expect(classOf(grid)).toBe(expected.reportGrid);
    expect(grid.children).toHaveLength(1);
    const card = grid.firstElementChild as HTMLElement;
    expect(classOf(card)).toBe("rounded-2xl border p-4 border-emerald-100 bg-emerald-50/70");
    const metrics = card.children[1];
    expect(classOf(metrics)).toBe(expected.reportMetrics);
    expect(metrics.children).toHaveLength(4);
  });

  test.each(MODES)("padding esatto in formato %s senza report (embedded=%s, ruolo %s)", async (mode, embedded, role) => {
    setup(role, { report_types: { ...COMPLETED, params_json: null } });
    await renderLoaded(embedded);
    const expected = EXPECTED[mode];

    expect(classOf(panelBody("Stato per entity"))).toBe(expected.panelBody);
    const reportBody = panelBody("Report finale importazione");
    expect(classOf(reportBody)).toBe(expected.panelBody);
    expect(reportBody.children).toHaveLength(1);
    expect(screen.getByText("Nessun report finale disponibile")).toBeInTheDocument();
  });
});
