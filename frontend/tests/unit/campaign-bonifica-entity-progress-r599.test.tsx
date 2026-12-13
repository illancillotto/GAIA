import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

function entityStatus(entity: string, overrides: Partial<BonificaSyncEntityStatus> = {}): BonificaSyncEntityStatus {
  return {
    job_id: `job-${entity}`,
    entity,
    status: "never",
    last_started_at: null,
    last_finished_at: null,
    records_synced: null,
    records_skipped: null,
    records_errors: null,
    error_detail: null,
    params_json: null,
    ...overrides,
  };
}

function statusResponse(...items: BonificaSyncEntityStatus[]) {
  return { entities: Object.fromEntries(items.map((item) => [item.entity, item])) };
}

function tableRow(entityKey: string): HTMLElement {
  const cell = within(screen.getByRole("table")).getAllByText(entityKey).find((node) => node.tagName === "P" && node.className.includes("text-gray-400"));
  return (cell as HTMLElement).closest("tr") as HTMLElement;
}

function entityCheckbox(label: string): HTMLInputElement {
  return within(screen.getByText(label, { selector: "label span.font-medium" }).closest("label") as HTMLElement).getByRole("checkbox") as HTMLInputElement;
}

async function renderLoaded(): Promise<void> {
  render(<ElaborazioniBonificaSyncWorkspace embedded />);
  await waitFor(() => expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument());
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.getStoredAccessToken.mockReturnValue("tkn");
  apiMocks.getCurrentUser.mockResolvedValue({ id: 1, username: "op", role: "admin" } as unknown as CurrentUser);
  apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([{ id: 1, active: true, last_error: null } as BonificaOristaneseCredential]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PROGRESS_CASES: Array<{
  entity: string;
  overrides: Partial<BonificaSyncEntityStatus>;
  label: string;
  barClass: string;
  width: string;
  pulse: boolean;
}> = [
  { entity: "reports", overrides: { status: "completed", records_errors: 2 }, label: "2 processati", barClass: "bg-emerald-500", width: "100%", pulse: false },
  { entity: "refuels", overrides: { status: "completed" }, label: "Completata", barClass: "bg-emerald-500", width: "100%", pulse: false },
  { entity: "vehicles", overrides: { status: "failed", records_synced: 1, records_skipped: 2 }, label: "3 processati", barClass: "bg-rose-400", width: "100%", pulse: false },
  { entity: "taken_charge", overrides: { status: "failed", records_synced: 0 }, label: "Fallita", barClass: "bg-rose-400", width: "0%", pulse: false },
  { entity: "users", overrides: { status: "running", records_synced: 4 }, label: "In esecuzione", barClass: "bg-amber-400", width: "45%", pulse: true },
  { entity: "areas", overrides: { status: "queued", records_synced: 4 }, label: "In coda", barClass: "bg-amber-400", width: "15%", pulse: true },
  { entity: "org_charts", overrides: { status: "cancelled", records_synced: 4 }, label: "N/D", barClass: "bg-amber-400", width: "0%", pulse: false },
  { entity: "consorziati", overrides: { status: "running", records_synced: 1, params_json: { source_total: 4 } }, label: "1/4", barClass: "bg-amber-400", width: "25%", pulse: false },
];

describe("avanzamento per entity (R599)", () => {
  test("percentuale, etichetta e stato indeterminato per ogni esito", async () => {
    apiMocks.getBonificaSyncStatus.mockResolvedValue(statusResponse(...PROGRESS_CASES.map((item) => entityStatus(item.entity, item.overrides))));
    await renderLoaded();

    for (const item of PROGRESS_CASES) {
      const row = tableRow(item.entity);
      expect(within(row).getByText(item.label)).toBeInTheDocument();
      const bar = row.querySelector(`.${item.barClass}`);
      expect(bar).toHaveStyle({ width: item.width });
      expect(bar?.classList.contains("animate-pulse")).toBe(item.pulse);
    }
  });
});

describe("range date nel payload di avvio e rilancio (R599)", () => {
  const DATE_CASES: Array<{ from: string; to: string; expected: { date_from: string | null; date_to: string | null } }> = [
    { from: "2026-03-01", to: "2026-03-31", expected: { date_from: "2026-03-01", date_to: "2026-03-31" } },
    { from: "2026-03-01", to: "", expected: { date_from: "2026-03-01", date_to: null } },
    { from: "", to: "2026-03-31", expected: { date_from: null, date_to: "2026-03-31" } },
  ];

  test.each(DATE_CASES)("avvio e rilancio con from=$from to=$to", async ({ from, to, expected }) => {
    apiMocks.getBonificaSyncStatus.mockResolvedValue(statusResponse(entityStatus("refuels", { status: "completed" })));
    apiMocks.runBonificaSync.mockResolvedValue({ jobs: { refuels: { job_id: "j1", status: "queued", started_at: "2026-10-24T08:00:00Z" } } });
    await renderLoaded();

    fireEvent.click(entityCheckbox("Registro rifornimenti"));
    fireEvent.change(screen.getByLabelText("Da (YYYY-MM-DD)"), { target: { value: from } });
    fireEvent.change(screen.getByLabelText("A (YYYY-MM-DD)"), { target: { value: to } });
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync" }));
    await waitFor(() => expect(screen.getByText("refuels: queued")).toBeInTheDocument());
    expect(apiMocks.runBonificaSync).toHaveBeenLastCalledWith("tkn", { entities: ["refuels"], ...expected });

    fireEvent.click(within(tableRow("refuels")).getByRole("button", { name: "Rilancia" }));
    await waitFor(() => expect(apiMocks.runBonificaSync).toHaveBeenCalledTimes(2));
    expect(apiMocks.runBonificaSync).toHaveBeenLastCalledWith("tkn", { entities: ["refuels"], ...expected });
  });
});
