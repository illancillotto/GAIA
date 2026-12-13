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

const BADGE_CLASS_BY_STATUS: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700",
  running: "bg-amber-50 text-amber-700",
  failed: "bg-gray-100 text-gray-700",
  queued: "bg-gray-100 text-gray-700",
  never: "bg-gray-100 text-gray-700",
  constructor: "bg-gray-100 text-gray-700",
  toString: "bg-gray-100 text-gray-700",
};

const SIZES = {
  compact: {
    badge: "px-1.5 py-0.5 text-[10px]",
    metric: "text-[11px] text-gray-600",
    action: "text-[11px]",
  },
  regular: {
    badge: "px-2 py-1 text-[11px]",
    metric: "text-sm text-gray-600",
    action: "text-sm",
  },
};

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

const STATUSES = [
  entityStatus("report_types", { status: "completed", records_synced: 4, records_skipped: 0, records_errors: 1 }),
  entityStatus("reports", { status: "running" }),
  entityStatus("vehicles", { status: "failed", job_id: null }),
  entityStatus("refuels", { status: "queued" }),
  entityStatus("taken_charge", { status: "never" }),
  entityStatus("users", { status: "constructor" }),
  entityStatus("areas", { status: "toString" }),
];

function setup(role = "admin") {
  apiMocks.getCurrentUser.mockResolvedValue({ id: 1, username: "op", role } as unknown as CurrentUser);
  apiMocks.getBonificaSyncStatus.mockResolvedValue({ entities: Object.fromEntries(STATUSES.map((item) => [item.entity, item])) });
  apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([{ id: 1, active: true, last_error: null } as BonificaOristaneseCredential]);
}

async function renderLoaded(embedded: boolean) {
  render(<ElaborazioniBonificaSyncWorkspace embedded={embedded} />);
  await waitFor(() => expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument());
}

function row(label: string): HTMLTableRowElement {
  return within(screen.getByRole("table")).getByText(label).closest("tr") as HTMLTableRowElement;
}

function expectRowClasses(entity: BonificaSyncEntityStatus, size: (typeof SIZES)["compact"], admin: boolean) {
  const cells = Array.from(row(entity.entity).cells);
  expect(cells).toHaveLength(admin ? 10 : 9);
  const badge = cells[1].firstElementChild as HTMLElement;
  expect(badge.tagName).toBe("SPAN");
  expect(badge.textContent).toBe(entity.status);
  expect(badge.className).toBe(`inline-flex rounded-full font-semibold ${BADGE_CLASS_BY_STATUS[entity.status]} ${size.badge}`);
  for (const index of [3, 4, 5, 6, 7]) {
    expect(cells[index].className).toBe(size.metric);
  }
  expect(cells[6].getAttribute("title") === null).toBe(entity.records_skipped == null || entity.records_skipped <= 0);
  if (!admin) return;
  const [rerun, remove] = Array.from(cells[9].querySelectorAll("button"));
  expect(rerun.className).toBe(
    `font-medium text-[#1D4E35] transition hover:text-[#143726] disabled:cursor-not-allowed disabled:text-gray-300 ${size.action}`,
  );
  expect(remove.className).toBe(
    `font-medium text-gray-500 transition hover:text-gray-800 disabled:cursor-not-allowed disabled:text-gray-300 ${size.action}`,
  );
  expect(rerun.disabled).toBe(entity.status === "running");
  expect(remove.disabled).toBe(entity.status === "running" || entity.job_id === null);
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.getStoredAccessToken.mockReturnValue("tkn");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("riga della tabella stato per entity", () => {
  test.each([
    ["compact", true, "admin"],
    ["regular", false, "admin"],
    ["compact", true, "viewer"],
    ["regular", false, "viewer"],
  ] as const)("badge, celle numeriche e azioni in formato %s (embedded=%s, ruolo %s)", async (sizeKey, embedded, role) => {
    setup(role);
    await renderLoaded(embedded);
    const admin = role === "admin";

    for (const entity of STATUSES) {
      expectRowClasses(entity, SIZES[sizeKey], admin);
    }

    const reportTypes = Array.from(row("report_types").cells).map((cell) => cell.textContent);
    expect(reportTypes.slice(5, 8)).toEqual(["4", "0", "1"]);
    expect(Array.from(row("reports").cells).slice(5, 8).map((cell) => cell.textContent)).toEqual(["—", "—", "—"]);

    const missing = within(screen.getByRole("table")).getByText("Richieste magazzino").closest("tr") as HTMLTableRowElement;
    expect(missing.cells).toHaveLength(2);
    expect(missing.cells[1].colSpan).toBe(admin ? 9 : 8);
    expect(missing.cells[1].textContent).toBe("Stato non disponibile.");
    expect(within(screen.getByRole("table")).queryByText("Azioni") === null).toBe(!admin);
  });

  test("durante un'azione solo la riga occupata disabilita entrambe le azioni", async () => {
    setup();
    await renderLoaded(true);

    let resolveRun: (value: unknown) => void = () => undefined;
    apiMocks.runBonificaSync.mockReturnValue(new Promise((resolve) => { resolveRun = resolve; }));
    fireEvent.click(within(row("report_types")).getByRole("button", { name: "Rilancia" }));

    const busyButtons = Array.from(row("report_types").cells[9].querySelectorAll("button"));
    expect(busyButtons.map((button) => button.textContent)).toEqual(["...", "Cancella"]);
    expect(busyButtons.every((button) => button.disabled)).toBe(true);
    expect(within(row("refuels")).getByRole("button", { name: "Rilancia" })).toBeEnabled();
    expect(within(row("refuels")).getByRole("button", { name: "Cancella" })).toBeEnabled();

    resolveRun({ jobs: {} });
    await waitFor(() => expect(within(row("report_types")).getByRole("button", { name: "Rilancia" })).toBeEnabled());
    expect(within(row("report_types")).getByRole("button", { name: "Cancella" })).toBeEnabled();
    expect(apiMocks.runBonificaSync).toHaveBeenCalledWith("tkn", { entities: ["report_types"] });
  });
});
