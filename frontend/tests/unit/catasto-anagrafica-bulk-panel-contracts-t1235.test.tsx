import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as XLSX from "xlsx";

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
const table = vi.hoisted(() => ({ columns: [] as unknown[], data: [] as unknown[] }));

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
  DataTable: ({ columns, data }: { columns: unknown[]; data: unknown[] }) => {
    table.columns = columns;
    table.data = data;
    return <div data-testid="bulk-results" />;
  },
}));

const CF_KIND = "CF_PIVA_PARTICELLE";
const CADASTRAL_KIND = "COMUNE_FOGLIO_PARTICELLA_INTESTATARI";
const POLL_MS = 1500;

function bulkRow(overrides: Record<string, unknown> = {}) {
  return {
    row_index: 1,
    comune_input: "A357",
    sezione_input: null,
    foglio_input: "5",
    particella_input: "120",
    sub_input: null,
    codice_fiscale_input: null,
    partita_iva_input: null,
    esito: "FOUND",
    message: "Trovato",
    particella_id: null,
    match: null,
    matches: null,
    matches_count: 1,
    ...overrides,
  };
}

function bulkJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "bulk-1",
    created_at: "2026-07-16T10:00:00Z",
    started_at: "2026-07-16T10:00:01Z",
    completed_at: "2026-07-16T10:00:02Z",
    source_filename: "input.csv",
    kind: CADASTRAL_KIND,
    status: "completed",
    skipped_rows: 0,
    total_rows: 1,
    processed_rows: 1,
    current_label: null,
    error_message: null,
    summary: { total: 1, found: 1, notFound: 0, multiple: 0, invalid: 0, error: 0 },
    results: [bulkRow()],
    ...overrides,
  };
}

function scopeJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "scope-1",
    status: "completed",
    scope_kind: "distretti",
    scope_values: ["8"],
    num_distretto: "8",
    nome_distretto: null,
    format: "csv",
    processed_rows: 1,
    current_label: null,
    error_message: null,
    output_filename: "scope.csv",
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function csvFile(contents: string, name = "input.csv"): File {
  const file = new File([contents], name, { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => contents });
  return file;
}

function deferredCsvFile(name: string) {
  const text = deferred<string>();
  const file = new File(["x"], name, { type: "text/csv" });
  Object.defineProperty(file, "text", { value: () => text.promise });
  return { file, text };
}

const VALID_CSV = "comune,foglio,particella\nA357,5,120";

function selectFile(file: File): void {
  fireEvent.change(document.getElementById("catasto-bulk-file") as HTMLInputElement, {
    target: { files: [file] },
  });
}

function button(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

async function flush(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

type Download = { filename: string; blob: Blob };

let downloads: Download[] = [];
let blobs: Blob[] = [];

function detailCellText(row: ReturnType<typeof bulkRow>): string {
  const column = table.columns[4] as {
    cell: (context: { row: { original: ReturnType<typeof bulkRow> } }) => ReactNode;
  };
  const view = render(<>{column.cell({ row: { original: row } })}</>);
  const text = view.container.textContent ?? "";
  view.unmount();
  return text;
}

async function loadResultsThroughHistory(results: unknown[], kind = CADASTRAL_KIND): Promise<void> {
  mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [bulkJob()] });
  mocks.catastoGetElaborazioneMassivaJob.mockResolvedValue(bulkJob({ kind, results }));
  render(<AnagraficaBulkPanel />);
  fireEvent.click(await screen.findByRole("button", { name: "Ricarica risultati" }));
  await screen.findByTestId("bulk-results");
}

const DISTRICT_SHAPES = ["8", "08", "291", "292", "293"];

