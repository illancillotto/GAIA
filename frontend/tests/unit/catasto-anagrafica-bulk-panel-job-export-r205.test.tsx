import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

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

const CF_KIND = "CF_PIVA_PARTICELLE";
const CADASTRAL_KIND = "COMUNE_FOGLIO_PARTICELLA_INTESTATARI";

function bulkJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "bulk-1",
    created_at: "2026-07-16T10:00:00Z",
    started_at: "2026-07-16T10:00:01Z",
    completed_at: "2026-07-16T10:00:02Z",
    source_filename: "input.csv",
    kind: CF_KIND,
    status: "completed",
    skipped_rows: 0,
    total_rows: 1,
    processed_rows: 1,
    current_label: null,
    error_message: null,
    summary: { total: 1, found: 1, notFound: 0, multiple: 0, invalid: 0, error: 0 },
    results: [
      {
        row_index: 1,
        comune_input: null,
        sezione_input: null,
        foglio_input: null,
        particella_input: null,
        sub_input: null,
        codice_fiscale_input: "RSSMRA80A01H501U",
        partita_iva_input: null,
        esito: "FOUND",
        message: "Trovato",
        particella_id: null,
        match: null,
        matches: null,
        matches_count: 1,
      },
    ],
    ...overrides,
  };
}

let downloads: string[] = [];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe("AnagraficaBulkPanel job export downloads (R205 characterization)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    downloads = [];
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoListDistretti.mockResolvedValue([]);
    mocks.catastoListComuniExport.mockResolvedValue([]);
    mocks.catastoListElaborazioneMassivaDistrettoExportJobs.mockResolvedValue({ items: [] });
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:test") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test.each([
    [CF_KIND, "catasto-intestatari-da-cf"],
    [CADASTRAL_KIND, "catasto-intestatari"],
  ])("history re-export of a %s job downloads %s.csv and .xlsx", async (kind, basename) => {
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [bulkJob({ id: "job-7", kind })] });
    mocks.catastoDownloadElaborazioneMassivaJobExport.mockResolvedValue(new Blob(["x"]));
    render(<AnagraficaBulkPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Riesporta CSV" }));
    await waitFor(() => expect(downloads).toEqual([`${basename}.csv`]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Riesporta Excel" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Riesporta Excel" }));
    await waitFor(() => expect(downloads).toEqual([`${basename}.csv`, `${basename}.xlsx`]));
    expect(mocks.catastoDownloadElaborazioneMassivaJobExport.mock.calls).toEqual([
      ["token", "job-7", "csv"],
      ["token", "job-7", "xlsx"],
    ]);
  });

  test.each([
    [CF_KIND, "catasto-intestatari-da-cf"],
    [CADASTRAL_KIND, "catasto-intestatari"],
  ])("quick export of a reloaded %s job downloads %s.csv and .xlsx", async (kind, basename) => {
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [bulkJob({ id: "job-9", kind })] });
    mocks.catastoGetElaborazioneMassivaJob.mockResolvedValue(bulkJob({ id: "job-9", kind }));
    mocks.catastoDownloadElaborazioneMassivaJobExport.mockResolvedValue(new Blob(["x"]));
    render(<AnagraficaBulkPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Ricarica risultati" }));
    await screen.findByTestId("bulk-results");
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(downloads).toEqual([`${basename}.csv`]));
    await waitFor(() => expect(screen.getByRole("button", { name: "Export Excel" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Export Excel" }));
    await waitFor(() => expect(downloads).toEqual([`${basename}.csv`, `${basename}.xlsx`]));
    expect(mocks.catastoDownloadElaborazioneMassivaJobExport.mock.calls).toEqual([
      ["token", "job-9", "csv"],
      ["token", "job-9", "xlsx"],
    ]);
  });

  test("history re-export marks the panel busy and keeps a previous error on success", async () => {
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [bulkJob()] });
    mocks.catastoGetElaborazioneMassivaJob.mockRejectedValueOnce(new Error("reload failed"));
    const pending = deferred<Blob>();
    mocks.catastoDownloadElaborazioneMassivaJobExport.mockReturnValueOnce(pending.promise);
    render(<AnagraficaBulkPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Ricarica risultati" }));
    expect(await screen.findByText("reload failed")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Riesporta CSV" }));
    expect(mocks.catastoDownloadElaborazioneMassivaJobExport).toHaveBeenCalledWith("token", "bulk-1", "csv");
    expect(await screen.findByRole("button", { name: "Export CSV..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Export Excel..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ricarica risultati" })).toBeDisabled();

    await act(async () => pending.resolve(new Blob(["x"])));
    expect(await screen.findByRole("button", { name: "Riesporta CSV" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Riesporta Excel" })).toBeEnabled();
    expect(downloads).toEqual(["catasto-intestatari-da-cf.csv"]);
    expect(screen.getByText("reload failed")).toBeInTheDocument();
  });

  test("history re-export failures surface the error and release the busy state", async () => {
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [bulkJob()] });
    mocks.catastoDownloadElaborazioneMassivaJobExport
      .mockRejectedValueOnce("opaque failure")
      .mockRejectedValueOnce(new Error("csv broken"));
    render(<AnagraficaBulkPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Riesporta Excel" }));
    expect(await screen.findByText("Errore export job")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Riesporta CSV" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Riesporta CSV" }));
    expect(await screen.findByText("csv broken")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Riesporta Excel" })).toBeEnabled();
    expect(mocks.catastoDownloadElaborazioneMassivaJobExport.mock.calls).toEqual([
      ["token", "bulk-1", "xlsx"],
      ["token", "bulk-1", "csv"],
    ]);
    expect(downloads).toEqual([]);
  });
});
