import type { ReactNode } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CatastoAnomaliePage from "@/app/catasto/anomalie/page";

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  router: { replace: vi.fn() },
  token: vi.fn(),
  list: vi.fn(),
  summary: vi.fn(),
  cfItems: vi.fn(),
  comuneItems: vi.fn(),
  particellaItems: vi.fn(),
  adeSummary: vi.fn(),
  adeCandidates: vi.fn(),
  batches: vi.fn(),
  users: vi.fn(),
  categories: vi.fn(),
  severities: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => mocks.router,
  useSearchParams: () => mocks.params,
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api/catasto", () => ({
  catastoListAnomalie: mocks.list,
  catastoGetAnomalieSummary: mocks.summary,
  catastoGetCfWizardItems: mocks.cfItems,
  catastoGetComuneWizardItems: mocks.comuneItems,
  catastoGetParticellaWizardItems: mocks.particellaItems,
  catastoApplyCfWizard: vi.fn(),
  catastoApplyComuneWizard: vi.fn(),
  catastoApplyParticellaWizard: vi.fn(),
  catastoGetAdeStatusScanSummary: mocks.adeSummary,
  catastoGetAdeStatusScanCandidates: mocks.adeCandidates,
  catastoRunAdeStatusScan: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  getElaborazioneBatches: mocks.batches,
  listApplicationUsers: mocks.users,
}));
vi.mock("@/features/operazioni/api/client", () => ({
  getReportCategories: mocks.categories,
  getReportSeverities: mocks.severities,
}));
vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: (props: { children: ReactNode }) => <>{props.children}</>,
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({ ElaborazioneWorkspaceModal: () => null }));
vi.mock("@/components/catasto/workspace-modal", () => ({ CatastoWorkspaceModal: () => null }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("token");
  mocks.list.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
  mocks.summary.mockResolvedValue({ buckets: [], total: 0 });
  mocks.cfItems.mockResolvedValue({ items: [], total: 11, page: 1, page_size: 25 });
  mocks.comuneItems.mockResolvedValue({ items: [], total: 13, page: 1, page_size: 25 });
  mocks.particellaItems.mockResolvedValue({ items: [], total: 17, page: 1, page_size: 25 });
  mocks.adeSummary.mockResolvedValue({ total_unmatched: 19, pending: 0, last_checked_at: null, buckets: [] });
  mocks.adeCandidates.mockResolvedValue({ items: [], total: 0 });
  mocks.batches.mockResolvedValue([]);
  mocks.users.mockResolvedValue({ items: [] });
  mocks.categories.mockResolvedValue([]);
  mocks.severities.mockResolvedValue([]);
});

afterEach(cleanup);

async function mount(query: string): Promise<void> {
  mocks.params = new URLSearchParams(query);
  render(<CatastoAnomaliePage />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Reset contesto" })).toBeEnabled());
}

type ListParams = Record<string, unknown>;
type SummaryParams = Record<string, unknown>;

const NO_FILTERS = { severita: undefined, status: undefined, anno: undefined, distretto: undefined };

const PARAM_CASES: Array<[string, string, ListParams, SummaryParams]> = [
  [
    "empty filters send undefined to both endpoints",
    "status=",
    {
      tipo: undefined,
      ...NO_FILTERS,
      q: undefined,
      sortBy: "created_at",
      sortDir: "desc",
      page: 1,
      pageSize: 50,
    },
    NO_FILTERS,
  ],
  [
    "default query sends the default status to both endpoints",
    "",
    {
      tipo: undefined,
      ...NO_FILTERS,
      status: "aperta",
      q: undefined,
      sortBy: "created_at",
      sortDir: "desc",
      page: 1,
      pageSize: 50,
    },
    { ...NO_FILTERS, status: "aperta" },
  ],
  [
    "every filter is shared by list and summary, tipo and query only by the list",
    "tipo=VAL-02-cf_invalido&severita=error&status=chiusa&anno=2025&distretto=08&page=3&q=%20mario%20"
      + "&sort_by=tipo&sort_dir=asc",
    {
      tipo: "VAL-02-cf_invalido",
      severita: "error",
      status: "chiusa",
      anno: 2025,
      distretto: "08",
      q: "mario",
      sortBy: "tipo",
      sortDir: "asc",
      page: 3,
      pageSize: 50,
    },
    { severita: "error", status: "chiusa", anno: 2025, distretto: "08" },
  ],
  [
    "single shared filters keep their own value",
    "anno=2023&distretto=291&status=",
    {
      tipo: undefined,
      ...NO_FILTERS,
      anno: 2023,
      distretto: "291",
      q: undefined,
      sortBy: "created_at",
      sortDir: "desc",
      page: 1,
      pageSize: 50,
    },
    { ...NO_FILTERS, anno: 2023, distretto: "291" },
  ],
];

describe("R628 loadOverview request parameters", () => {
  test.each(PARAM_CASES)("%s", async (_name, query, listParams, summaryParams) => {
    await mount(query);
    expect(mocks.list.mock.calls).toStrictEqual([["token", listParams]]);
    expect(mocks.summary.mock.calls).toStrictEqual([["token", summaryParams]]);
  });

  test("a missing token skips both endpoints", async () => {
    mocks.token.mockReturnValue(null);
    mocks.params = new URLSearchParams("status=");
    render(<CatastoAnomaliePage />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Reset contesto" })).toBeEnabled());
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.summary).not.toHaveBeenCalled();
  });

  test("an empty page beyond the first resets to page 1 before storing results", async () => {
    mocks.list
      .mockResolvedValueOnce({ items: [], total: 4, page: 3, page_size: 50 })
      .mockResolvedValue({ items: [], total: 4, page: 1, page_size: 50 });
    await mount("page=3&status=&tab=manuale");
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    expect(mocks.list.mock.calls.map((call) => (call[1] as ListParams).page)).toStrictEqual([3, 1]);
    expect(mocks.summary.mock.calls.map((call) => call[1])).toStrictEqual([NO_FILTERS, NO_FILTERS]);
  });

  test("a failing request shows the error message", async () => {
    mocks.summary.mockRejectedValue(new Error("summary down"));
    await mount("status=&tab=manuale");
    await waitFor(() => expect(screen.getByText("summary down")).toBeInTheDocument());
  });
});
