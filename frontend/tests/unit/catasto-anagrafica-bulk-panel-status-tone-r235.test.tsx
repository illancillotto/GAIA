import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { AnagraficaBulkPanel } from "@/components/catasto/anagrafica/AnagraficaBulkPanel";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoCreateElaborazioneMassivaScopeExportJob: vi.fn(),
  catastoDeleteElaborazioniMassiveJobs: vi.fn(),
  catastoDownloadElaborazioneMassivaDistrettoExportJob: vi.fn(),
  catastoDownloadElaborazioneMassivaJobExport: vi.fn(),
  catastoGetElaborazioneMassivaDistrettoExportJob: vi.fn(),
  catastoGetElaborazioneMassivaJob: vi.fn(),
  catastoListElaborazioneMassivaDistrettoExportJobs: vi.fn(),
  catastoListDistretti: vi.fn(),
  catastoListComuniExport: vi.fn(),
  catastoDownloadComuneExport: vi.fn(),
  catastoListElaborazioniMassiveJobs: vi.fn(),
  catastoUploadElaborazioneMassivaJob: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));
vi.mock("@/lib/api/catasto-distretto-export-jobs", () => ({
  catastoCreateElaborazioneMassivaScopeExportJob: mocks.catastoCreateElaborazioneMassivaScopeExportJob,
  catastoDownloadElaborazioneMassivaDistrettoExportJob: mocks.catastoDownloadElaborazioneMassivaDistrettoExportJob,
  catastoGetElaborazioneMassivaDistrettoExportJob: mocks.catastoGetElaborazioneMassivaDistrettoExportJob,
  catastoListElaborazioneMassivaDistrettoExportJobs: mocks.catastoListElaborazioneMassivaDistrettoExportJobs,
}));
vi.mock("@/lib/api/catasto", () => ({
  catastoDeleteElaborazioniMassiveJobs: mocks.catastoDeleteElaborazioniMassiveJobs,
  catastoDownloadElaborazioneMassivaJobExport: mocks.catastoDownloadElaborazioneMassivaJobExport,
  catastoGetElaborazioneMassivaJob: mocks.catastoGetElaborazioneMassivaJob,
  catastoListDistretti: mocks.catastoListDistretti,
  catastoListComuniExport: mocks.catastoListComuniExport,
  catastoDownloadComuneExport: mocks.catastoDownloadComuneExport,
  catastoListElaborazioniMassiveJobs: mocks.catastoListElaborazioniMassiveJobs,
  catastoUploadElaborazioneMassivaJob: mocks.catastoUploadElaborazioneMassivaJob,
}));
vi.mock("@/components/table/data-table", () => ({
  DataTable: () => <div data-testid="bulk-results" />,
}));


function bulkJob(id: string, status: string) {
  return {
    id,
    created_at: "2026-07-16T10:00:00Z",
    started_at: null,
    completed_at: null,
    source_filename: `${id}.csv`,
    kind: "CF_PIVA_PARTICELLE",
    status,
    skipped_rows: 0,
    total_rows: 1,
    processed_rows: 0,
    current_label: null,
    error_message: null,
    summary: { total: 1, found: 0, notFound: 0, multiple: 0, invalid: 0, error: 0 },
    results: [],
  };
}

function scopeJob(id: string, status: string) {
  return {
    id, status, scope_kind: "distretti", scope_values: ["01"],
    num_distretto: "01", nome_distretto: "Nord", format: "csv", processed_rows: 1,
    current_label: null, error_message: null, output_filename: "scope.csv",
  };
}

const STATUSES = ["completed", "failed", "pending", "processing"] as const;
const TONE_BY_STATUS = {
  completed: "bg-emerald-50 text-emerald-700",
  failed: "bg-red-50 text-red-700",
  pending: "bg-blue-50 text-blue-700",
  processing: "bg-blue-50 text-blue-700",
} as const;
const HISTORY_LABEL_BY_STATUS = {
  completed: "COMPLETATO",
  failed: "FALLITO",
  pending: "IN CODA",
  processing: "IN ELABORAZIONE",
} as const;

describe("AnagraficaBulkPanel job status badge tones (R235 characterization)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoListDistretti.mockResolvedValue([]);
    mocks.catastoListComuniExport.mockResolvedValue([]);
    mocks.catastoGetElaborazioneMassivaDistrettoExportJob.mockReturnValue(new Promise(() => undefined));
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({
      items: STATUSES.map((status) => bulkJob(`bulk-${status}`, status)),
    });
    mocks.catastoListElaborazioneMassivaDistrettoExportJobs.mockResolvedValue({
      items: STATUSES.map((status) => scopeJob(`scope-${status}`, status)),
    });
  });

  test.each(STATUSES)("scope export badge for a %s job keeps its exact class list", async (status) => {
    render(<AnagraficaBulkPanel />);
    const badge = await screen.findByText(status.toUpperCase());
    expect(badge.tagName).toBe("SPAN");
    expect(badge.className).toBe(`rounded-full px-2.5 py-1 text-xs font-semibold ${TONE_BY_STATUS[status]}`);
  });

  test.each(STATUSES)("history badge for a %s job keeps its exact class list", async (status) => {
    render(<AnagraficaBulkPanel />);
    const badge = await screen.findByText(HISTORY_LABEL_BY_STATUS[status]);
    expect(badge.tagName).toBe("SPAN");
    expect(badge.className).toBe(`rounded-full px-2.5 py-1 ${TONE_BY_STATUS[status]}`);
  });

  test("only completed scope export jobs expose the download button", async () => {
    render(<AnagraficaBulkPanel />);
    await screen.findByText("COMPLETED");
    expect(screen.getAllByRole("button", { name: "Scarica" })).toHaveLength(1);
  });
});
