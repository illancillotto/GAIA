import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

function activeTabSummary(): string {
  const span = screen.getByText((_, element) => element?.tagName === "SPAN"
    && (element.textContent ?? "").startsWith("Scheda attiva:"));
  return span.textContent ?? "";
}

const FULL_REVERSED = [
  "sort_dir=asc",
  "sort_by=tipo",
  "manual=unworked",
  "q=%20mario%20",
  "tab=manuale",
  "page=3",
  "distretto=08",
  "anno=2025",
  "status=chiusa",
  "severita=error",
  "tipo=VAL-02-cf_invalido",
].join("&");

const URL_CASES: Array<[string, string, string | null]> = [
  ["empty query keeps the default status", "", "/catasto/anomalie?status=aperta"],
  ["empty status clears every parameter", "status=", "/catasto/anomalie"],
  ["tab=cf is the default and is dropped", "tab=cf&status=", "/catasto/anomalie"],
  ["canonical default query is not replaced", "status=aperta", null],
  [
    "every parameter is written in the canonical order",
    FULL_REVERSED,
    "/catasto/anomalie?tipo=VAL-02-cf_invalido&severita=error&status=chiusa&anno=2025&distretto=08&page=3"
      + "&tab=manuale&q=mario&manual=unworked&sort_by=tipo&sort_dir=asc",
  ],
  [
    "canonical full query is not replaced",
    "tipo=VAL-05-particella_assente&severita=warning&status=aperta&anno=2024&distretto=291&page=2&tab=ade"
      + "&q=x&manual=without_wizard&sort_by=anno_campagna&sort_dir=asc",
    null,
  ],
  ["tab=manuale", "tab=manuale", "/catasto/anomalie?status=aperta&tab=manuale"],
  ["tab=comune", "tab=comune", "/catasto/anomalie?status=aperta&tab=comune"],
  ["tab=particella", "tab=particella", "/catasto/anomalie?status=aperta&tab=particella"],
  ["tab=ade", "tab=ade", "/catasto/anomalie?status=aperta&tab=ade"],
  ["unknown tab falls back to workspace", "tab=bogus&workspace=comune", "/catasto/anomalie?status=aperta&tab=comune"],
  ["uppercase tab is not a tab id", "tab=ADE&workspace=particella", "/catasto/anomalie?status=aperta&tab=particella"],
  ["workspace alone selects the tab", "workspace=particella", "/catasto/anomalie?status=aperta&tab=particella"],
  ["workspace=cf maps to the default tab", "workspace=cf", "/catasto/anomalie?status=aperta"],
  ["workspace=ade is not a workspace", "tab=&workspace=ade", "/catasto/anomalie?status=aperta"],
  ["workspace=manuale is not a workspace", "workspace=manuale&status=aperta", "/catasto/anomalie?status=aperta"],
  ["valid tab wins over workspace", "tab=manuale&workspace=comune", "/catasto/anomalie?status=aperta&tab=manuale"],
  [
    "default values are dropped",
    "manual=all&sort_by=created_at&sort_dir=desc&page=1&q=%20%20&status=aperta",
    "/catasto/anomalie?status=aperta",
  ],
  ["page 0 falls back to 1", "page=0&status=aperta", "/catasto/anomalie?status=aperta"],
  ["non numeric page falls back to 1", "page=abc&status=aperta", "/catasto/anomalie?status=aperta"],
  ["fractional page is kept", "page=2.5&status=aperta", "/catasto/anomalie?status=aperta&page=2.5"],
  [
    "invalid sort and filter values are normalised",
    "manual=bogus&sort_by=bogus&sort_dir=DESC&status=aperta",
    "/catasto/anomalie?status=aperta",
  ],
  [
    "updated_at sort and without_wizard filter are kept",
    "sort_by=updated_at&manual=without_wizard",
    "/catasto/anomalie?status=aperta&manual=without_wizard&sort_by=updated_at",
  ],
  ["search text is trimmed and encoded", "q=%20a%26b%20c%20&status=aperta", "/catasto/anomalie?status=aperta&q=a%26b+c"],
  ["single filters keep their position", "distretto=8&tipo=X", "/catasto/anomalie?tipo=X&status=aperta&distretto=8"],
  ["anno and severita only", "anno=2023&severita=info&status=", "/catasto/anomalie?severita=info&anno=2023"],
  ["sort_dir alone", "sort_dir=asc&status=", "/catasto/anomalie?sort_dir=asc"],
];

describe("H01b anomalie URL sync", () => {
  test.each(URL_CASES)("%s", async (_name, query, expected) => {
    await mount(query);
    if (expected === null) {
      expect(mocks.router.replace).not.toHaveBeenCalled();
    } else {
      expect(mocks.router.replace.mock.calls).toEqual([[expected]]);
    }
  });

  test("selecting a tab rewrites tab, tipo and page in order", async () => {
    await mount("status=aperta&page=4&sort_dir=asc");
    expect(mocks.router.replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Comuni/ }));
    await waitFor(() => expect(mocks.router.replace).toHaveBeenLastCalledWith(
      "/catasto/anomalie?tipo=VAL-04-comune_invalido&status=aperta&tab=comune&sort_dir=asc",
    ));
    fireEvent.click(screen.getByRole("button", { name: /CF \/ P\.IVA/ }));
    await waitFor(() => expect(mocks.router.replace).toHaveBeenLastCalledWith(
      "/catasto/anomalie?tipo=VAL-02-cf_invalido&status=aperta&sort_dir=asc",
    ));
  });
});

describe("H01b active tab summary", () => {
  test.each([
    ["tab=cf", "Scheda attiva: CF / P.IVA · 11 righe"],
    ["tab=comune", "Scheda attiva: Comuni · 13 righe"],
    ["tab=particella", "Scheda attiva: Particelle · 17 righe"],
    ["tab=ade", "Scheda attiva: Scansione AdE · 19 righe"],
  ])("%s shows its own count", async (query, expected) => {
    await mount(query);
    await waitFor(() => expect(activeTabSummary()).toBe(expected));
  });

  test("manuale tab shows the overview total", async () => {
    mocks.list.mockResolvedValue({ items: [], total: 7, page: 1, page_size: 50 });
    await mount("tab=manuale");
    await waitFor(() => expect(activeTabSummary()).toBe("Scheda attiva: Triage manuale · 7 righe"));
  });

  test("ade tab without a scan summary shows zero", async () => {
    mocks.adeSummary.mockRejectedValue(new Error("down"));
    await mount("tab=ade");
    await waitFor(() => expect(screen.getByText("down")).toBeInTheDocument());
    expect(activeTabSummary()).toBe("Scheda attiva: Scansione AdE · 0 righe");
  });
});
