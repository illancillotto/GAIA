import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniCapacitasWorkspace } from "@/components/elaborazioni/capacitas-workspace";
import { ElaborazioneMiniStat } from "@/components/elaborazioni/module-chrome";
import type { CapacitasInCassSyncItemResult, CapacitasInCassSyncJobListItem } from "@/types/api";

const mocks = vi.hoisted(() => ({
  token: vi.fn(), credentials: vi.fn(), terreniJobs: vi.fn(), particelleJobs: vi.fn(),
  historyJobs: vi.fn(), incassJobs: vi.fn(), authError: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api", () => ({
  listCapacitasCredentials: mocks.credentials,
  listCapacitasTerreniJobs: mocks.terreniJobs,
  listCapacitasParticelleSyncJobs: mocks.particelleJobs,
  listCapacitasAnagraficaHistoryJobs: mocks.historyJobs,
  listCapacitasInCassSyncJobs: mocks.incassJobs,
  isAuthError: mocks.authError,
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({ ElaborazioneWorkspaceModal: () => null }));

const CREATED = "2026-10-08T12:00:00Z";
const BADGE = "inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset";
const HEADERS = ["Soggetto", "Identificativo", "Stato", "Avvisi", "Pagamenti", "Errore"];

type Result = Record<string, unknown> & { items: CapacitasInCassSyncItemResult[] };

function item(index: number, overrides: Partial<CapacitasInCassSyncItemResult> = {}): CapacitasInCassSyncItemResult {
  return {
    subject_id: `subj-${index}`, identifier: `ID${index}`, display_name: `Soggetto ${index}`, status: "synced",
    notices_found: 2, notices_synced: 1, paid_notices: 1, partial_notices: 0, unpaid_notices: 1,
    newly_paid_notices: 0, error: null, ...overrides,
  };
}

function job(id: number, status: string, result: Result | null, errorDetail: string | null = null): CapacitasInCassSyncJobListItem {
  return {
    id, credential_id: null, requested_by_user_id: 1, status, mode: "batch", subject_count: null,
    result_json: result, error_detail: errorDetail, started_at: CREATED, completed_at: null,
    created_at: CREATED, updated_at: CREATED,
  };
}

async function mount() {
  render(<ElaborazioniCapacitasWorkspace embedded initialSection="incass" />);
  await act(async () => {});
}

function card(id: number): HTMLElement {
  return screen.getByText(`Job #${id}`).closest('[class*="rounded-[24px]"]') as HTMLElement;
}

function miniStatHtml(props: Parameters<typeof ElaborazioneMiniStat>[0]): string {
  const { container, unmount } = render(<ElaborazioneMiniStat {...props} />);
  const html = (container.firstElementChild as HTMLElement).outerHTML;
  unmount();
  return html;
}

function expectStats(grid: Element, stats: Array<Parameters<typeof ElaborazioneMiniStat>[0]>) {
  expect(grid.tagName).toBe("DIV");
  expect(grid.className).toBe("mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5");
  const rendered = Array.from(grid.children).map((child) => child.outerHTML);
  expect(rendered).toEqual(stats.map((stat) => miniStatHtml(stat)));
}

function expectProgress(bar: Element, width: string) {
  expect(bar.tagName).toBe("DIV");
  expect(bar.className).toBe("mt-4 h-2 overflow-hidden rounded-full bg-[#dfe9df]");
  expect(bar.children).toHaveLength(1);
  const fill = bar.firstElementChild as HTMLElement;
  expect(fill.className).toBe("h-full rounded-full bg-[#1D4E35] transition-all duration-500");
  expect(fill.style.width).toBe(width);
}

function cellTexts(row: Element): string[] {
  return Array.from(row.children).map((cell) => cell.textContent ?? "");
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  mocks.token.mockReturnValue("session-token");
  for (const list of [mocks.credentials, mocks.terreniJobs, mocks.particelleJobs, mocks.historyJobs, mocks.incassJobs]) {
    list.mockResolvedValue([]);
  }
  mocks.authError.mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Capacitas inCASS job card result (H02d characterization)", () => {
  test("result with failures, missing payment counters, item rows and truncation note", async () => {
    const items = [
      item(1, { newly_paid_notices: 2, paid_notices: 3, partial_notices: 1, unpaid_notices: 0 }),
      item(2, {
        display_name: null, identifier: null, status: "failed", error: "portale non raggiungibile",
        paid_notices: undefined, partial_notices: undefined, unpaid_notices: undefined, newly_paid_notices: undefined,
      }),
      item(3, { status: "skipped", newly_paid_notices: 0 }),
    ];
    mocks.incassJobs.mockResolvedValue([
      job(201, "processing", {
        items, total_items: 8, items_truncated: true, processed_subjects: 3, failed_subjects: 1,
        notices_found: 6, notices_synced: 0,
      }),
    ]);
    await mount();

    const root = card(201);
    const children = Array.from(root.children);
    expect(children).toHaveLength(4);
    expectStats(children[1], [
      { eyebrow: "Soggetti processati", value: 3, description: "1 con errore.", compact: true, tone: "warning" },
      { eyebrow: "Avvisi trovati", value: 6, description: "Record individuati sul portale pagamenti.", compact: true },
      { eyebrow: "Avvisi sincronizzati", value: 0, description: "Record persistiti su GAIA.", compact: true, tone: "default" },
      { eyebrow: "Stato pagamenti", value: "0/0/0", description: "Pagati / parziali / non pagati rilevati.", compact: true },
      { eyebrow: "Nuovi pagati", value: 0, description: "0 cambi stato pagamento.", compact: true, tone: "default" },
    ]);
    expectProgress(children[2], "38%");

    const wrapper = children[3];
    expect(wrapper.className).toBe("mt-4 overflow-x-auto");
    expect(wrapper.children).toHaveLength(2);
    const table = wrapper.children[0];
    expect(table.tagName).toBe("TABLE");
    expect(table.className).toBe("data-table");
    expect(cellTexts(table.querySelector("thead tr") as Element)).toEqual(HEADERS);
    const rows = Array.from(table.querySelectorAll("tbody tr"));
    expect(rows.map(cellTexts)).toEqual([
      ["Soggetto 1subj-1", "ID1", "synced", "1/2", "3/1/0+2 pagati", "—"],
      ["subj-2subj-2", "—", "failed", "1/2", "0/0/0", "portale non raggiungibile"],
      ["Soggetto 3subj-3", "ID3", "skipped", "1/2", "1/0/1", "—"],
    ]);
    const subject = rows[0].children[0];
    expect(subject.className).toBe("text-sm text-gray-700");
    expect(subject.children[0].className).toBe("font-medium text-gray-900");
    expect(subject.children[1].className).toBe("text-xs text-gray-500");
    expect(rows.map((row) => row.children[2].firstElementChild?.className)).toEqual([
      `${BADGE} bg-emerald-50 text-emerald-700 ring-emerald-200`,
      `${BADGE} bg-rose-50 text-rose-700 ring-rose-200`,
      `${BADGE} bg-amber-50 text-amber-700 ring-amber-200`,
    ]);
    const newlyPaid = rows[0].children[4].querySelector("span") as HTMLElement;
    expect(newlyPaid.className).toBe("ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700");
    expect(rows[1].children[4].querySelector("span")).toBeNull();
    const note = wrapper.children[1];
    expect(note.tagName).toBe("P");
    expect(note.className).toBe("mt-2 text-xs text-gray-400");
    expect(note.textContent).toBe("Anteprima dei primi 3 soggetti su 8.");
  });

  test("successful result without items shows stats and progress but no table", async () => {
    mocks.incassJobs.mockResolvedValue([
      job(202, "succeeded", {
        items: [], processed_subjects: 4, failed_subjects: 0, notices_found: 9, notices_synced: 7,
        paid_notices: 5, partial_notices: 1, unpaid_notices: 3, newly_paid_notices: 2, payment_status_changed: 4,
        items_truncated: false,
      }),
    ]);
    await mount();

    const children = Array.from(card(202).children);
    expect(children).toHaveLength(3);
    expectStats(children[1], [
      { eyebrow: "Soggetti processati", value: 4, description: "0 con errore.", compact: true, tone: "success" },
      { eyebrow: "Avvisi trovati", value: 9, description: "Record individuati sul portale pagamenti.", compact: true },
      { eyebrow: "Avvisi sincronizzati", value: 7, description: "Record persistiti su GAIA.", compact: true, tone: "success" },
      { eyebrow: "Stato pagamenti", value: "5/1/3", description: "Pagati / parziali / non pagati rilevati.", compact: true },
      { eyebrow: "Nuovi pagati", value: 2, description: "4 cambi stato pagamento.", compact: true, tone: "success" },
    ]);
    expectProgress(children[2], "100%");
    expect(card(202).querySelector("table")).toBeNull();
  });

  test("item preview is capped at 12 rows with keyed rows and no truncation note", async () => {
    const items = Array.from({ length: 13 }, (_, index) => item(index + 1));
    mocks.incassJobs.mockResolvedValue([
      job(203, "succeeded", {
        items, total_items: 13, processed_subjects: 13, failed_subjects: 0, notices_found: 26, notices_synced: 13,
      }),
    ]);
    await mount();

    const children = Array.from(card(203).children);
    expect(children).toHaveLength(4);
    expectProgress(children[2], "100%");
    const wrapper = children[3];
    expect(wrapper.children).toHaveLength(1);
    const rows = Array.from(wrapper.querySelectorAll("tbody tr"));
    expect(rows).toHaveLength(12);
    expect(rows[11].children[0].textContent).toBe("Soggetto 12subj-12");
  });

  test("job without result shows the error detail, or nothing when it is missing", async () => {
    mocks.incassJobs.mockResolvedValue([
      job(204, "failed", null, "Sessione Capacitas scaduta"),
      job(205, "queued", null),
    ]);
    await mount();

    const failed = Array.from(card(204).children);
    expect(failed).toHaveLength(2);
    expect(failed[1].tagName).toBe("P");
    expect(failed[1].className).toBe("mt-4 text-sm text-rose-700");
    expect(failed[1].textContent).toBe("Sessione Capacitas scaduta");
    expect(card(205).children).toHaveLength(1);
  });
});
