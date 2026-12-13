import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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

// Classi attese scritte per esteso (byte per byte, spazi inclusi) per ciascuna modalita della tabella.
const EXPECTED = {
  compact: {
    entityCell: "min-w-[11rem]",
    entityLabel: "font-medium text-gray-900 text-[12px] leading-4",
    entityKey: "mt-1 text-gray-400 text-[10px] leading-4",
    badge: "inline-flex rounded-full font-semibold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[10px]",
    progressCell: "min-w-[8.5rem]",
    progressTrack: "overflow-hidden rounded-full bg-gray-100 h-2",
    progressLabel: "text-[10px] text-gray-500",
    metricCell: "text-[11px] text-gray-600",
    detailCell: "max-w-[20ch] text-[10px] truncate text-gray-500",
    actions: "flex items-center gap-1.5",
    rerun: "font-medium text-[#1D4E35] transition hover:text-[#143726] disabled:cursor-not-allowed disabled:text-gray-300 text-[11px]",
    remove: "font-medium text-gray-500 transition hover:text-gray-800 disabled:cursor-not-allowed disabled:text-gray-300 text-[11px]",
  },
  regular: {
    entityCell: "min-w-[14rem]",
    entityLabel: "font-medium text-gray-900 ",
    entityKey: "mt-1 text-gray-400 text-xs",
    badge: "inline-flex rounded-full font-semibold bg-emerald-50 text-emerald-700 px-2 py-1 text-[11px]",
    progressCell: "min-w-[11rem]",
    progressTrack: "overflow-hidden rounded-full bg-gray-100 h-2.5",
    progressLabel: "text-xs text-gray-500",
    metricCell: "text-sm text-gray-600",
    detailCell: "max-w-[42ch] text-xs truncate text-gray-500",
    actions: "flex items-center gap-2",
    rerun: "font-medium text-[#1D4E35] transition hover:text-[#143726] disabled:cursor-not-allowed disabled:text-gray-300 text-sm",
    remove: "font-medium text-gray-500 transition hover:text-gray-800 disabled:cursor-not-allowed disabled:text-gray-300 text-sm",
  },
};

const COMPLETED: BonificaSyncEntityStatus = {
  job_id: "job-report_types",
  entity: "report_types",
  status: "completed",
  last_started_at: null,
  last_finished_at: null,
  records_synced: 4,
  records_skipped: 0,
  records_errors: 1,
  error_detail: null,
  params_json: null,
};

function setup(role: string) {
  apiMocks.getCurrentUser.mockResolvedValue({ id: 1, username: "op", role } as unknown as CurrentUser);
  apiMocks.getBonificaSyncStatus.mockResolvedValue({ entities: { report_types: COMPLETED } });
  apiMocks.listBonificaOristaneseCredentials.mockResolvedValue([{ id: 1, active: true, last_error: null } as BonificaOristaneseCredential]);
}

function classOf(element: Element | null | undefined): string | null {
  return element ? element.getAttribute("class") : null;
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.getStoredAccessToken.mockReturnValue("tkn");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("classi compact/regular della riga stato per entity", () => {
  test.each([
    ["compact", true, "admin"],
    ["regular", false, "admin"],
    ["compact", true, "viewer"],
    ["regular", false, "viewer"],
  ] as const)("classi esatte in formato %s (embedded=%s, ruolo %s)", async (mode, embedded, role) => {
    setup(role);
    render(<ElaborazioniBonificaSyncWorkspace embedded={embedded} />);
    await waitFor(() => expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument());
    const expected = EXPECTED[mode];
    const admin = role === "admin";

    const cells = Array.from((within(screen.getByRole("table")).getByText("report_types").closest("tr") as HTMLTableRowElement).cells);
    expect(cells).toHaveLength(admin ? 10 : 9);

    expect(classOf(cells[0])).toBe(expected.entityCell);
    const [label, key] = Array.from(cells[0].children);
    expect(label.tagName).toBe("P");
    expect(label.textContent).toBe("Tipologie segnalazione");
    expect(classOf(label)).toBe(expected.entityLabel);
    expect(key.textContent).toBe("report_types");
    expect(classOf(key)).toBe(expected.entityKey);

    expect(classOf(cells[1])).toBeNull();
    expect(classOf(cells[1].firstElementChild)).toBe(expected.badge);

    expect(classOf(cells[2])).toBe(expected.progressCell);
    const progress = cells[2].firstElementChild as HTMLElement;
    expect(classOf(progress)).toBe("space-y-1");
    const [track, progressLabel] = Array.from(progress.children);
    expect(classOf(track)).toBe(expected.progressTrack);
    expect(classOf(track.firstElementChild)).toBe("h-full rounded-full transition-all bg-emerald-500 ");
    expect(progressLabel.tagName).toBe("P");
    expect(classOf(progressLabel)).toBe(expected.progressLabel);

    for (const index of [3, 4, 5, 6, 7]) {
      expect(classOf(cells[index])).toBe(expected.metricCell);
    }
    expect(classOf(cells[8])).toBe(expected.detailCell);

    if (!admin) return;
    expect(classOf(cells[9])).toBe("whitespace-nowrap");
    const actions = cells[9].firstElementChild as HTMLElement;
    expect(classOf(actions)).toBe(expected.actions);
    const [rerun, remove] = Array.from(actions.querySelectorAll("button"));
    expect(rerun.textContent).toBe("Rilancia");
    expect(classOf(rerun)).toBe(expected.rerun);
    expect(remove.textContent).toBe("Cancella");
    expect(classOf(remove)).toBe(expected.remove);
  });
});