describe("AnagraficaBulkPanel num_distretto shape", () => {
  beforeEach(setUpDefaults);
  afterEach(tearDown);

  test.each([
    { num: "8", nome: "Alfa", label: "8 · Alfa" },
    { num: "08", nome: "Beta", label: "08 · Beta" },
    { num: "291", nome: null, label: "291" },
    { num: "292", nome: null, label: "292" },
    { num: "293", nome: "Gamma", label: "293 · Gamma" },
  ])("keeps the raw district code $num in the checklist label", async ({ label }) => {
    mocks.catastoListDistretti.mockResolvedValue([
      { num_distretto: "8", nome_distretto: "Alfa" },
      { num_distretto: "08", nome_distretto: "Beta" },
      { num_distretto: "291", nome_distretto: null },
      { num_distretto: "292", nome_distretto: null },
      { num_distretto: "293", nome_distretto: "Gamma" },
    ]);
    render(<AnagraficaBulkPanel />);
    expect(await screen.findByRole("checkbox", { name: label })).not.toBeChecked();
    expect(screen.getAllByRole("checkbox")).toHaveLength(5);
  });

  test.each([
    { clicks: ["8 · Alfa"], expected: ["8"] },
    { clicks: ["08 · Beta"], expected: ["08"] },
    { clicks: ["8 · Alfa", "08 · Beta"], expected: ["8", "08"] },
    { clicks: ["8 · Alfa", "08 · Beta", "291", "292", "293"], expected: ["8", "08", "291", "292", "293"] },
  ])("sends $expected unchanged to the scope export", async ({ clicks, expected }) => {
    mocks.catastoListDistretti.mockResolvedValue([
      { num_distretto: "8", nome_distretto: "Alfa" },
      { num_distretto: "08", nome_distretto: "Beta" },
      { num_distretto: "291", nome_distretto: null },
      { num_distretto: "292", nome_distretto: null },
      { num_distretto: "293", nome_distretto: null },
    ]);
    mocks.catastoCreateElaborazioneMassivaScopeExportJob.mockResolvedValue(scopeJob());
    render(<AnagraficaBulkPanel />);
    await screen.findByRole("checkbox", { name: "8 · Alfa" });
    for (const name of clicks) fireEvent.click(screen.getByRole("checkbox", { name }));
    expect(screen.getByText(`(${clicks.length} selezionati)`)).toBeInTheDocument();
    fireEvent.click(button("Export CSV distretti"));
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(mocks.catastoCreateElaborazioneMassivaScopeExportJob).toHaveBeenCalledTimes(1);
    expect(mocks.catastoCreateElaborazioneMassivaScopeExportJob).toHaveBeenCalledWith("token", "distretti", expected, "csv");
  });

  test.each(DISTRICT_SHAPES)("shows match district %s verbatim in the detail cell", async (num) => {
    const row = bulkRow({ match: { comune: "Arborea", num_distretto: num, superficie_mq: 10000, intestatari: [] } });
    await loadResultsThroughHistory([row]);
    expect(detailCellText(row)).toBe(`ArboreaDistretto: ${num} · Sup. cat.: 1,00 ha`);
  });

  test.each([
    { job: { scope_values: ["8"], num_distretto: "8", nome_distretto: null }, text: "Distretto 8 · CSV" },
    { job: { scope_values: ["08"], num_distretto: "08", nome_distretto: null }, text: "Distretto 08 · CSV" },
    { job: { scope_values: ["8"], num_distretto: "8", nome_distretto: "Alfa" }, text: "Distretto 8 · Alfa · CSV" },
    { job: { scope_values: ["291"], num_distretto: "291", nome_distretto: null }, text: "Distretto 291 · CSV" },
    { job: { scope_values: ["8", "08"], num_distretto: "8, 08", nome_distretto: null }, text: "2 distretti (8, 08) · CSV" },
    {
      job: { scope_values: ["8", "08", "292", "293"], num_distretto: "8, 08, 292, 293", nome_distretto: null },
      text: "4 distretti (8, 08, 292, 293) · CSV",
    },
  ])("describes the export job as $text", async ({ job, text }) => {
    mocks.catastoListElaborazioneMassivaDistrettoExportJobs.mockResolvedValue({ items: [scopeJob(job)] });
    render(<AnagraficaBulkPanel />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe("AnagraficaBulkPanel downloads and templates", () => {
  beforeEach(setUpDefaults);
  afterEach(tearDown);

  test.each([
    {
      index: 0,
      stem: "template-cf-piva-particelle",
      header: "codice_fiscale,partita_iva",
      row: "RSSMRA80A01H501U,",
      parsed: { codice_fiscale: "RSSMRA80A01H501U", partita_iva: "" },
    },
    {
      index: 1,
      stem: "template-particelle-intestatari",
      header: "comune,sezione,foglio,particella,sub",
      row: "A357,,5,120,",
      parsed: { comune: "A357", sezione: "", foglio: "5", particella: "120", sub: "" },
    },
  ])("downloads the exact $stem csv and excel templates", async ({ index, stem, header, row, parsed }) => {
    render(<AnagraficaBulkPanel />);
    await act(async () => undefined);

    fireEvent.click(screen.getAllByRole("button", { name: "Template CSV" })[index]);
    expect(downloads.map((item) => item.filename)).toEqual([`${stem}.csv`]);
    const csv = await downloads[0].blob.text();
    expect(csv.trim().split("\n")).toEqual([header, row]);
    expect(downloads[0].blob.type).toBe("text/csv;charset=utf-8");

    fireEvent.click(screen.getAllByRole("button", { name: "Template Excel" })[index]);
    expect(downloads.map((item) => item.filename)).toEqual([`${stem}.csv`, `${stem}.xlsx`]);
    const workbook = XLSX.read(new Uint8Array(await downloads[1].blob.arrayBuffer()), { type: "array" });
    expect(workbook.SheetNames).toEqual(["template"]);
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.template, { defval: "" })).toEqual([parsed]);
  });

  test("passes only the first 500 rows of a larger result to the table", async () => {
    const results = Array.from({ length: 501 }, (_, index) => bulkRow({ row_index: index + 1 }));
    await loadResultsThroughHistory(results);
    expect(table.data).toHaveLength(500);
    expect(table.data[0]).toEqual(results[0]);
    expect(table.data[499]).toEqual(results[499]);
  });

  test("rebuilds the result columns when the inferred kind changes", async () => {
    const row = bulkRow({ codice_fiscale_input: "RSSMRA80A01H501U", comune_input: null });
    await loadResultsThroughHistory([row], CADASTRAL_KIND);
    const inputCell = () => {
      const column = table.columns[1] as { cell: (context: { row: { original: typeof row } }) => ReactNode };
      const view = render(<>{column.cell({ row: { original: row } })}</>);
      const text = view.container.textContent ?? "";
      view.unmount();
      return text;
    };
    expect(inputCell()).toBe("—Fg.5 Part.120");

    mocks.catastoGetElaborazioneMassivaJob.mockResolvedValue(bulkJob({ kind: CF_KIND, results: [row] }));
    fireEvent.click(button("Ricarica risultati"));
    expect(await screen.findByText(/Colonne: CF input/)).toBeInTheDocument();
    expect(inputCell()).toBe("RSSMRA80A01H501UCF/P.IVA");
  });
});

describe("AnagraficaBulkPanel reset", () => {
  beforeEach(setUpDefaults);
  afterEach(tearDown);

  test("clears results, kind, error and the progress dialog", async () => {
    mocks.catastoUploadElaborazioneMassivaJob.mockResolvedValue(bulkJob());
    mocks.catastoDownloadElaborazioneMassivaJobExport.mockRejectedValue(new Error("Export storico KO"));
    render(<AnagraficaBulkPanel />);

    selectFile(csvFile(VALID_CSV));
    expect(await screen.findByText(/pronto per upload backend/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Elabora righe file/i }));
    expect(await screen.findByText("Elaborazione completata", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByTestId("bulk-results")).toBeInTheDocument();
    expect(screen.getByText("Esportazione")).toBeInTheDocument();

    fireEvent.click(button("Riesporta CSV"));
    expect(await screen.findByText("Export storico KO")).toBeInTheDocument();

    fireEvent.click(button("Reset"));

    expect(screen.queryByTestId("bulk-results")).not.toBeInTheDocument();
    expect(screen.getByText("Nessun risultato")).toBeInTheDocument();
    expect(screen.queryByText("Esportazione")).not.toBeInTheDocument();
    expect(screen.queryByText("Export storico KO")).not.toBeInTheDocument();
    expect(screen.queryByText("Elaborazione completata", { selector: "p" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Nessun file selezionato")).toHaveLength(2);
  });

  test("does not carry the validated flag over to the next file", async () => {
    render(<AnagraficaBulkPanel />);
    selectFile(csvFile(VALID_CSV));
    expect(await screen.findByText(/pronto per upload backend/)).toBeInTheDocument();
    fireEvent.click(button("Reset"));

    const next = deferredCsvFile("next.csv");
    selectFile(next.file);
    expect(screen.getByText("next.csv", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText(/pronto per upload backend/)).not.toBeInTheDocument();

    await act(async () => next.text.resolve(VALID_CSV));
    expect(await screen.findByText(/pronto per upload backend/)).toBeInTheDocument();
  });
});

describe("AnagraficaBulkPanel disabled states while busy", () => {
  beforeEach(setUpDefaults);
  afterEach(tearDown);

  test("keeps Elabora disabled for a selected file that failed validation", async () => {
    render(<AnagraficaBulkPanel />);
    selectFile(csvFile("foglio,particella\n5,120"));
    expect(await screen.findByText(/Colonne minime mancanti/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Elabora righe file/i })).toBeDisabled();
    expect(button("Reset")).toBeEnabled();
  });

  test("locks reset, picker and processing while a file is being validated", async () => {
    render(<AnagraficaBulkPanel />);
    await act(async () => undefined);
    const pending = deferredCsvFile("pending.csv");
    selectFile(pending.file);

    expect(button("Reset")).toBeDisabled();
    expect(document.getElementById("catasto-bulk-file")).toBeDisabled();
    expect(screen.getByRole("button", { name: /Elaborazione file…/ })).toBeDisabled();

    await act(async () => pending.text.resolve(VALID_CSV));
    expect(button("Reset")).toBeEnabled();
    expect(document.getElementById("catasto-bulk-file")).toBeEnabled();
  });

  test("disables templates, the sibling format and the checklists during a scope export", async () => {
    const create = deferred<unknown>();
    mocks.catastoListDistretti.mockResolvedValue([{ num_distretto: "8", nome_distretto: "Alfa" }]);
    mocks.catastoListComuniExport.mockResolvedValue([{ codice: "A357", nome: "Arborea" }]);
    mocks.catastoCreateElaborazioneMassivaScopeExportJob.mockReturnValue(create.promise);
    render(<AnagraficaBulkPanel />);

    const checkbox = await screen.findByRole("checkbox", { name: "8 · Alfa" });
    const comuneCheckbox = await screen.findByRole("checkbox", { name: "Arborea · A357" });
    fireEvent.click(checkbox);
    fireEvent.click(button("Export CSV distretti"));

    expect(button("Export Excel distretti")).toBeDisabled();
    expect(checkbox).toBeDisabled();
    expect(comuneCheckbox).toBeDisabled();
    for (const name of ["Template CSV", "Template Excel"]) {
      for (const template of screen.getAllByRole("button", { name })) expect(template).toBeDisabled();
    }

    await act(async () => create.resolve(scopeJob()));
    expect(await screen.findByRole("button", { name: "Export Excel distretti" })).toBeEnabled();
    expect(checkbox).toBeEnabled();
    expect(comuneCheckbox).toBeEnabled();
  });

  test("disables the history actions during a re-export", async () => {
    const download = deferred<Blob>();
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [bulkJob()] });
    mocks.catastoDownloadElaborazioneMassivaJobExport.mockReturnValue(download.promise);
    render(<AnagraficaBulkPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Riesporta CSV" }));
    expect(button("Ricarica risultati")).toBeDisabled();
    expect(button("Export CSV...")).toBeDisabled();
    expect(button("Export Excel...")).toBeDisabled();

    await act(async () => download.resolve(new Blob(["x"])));
    expect(button("Ricarica risultati")).toBeEnabled();
  });

  test("disables Scarica while a completed export is downloading", async () => {
    const download = deferred<Blob>();
    mocks.catastoListElaborazioneMassivaDistrettoExportJobs.mockResolvedValue({ items: [scopeJob()] });
    mocks.catastoDownloadElaborazioneMassivaDistrettoExportJob.mockReturnValue(download.promise);
    render(<AnagraficaBulkPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Scarica" }));
    expect(button("Scarica")).toBeDisabled();

    await act(async () => download.resolve(new Blob(["x"])));
    expect(button("Scarica")).toBeEnabled();
  });

  test("locks the delete confirmation while the deletion is running", async () => {
    const removal = deferred<void>();
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [bulkJob()] });
    mocks.catastoDeleteElaborazioniMassiveJobs.mockReturnValue(removal.promise);
    render(<AnagraficaBulkPanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Cancella storico" }));
    const dialog = within(screen.getByText("Cancellare lo storico?").parentElement as HTMLElement);
    fireEvent.click(dialog.getByRole("button", { name: "Cancella storico" }));

    expect(dialog.getByRole("button", { name: "Annulla" })).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Cancellazione..." })).toBeDisabled();

    await act(async () => removal.resolve());
    expect(screen.queryByText("Cancellare lo storico?")).not.toBeInTheDocument();
  });

  test("locks every source dialog button while the comune export is running", async () => {
    const download = deferred<Blob>();
    mocks.catastoListComuniExport.mockResolvedValue([{ codice: "A357", nome: "Arborea" }]);
    mocks.catastoDownloadComuneExport.mockReturnValue(download.promise);
    render(<AnagraficaBulkPanel />);

    fireEvent.click(await screen.findByRole("checkbox", { name: "Arborea · A357" }));
    fireEvent.click(button("Export CSV comuni"));
    const dialog = within(screen.getByText("Scegli la fonte dei dati").parentElement as HTMLElement);
    fireEvent.click(dialog.getByRole("button", { name: "Esporta con dato GAIA" }));

    for (const name of ["Esporta con dato GAIA", "Esporta live", "Annulla"]) {
      expect(dialog.getByRole("button", { name })).toBeDisabled();
    }

    await act(async () => download.resolve(new Blob(["x"])));
    expect(screen.queryByText("Scegli la fonte dei dati")).not.toBeInTheDocument();
  });
});

describe("AnagraficaBulkPanel progress and polling (fake timers)", () => {
  beforeEach(() => {
    setUpDefaults();
    vi.useFakeTimers();
  });
  afterEach(tearDown);

  test.each([
    { processed: 2, total: 3, percent: "67%", width: "67%" },
    { processed: 1, total: 3, percent: "33%", width: "33%" },
    { processed: 0, total: 10, percent: "0%", width: "4%" },
    { processed: 0, total: 0, percent: "0%", width: "4%" },
  ])("shows $percent and a $width bar for $processed of $total rows", async ({ processed, total, percent, width }) => {
    mocks.catastoUploadElaborazioneMassivaJob.mockResolvedValue(
      bulkJob({ status: "processing", processed_rows: processed, total_rows: total, current_label: "Lavoro", results: [] }),
    );
    const { container } = render(<AnagraficaBulkPanel />);
    await flush();
    selectFile(csvFile(VALID_CSV));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Elabora righe file/i }));
    await flush();

    expect(screen.getByText(percent)).toBeInTheDocument();
    expect(screen.getByText(`${processed} di ${total} righe`)).toBeInTheDocument();
    expect(container.querySelector<HTMLElement>(".transition-all")?.style.width).toBe(width);
  });

  test("keeps only the five most recent jobs as soon as an upload is accepted", async () => {
    const items = [1, 2, 3, 4, 5].map((n) => bulkJob({ id: `old-${n}`, source_filename: `old-${n}.csv` }));
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items });
    mocks.catastoUploadElaborazioneMassivaJob.mockResolvedValue(
      bulkJob({ id: "new", source_filename: "new.csv", status: "pending", processed_rows: 0, results: [] }),
    );
    render(<AnagraficaBulkPanel />);
    await flush();
    selectFile(csvFile(VALID_CSV));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Elabora righe file/i }));
    await flush();

    expect(screen.getByText("new.csv")).toBeInTheDocument();
    expect(screen.getByText("old-4.csv")).toBeInTheDocument();
    expect(screen.queryByText("old-5.csv")).not.toBeInTheDocument();
  });

  test("trims the recent exports to five when a resumed job is polled", async () => {
    const running = scopeJob({ id: "run", status: "processing", num_distretto: "1", scope_values: ["1"] });
    const others = [2, 3, 4, 5, 6].map((n) => scopeJob({ id: `s-${n}`, num_distretto: String(n), scope_values: [String(n)] }));
    mocks.catastoListElaborazioneMassivaDistrettoExportJobs.mockResolvedValue({ items: [running, ...others] });
    mocks.catastoGetElaborazioneMassivaDistrettoExportJob.mockResolvedValue({ ...running, status: "completed" });
    render(<AnagraficaBulkPanel />);
    await flush();
    expect(screen.getByText("Distretto 6 · CSV")).toBeInTheDocument();

    await advance(POLL_MS);

    expect(screen.getByText("Distretto 5 · CSV")).toBeInTheDocument();
    expect(screen.queryByText("Distretto 6 · CSV")).not.toBeInTheDocument();
  });

  test("the resumed poller stops as soon as the running export becomes terminal", async () => {
    const create = deferred<unknown>();
    const download = deferred<Blob>();
    const pending = scopeJob({ id: "scope-8", status: "pending", output_filename: null });
    mocks.catastoListDistretti.mockResolvedValue([{ num_distretto: "8", nome_distretto: "Alfa" }]);
    mocks.catastoCreateElaborazioneMassivaScopeExportJob.mockReturnValue(create.promise);
    mocks.catastoGetElaborazioneMassivaDistrettoExportJob.mockResolvedValue({ ...pending, status: "completed" });
    mocks.catastoDownloadElaborazioneMassivaDistrettoExportJob.mockReturnValue(download.promise);
    render(<AnagraficaBulkPanel />);
    await flush();
    fireEvent.click(screen.getByRole("checkbox", { name: "8 · Alfa" }));
    fireEvent.click(button("Export CSV distretti"));

    // The export loop arms its timer at T0; the effect poller is armed at T0+100 by the delayed commit.
    await act(async () => {
      create.resolve(pending);
      for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
      vi.advanceTimersByTime(100);
    });
    await advance(POLL_MS - 100);
    expect(mocks.catastoGetElaborazioneMassivaDistrettoExportJob).toHaveBeenCalledTimes(1);

    await advance(200);
    expect(mocks.catastoGetElaborazioneMassivaDistrettoExportJob).toHaveBeenCalledTimes(1);

    await act(async () => download.resolve(new Blob(["x"])));
    expect(downloads).toHaveLength(1);
  });
});

function setUpDefaults(): void {
  vi.clearAllMocks();
  downloads = [];
  blobs = [];
  table.columns = [];
  table.data = [];
  mocks.getStoredAccessToken.mockReturnValue("token");
  mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [] });
  mocks.catastoListElaborazioneMassivaDistrettoExportJobs.mockResolvedValue({ items: [] });
  mocks.catastoListDistretti.mockResolvedValue([]);
  mocks.catastoListComuniExport.mockResolvedValue([]);
  mocks.catastoDeleteElaborazioniMassiveJobs.mockResolvedValue(undefined);
  mocks.catastoDownloadElaborazioneMassivaJobExport.mockResolvedValue(new Blob(["csv"]));
  mocks.catastoDownloadElaborazioneMassivaDistrettoExportJob.mockResolvedValue(new Blob(["csv"]));
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return "blob:bulk";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function record(this: HTMLAnchorElement) {
    downloads.push({ filename: this.download, blob: blobs[blobs.length - 1] });
  });
}

function tearDown(): void {
  vi.useRealTimers();
  vi.restoreAllMocks();
}
