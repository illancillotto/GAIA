import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniCapacitasWorkspace } from "@/components/elaborazioni/capacitas-workspace";
import type { CapacitasAnagraficaHistoryImportJob, CapacitasInCassSyncJobListItem } from "@/types/api";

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
const STARTED = "2026-10-08T12:01:00Z";
const RESUME = "Resume automatico pianificato dopo restart backend.";
const BADGE_CLASS = "inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset";

function historyJob(id: number, status: string): CapacitasAnagraficaHistoryImportJob {
  return {
    id, credential_id: null, requested_by_user_id: null, status, mode: "batch",
    payload_json: null, result_json: null, error_detail: null, started_at: STARTED, completed_at: null,
    created_at: CREATED, updated_at: CREATED,
  };
}

function incassJob(id: number, status: string, withResult: boolean): CapacitasInCassSyncJobListItem {
  return {
    id, credential_id: null, requested_by_user_id: 1, status, mode: "batch", subject_count: null,
    result_json: withResult
      ? {
          items: [], total_items: 0, processed_subjects: 2, failed_subjects: 0,
          notices_found: 5, notices_synced: 4, paid_notices: 3,
        }
      : null,
    error_detail: null, started_at: STARTED, completed_at: null, created_at: CREATED, updated_at: CREATED,
  };
}

async function mount(section: "storico" | "incass") {
  render(<ElaborazioniCapacitasWorkspace embedded initialSection={section} />);
  await act(async () => {});
}

function heading(id: number) {
  const title = screen.getByText(`Job #${id}`);
  const badgeRow = title.parentElement as HTMLElement;
  const block = badgeRow.parentElement as HTMLElement;
  return { title, badgeRow, block };
}

function timestampText() {
  const date = new Date(STARTED).toLocaleString("it-IT");
  return `creato ${new Date(CREATED).toLocaleString("it-IT")} · start ${date} · end —`;
}

function expectHeading(id: number, options: { label: string; tone: string; timestampClass: string; extra: string | null; resume: boolean }) {
  const { title, badgeRow, block } = heading(id);
  expect(title.tagName).toBe("SPAN");
  expect(title.className).toBe("text-sm font-semibold text-gray-900");
  expect(badgeRow.tagName).toBe("DIV");
  expect(badgeRow.className).toBe("flex flex-wrap items-center gap-2");
  expect(block.tagName).toBe("DIV");
  expect(block.className).toBe("");
  expect(block.parentElement?.firstElementChild).toBe(block);

  const badgeChildren = Array.from(badgeRow.children) as HTMLElement[];
  expect(badgeChildren.length).toBe(options.extra === null ? 2 : 3);
  expect(badgeChildren[1].tagName).toBe("SPAN");
  expect(badgeChildren[1].className).toBe(`${BADGE_CLASS} ${options.tone}`);
  expect(badgeChildren[1].textContent).toBe(options.label);
  if (options.extra !== null) {
    expect(badgeChildren[2].tagName).toBe("SPAN");
    expect(badgeChildren[2].className).toBe("text-xs text-gray-500");
    expect(badgeChildren[2].textContent).toBe(options.extra);
  }

  const blockChildren = Array.from(block.children) as HTMLElement[];
  expect(blockChildren.length).toBe(options.resume ? 3 : 2);
  expect(blockChildren[0]).toBe(badgeRow);
  expect(blockChildren[1].tagName).toBe("P");
  expect(blockChildren[1].className).toBe(options.timestampClass);
  expect(blockChildren[1].textContent).toBe(timestampText());
  if (options.resume) {
    expect(blockChildren[2].tagName).toBe("P");
    expect(blockChildren[2].className).toBe("mt-2 text-sm text-gray-600");
    expect(blockChildren[2].textContent).toBe(RESUME);
  }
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

describe("Capacitas job card header (H02c characterization)", () => {
  test("history cards render id, status badge, timestamps and the resume note only for queued_resume", async () => {
    mocks.historyJobs.mockResolvedValue([historyJob(83, "queued_resume"), historyJob(84, "failed")]);
    await mount("storico");

    expectHeading(83, {
      label: "Ripresa pianificata", tone: "bg-violet-50 text-violet-700 ring-violet-200",
      timestampClass: "mt-1 text-xs text-gray-500", extra: null, resume: true,
    });
    expectHeading(84, {
      label: "Fallito", tone: "bg-rose-50 text-rose-700 ring-rose-200",
      timestampClass: "mt-1 text-xs text-gray-500", extra: null, resume: false,
    });
    expect(screen.getAllByText(RESUME)).toHaveLength(1);
  });

  test("inCASS cards add the result summary and keep the lighter timestamp tone", async () => {
    mocks.incassJobs.mockResolvedValue([incassJob(91, "queued_resume", true), incassJob(92, "succeeded", false)]);
    await mount("incass");

    expectHeading(91, {
      label: "Ripresa pianificata", tone: "bg-violet-50 text-violet-700 ring-violet-200",
      timestampClass: "mt-1 text-xs text-gray-400",
      extra: "soggetti 2/? · avvisi 4/5 · pagati 3", resume: true,
    });
    expectHeading(92, {
      label: "Completato", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200",
      timestampClass: "mt-1 text-xs text-gray-400", extra: null, resume: false,
    });
    expect(screen.getAllByText(RESUME)).toHaveLength(1);
  });
});
