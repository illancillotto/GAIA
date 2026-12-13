import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniCapacitasWorkspace } from "@/components/elaborazioni/capacitas-workspace";
import type { CapacitasSection } from "@/components/elaborazioni/capacitas-workspace";

const mocks = vi.hoisted(() => ({
  token: vi.fn<() => string | null>(),
  credentials: vi.fn(),
  terreniJobs: vi.fn(),
  particelleJobs: vi.fn(),
  historyJobs: vi.fn(),
  incassJobs: vi.fn(),
  authError: vi.fn(),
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
vi.mock("@/components/elaborazioni/workspace-modal", () => ({
  ElaborazioneWorkspaceModal: () => null,
}));

const BASE = "inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ";
const SUCCESS = `${BASE}bg-emerald-50 text-emerald-700 ring-emerald-200`;
const FAILED = `${BASE}bg-rose-50 text-rose-700 ring-rose-200`;
const OTHER = `${BASE}bg-amber-50 text-amber-700 ring-amber-200`;

function jobBase(id: number, status: string, result: unknown) {
  return {
    id,
    credential_id: null,
    requested_by_user_id: 1,
    status,
    mode: "batch",
    payload_json: null,
    subject_count: null,
    result_json: result,
    error_detail: null,
    started_at: "2026-10-08T12:01:00Z",
    completed_at: status === "processing" ? null : "2026-10-08T12:02:00Z",
    created_at: "2026-10-08T12:00:00Z",
    updated_at: "2026-10-08T12:02:00Z",
  };
}

interface BadgeCase {
  section: CapacitasSection;
  list: () => ReturnType<typeof vi.fn>;
  jobs: (statuses: string[]) => unknown[];
  // Expected [status, className] in DOM order for statuses fed in input order.
  expected: Array<[string, string]>;
  statuses: string[];
}

const cases: BadgeCase[] = [
  {
    section: "particelle",
    list: () => mocks.particelleJobs,
    statuses: ["synced", "failed", "imported", "pending"],
    // recent_items are rendered reversed.
    expected: [
      ["pending", OTHER],
      ["imported", OTHER],
      ["failed", FAILED],
      ["synced", SUCCESS],
    ],
    jobs: (statuses) => [
      jobBase(31, "processing", {
        total_items: 10,
        processed_items: 4,
        success_items: 1,
        failed_items: 1,
        skipped_items: 0,
        progress_percent: 40,
        throttle_ms: 100,
        aggressive_window: false,
        recheck_hours: 24,
        recent_items: statuses.map((status, index) => ({
          particella_id: `P-${index}`,
          label: `Particella ${index}`,
          status,
          message: `messaggio ${index}`,
        })),
      }),
    ],
  },
  {
    section: "storico",
    list: () => mocks.historyJobs,
    statuses: ["imported", "failed", "synced", "skipped"],
    expected: [
      ["imported", SUCCESS],
      ["failed", FAILED],
      ["synced", OTHER],
      ["skipped", OTHER],
    ],
    jobs: (statuses) => [
      jobBase(32, "succeeded", {
        items: statuses.map((status, index) => ({
          subject_id: `S-${index}`,
          resolved_subject_id: null,
          idxana: null,
          status,
          history_records_total: 2,
          imported_records: 1,
          skipped_records: 0,
          message: null,
          error: null,
        })),
        processed: statuses.length,
        imported: 1,
        skipped: 0,
        failed: 1,
        snapshot_records_imported: 0,
      }),
    ],
  },
  {
    section: "incass",
    list: () => mocks.incassJobs,
    statuses: ["synced", "failed", "imported", "pending"],
    expected: [
      ["synced", SUCCESS],
      ["failed", FAILED],
      ["imported", OTHER],
      ["pending", OTHER],
    ],
    jobs: (statuses) => [
      jobBase(33, "succeeded", {
        items: statuses.map((status, index) => ({
          subject_id: `S-${index}`,
          identifier: `CF-${index}`,
          display_name: `Soggetto ${index}`,
          status,
          notices_found: 1,
          notices_synced: 1,
          error: null,
        })),
        processed_subjects: statuses.length,
        failed_subjects: 1,
        notices_found: statuses.length,
        notices_synced: statuses.length,
      }),
    ],
  },
];

function rowBadges(container: HTMLElement) {
  return Array.from(container.querySelectorAll("table.data-table tbody td > span"));
}

beforeEach(() => {
  mocks.token.mockReturnValue("session-token");
  mocks.credentials.mockResolvedValue([]);
  mocks.terreniJobs.mockResolvedValue([]);
  mocks.particelleJobs.mockResolvedValue([]);
  mocks.historyJobs.mockResolvedValue([]);
  mocks.incassJobs.mockResolvedValue([]);
  mocks.authError.mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe.each(cases)("Capacitas $section item status badge", (current) => {
  test("maps each item status to the section-specific pill class", async () => {
    current.list().mockResolvedValue(current.jobs(current.statuses));
    const { container } = render(<ElaborazioniCapacitasWorkspace initialSection={current.section} />);

    await screen.findByText(current.expected[0][0], { selector: "table.data-table tbody td > span" });
    const badges = rowBadges(container);

    expect(badges.map((badge) => [badge.textContent, badge.className])).toEqual(current.expected);
    for (const badge of badges) {
      expect(badge.tagName).toBe("SPAN");
      expect(badge.childNodes).toHaveLength(1);
      expect(badge.firstChild?.nodeType).toBe(Node.TEXT_NODE);
      expect(badge.parentElement?.tagName).toBe("TD");
      expect(badge.parentElement?.childNodes).toHaveLength(1);
      expect(badge.attributes).toHaveLength(1);
    }
  });
});
