import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import UtenzeImportPage from "@/app/utenze/import/page";
import type {
  UtenzeImportJob,
  UtenzeImportJobItem,
  UtenzeImportPreview,
  UtenzeImportRunResult,
  UtenzePreviewSubject,
  UtenzeResetResult,
  XlsxImportBatch,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  abortUtenzeRegistryImportJob: vi.fn(),
  deleteUtenzeRegistryImportJob: vi.fn(),
  getUtenzeImportJob: vi.fn(),
  getUtenzeImportJobs: vi.fn(),
  getUtenzeXlsxImportBatch: vi.fn(),
  getUtenzeXlsxImportBatches: vi.fn(),
  importUtenzeSubjectsXlsx: vi.fn(),
  previewUtenzeImport: vi.fn(),
  resetUtenzeData: vi.fn(),
  resumeUtenzeRegistryImportJob: vi.fn(),
  runUtenzeImport: vi.fn(),
  runUtenzeImportFromSubjects: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/utenze/import",
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...mocks,
}));

vi.mock("@/components/utenze/utenze-module-page", () => ({
  UtenzeModulePage: ({
    title,
    children,
  }: {
    title: string;
    children: (context: { token: string; currentUser: unknown; grantedSectionKeys: string[] }) => ReactNode;
  }) => (
    <main data-testid="module-page" data-title={title}>
      {children({ token: "token-1", currentUser: {}, grantedSectionKeys: [] })}
    </main>
  ),
}));

vi.mock("@/components/utenze/utenze-subjects-section", () => ({
  UtenzeSubjectsSection: ({ token }: { token: string }) => <section data-testid="subjects-section">soggetti {token}</section>,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeBatch(overrides: Partial<XlsxImportBatch> = {}): XlsxImportBatch {
  return {
    id: "batch-1",
    requested_by_user_id: 1,
    filename: "anagrafica.xlsx",
    status: "completed",
    total_rows: 10,
    processed_rows: 10,
    inserted: 3,
    updated: 2,
    unchanged: 4,
    anomalies: 1,
    errors: 0,
    error_log: null,
    created_at: "2026-10-01T10:00:00Z",
    started_at: null,
    completed_at: "2026-10-01T11:00:00Z",
    updated_at: "2026-10-01T11:00:00Z",
    ...overrides,
  };
}

function makeItem(overrides: Partial<UtenzeImportJobItem> = {}): UtenzeImportJobItem {
  return {
    id: "item-1",
    subject_id: null,
    letter: "A",
    folder_name: "ROSSI MARIO",
    nas_folder_path: "/nas/A/ROSSI MARIO",
    status: "completed",
    attempt_count: 1,
    warning_count: 0,
    documents_created: 2,
    documents_updated: 1,
    payload_json: null,
    last_error: null,
    started_at: null,
    completed_at: null,
    created_at: "2026-10-01T10:00:00Z",
    updated_at: "2026-10-01T10:00:00Z",
    ...overrides,
  };
}

function makeJob(overrides: Partial<UtenzeImportJob> = {}): UtenzeImportJob {
  return {
    job_id: "job-1",
    requested_by_user_id: 1,
    letter: "REGISTRY",
    status: "completed",
    total_folders: 4,
    imported_ok: 3,
    imported_errors: 1,
    warning_count: 2,
    pending_items: 0,
    running_items: 0,
    completed_items: 3,
    failed_items: 1,
    items: [],
    log_json: null,
    created_at: "2026-10-02T10:00:00Z",
    started_at: null,
    completed_at: "2026-10-02T12:00:00Z",
    updated_at: "2026-10-02T12:00:00Z",
    ...overrides,
  };
}

function makeSubject(overrides: Partial<UtenzePreviewSubject> = {}): UtenzePreviewSubject {
  return {
    folder_name: "folder",
    letter: "A",
    nas_folder_path: "/nas/A/folder",
    source_name_raw: "RAW NAME",
    subject_type: "person",
    requires_review: false,
    confidence: 1,
    cognome: null,
    nome: null,
    codice_fiscale: null,
    ragione_sociale: null,
    partita_iva: null,
    warnings: [],
    documents: [],
    ...overrides,
  };
}

function makePreview(overrides: Partial<UtenzeImportPreview> = {}): UtenzeImportPreview {
  return {
    letter: "ALL",
    archive_root: "/nas",
    generated_at: "2026-10-03T10:00:00Z",
    total_folders: 5,
    parsed_subjects: 4,
    subjects_requiring_review: 1,
    total_documents: 9,
    non_pdf_documents: 2,
    warnings: [{ code: "w", message: "warn", path: null }],
    errors: [],
    subjects: [],
    ...overrides,
  };
}

function makeRunResult(overrides: Partial<UtenzeImportRunResult> = {}): UtenzeImportRunResult {
  return {
    job_id: "snap-1",
    letter: "ALL",
    status: "completed",
    total_folders: 7,
    imported_ok: 6,
    imported_errors: 1,
    warning_count: 5,
    pending_items: 0,
    running_items: 0,
    completed_items: 6,
    failed_items: 1,
    created_subjects: 0,
    updated_subjects: 0,
    created_documents: 0,
    updated_documents: 0,
    generated_at: "2026-10-03T10:00:00Z",
    completed_at: null,
    log_json: null,
    ...overrides,
  };
}

const RESET_RESULT: UtenzeResetResult = {
  cleared_subject_links: 11,
  deleted_documents: 12,
  deleted_audit_logs: 13,
  deleted_import_jobs: 14,
  deleted_import_job_items: 15,
  deleted_storage_files: 16,
} as UtenzeResetResult;

function statValue(label: string, container: HTMLElement = document.body) {
  const caption = within(container).getByText(label, { selector: "p" });
  return caption.nextElementSibling as HTMLElement;
}

function miniStat(eyebrow: string) {
  return screen.getByText(eyebrow, { selector: "p" }).parentElement as HTMLElement;
}

async function renderPage() {
  const utils = render(<UtenzeImportPage />);
  await waitFor(() => expect(mocks.getUtenzeImportJobs).toHaveBeenCalled());
  await waitFor(() => expect(mocks.getUtenzeXlsxImportBatches).toHaveBeenCalled());
  return utils;
}

async function openNas() {
  fireEvent.click(screen.getByRole("button", { name: /Archivio NAS/ }));
  await screen.findByText("Import archivio NAS");
}

beforeEach(() => {
  window.history.replaceState(null, "", "/utenze/import");
  mocks.getUtenzeXlsxImportBatches.mockResolvedValue([]);
  mocks.getUtenzeImportJobs.mockResolvedValue([]);
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();
});

describe("UtenzeImportPage shell and sections", () => {
  test("renders the module wrapper, empty hero stats and the Excel section by default", async () => {
    await renderPage();

    expect(screen.getByTestId("module-page")).toHaveAttribute("data-title", "Import archivio");
    expect(mocks.getUtenzeXlsxImportBatches).toHaveBeenCalledWith("token-1");
    expect(mocks.getUtenzeImportJobs).toHaveBeenCalledWith("token-1");
    expect(within(miniStat("Batch Excel")).getByText("0")).toBeInTheDocument();
    expect(within(miniStat("Ultimo batch Excel")).getByText("—")).toBeInTheDocument();
    expect(within(miniStat("Ultimo batch Excel")).getByText("Nessun batch selezionato.")).toBeInTheDocument();
    expect(within(miniStat("Aggiorna utenze")).getByText("Nessun aggiornamento massivo attivo.")).toBeInTheDocument();
    expect(screen.getByText("Import anagrafica Excel")).toBeInTheDocument();
    expect(screen.queryByText("Storico import Excel")).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Sezioni import utenze" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avvia import anagrafica" })).toBeDisabled();
  });

  test("opens the subjects section from the initial hash and navigates between sections", async () => {
    window.history.replaceState(null, "", "/utenze/import#utenze-soggetti");
    const replaceSpy = vi.spyOn(window.history, "replaceState");
    await renderPage();

    expect(await screen.findByTestId("subjects-section")).toHaveTextContent("soggetti token-1");
    const soggettiButton = screen.getByRole("button", { name: /^Soggetti/ });
    expect(soggettiButton.className).toContain("bg-[#eef7ef]");

    fireEvent.click(screen.getByRole("button", { name: /Anagrafica Excel/ }));
    expect(replaceSpy).toHaveBeenLastCalledWith(null, "", "/utenze/import");
    expect(screen.queryByTestId("subjects-section")).not.toBeInTheDocument();

    fireEvent.click(soggettiButton);
    expect(replaceSpy).toHaveBeenLastCalledWith(null, "", "/utenze/import#utenze-soggetti");
    expect(window.location.hash).toBe("#utenze-soggetti");
    expect(screen.getByTestId("subjects-section")).toBeInTheDocument();
  });
});

describe("UtenzeImportPage Excel import", () => {
  test("tracks a running batch, polls until completion and renders tone classes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const running = makeBatch({ id: "b1", status: "running", processed_rows: 5, total_rows: 0, inserted: 1, updated: 2, unchanged: 3, anomalies: 4 });
    mocks.getUtenzeXlsxImportBatches.mockResolvedValueOnce([running]);
    await renderPage();

    expect(await screen.findByText("Import Excel in corso")).toBeInTheDocument();
    expect(screen.getByText("anagrafica.xlsx · 5/0 righe elaborate")).toBeInTheDocument();
    expect(within(miniStat("Ultimo batch Excel")).getByText("running")).toBeInTheDocument();
    expect(miniStat("Ultimo batch Excel").className).toContain("amber");
    const runningPanel = screen.getByText("Import Excel in corso").closest("div.rounded-2xl") as HTMLElement;
    expect(statValue("Avanzamento", runningPanel)).toHaveTextContent("500%");
    expect(statValue("Avanzamento", runningPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-gray-900");
    expect(statValue("Inseriti", runningPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-emerald-700");
    expect(statValue("Aggiornati", runningPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-sky-700");
    expect(statValue("Invariati", runningPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-gray-900");
    expect(statValue("Anomalie", runningPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-amber-700");
    expect(statValue("Anomalie", runningPanel)).toHaveTextContent("4");

    const completed = makeBatch({ id: "b1", status: "completed", completed_at: null, errors: 2, error_log: [] });
    mocks.getUtenzeXlsxImportBatches.mockResolvedValueOnce([completed]);
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });

    expect(await screen.findByText("Import Excel completato")).toBeInTheDocument();
    expect(mocks.getUtenzeXlsxImportBatches).toHaveBeenCalledTimes(2);
    const completedPanel = screen.getByText("Import Excel completato").closest("div.rounded-2xl") as HTMLElement;
    expect(completedPanel.className).toContain("border-gray-100");
    expect(statValue("Totale righe", completedPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-gray-900");
    expect(statValue("Inseriti", completedPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-emerald-700");
    expect(statValue("Aggiornati", completedPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-sky-700");
    expect(statValue("Invariati", completedPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-gray-900");
    expect(statValue("Anomalie", completedPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-amber-700");
    expect(statValue("Errori", completedPanel)).toHaveAttribute("class", "mt-2 text-2xl font-semibold text-red-700");
    expect(statValue("Errori", completedPanel)).toHaveTextContent("2");
    expect(screen.queryByText(/Dettaglio errori/)).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(mocks.getUtenzeXlsxImportBatches).toHaveBeenCalledTimes(2);
  });

  test("renders history, failed batches and the error log, and switches the active batch", async () => {
    const pending = makeBatch({ id: "b4", filename: "pending.xlsx", status: "pending" });
    const completed = makeBatch({
      id: "b2",
      filename: "ok.xlsx",
      status: "completed",
      error_log: [
        { row: 3, message: "CF mancante", denominazione: "Rossi" },
        { row: 7, message: "PIVA errata", denominazione: "" },
      ],
    });
    const failed = makeBatch({ id: "b3", filename: "ko.xlsx", status: "failed", completed_at: null });
    const running = makeBatch({ id: "b5", filename: "run.xlsx", status: "running" });
    mocks.getUtenzeXlsxImportBatches.mockResolvedValue([completed, failed, running, pending]);
    await renderPage();

    expect(await screen.findByText("Import Excel completato")).toBeInTheDocument();
    expect(screen.getByText("Storico import Excel")).toBeInTheDocument();
    expect(within(miniStat("Batch Excel")).getByText("4")).toBeInTheDocument();
    expect(screen.getByText("Dettaglio errori (2)")).toBeInTheDocument();
    expect(screen.getByText("Riga 3")).toBeInTheDocument();
    expect(screen.getByText("Rossi")).toBeInTheDocument();
    expect(screen.getByText("— PIVA errata")).toBeInTheDocument();
    const completedPanel = screen.getByText("Import Excel completato").closest("div.rounded-2xl") as HTMLElement;
    expect(within(completedPanel).getByText("completed", { selector: "span" }).className).toContain("bg-emerald-50 text-emerald-800");

    const historyRow = (name: string) => screen.getAllByText(name).at(-1)!.closest("div.cursor-pointer") as HTMLElement;
    expect(historyRow("ok.xlsx").className).toContain("border-sky-200");
    expect(within(historyRow("ko.xlsx")).getByText("failed").className).toContain("bg-red-50 text-red-700");
    expect(within(historyRow("run.xlsx")).getByText("running").className).toContain("bg-sky-50 text-sky-700");
    expect(within(historyRow("pending.xlsx")).getByText("pending").className).toContain("bg-gray-100 text-gray-600");
    expect(historyRow("ok.xlsx")).toHaveTextContent("10 righe · +3 inseriti · ↻2 aggiornati · ⚠1 anomalie");

    fireEvent.click(historyRow("ko.xlsx"));
    expect(await screen.findByText("Import Excel fallito")).toBeInTheDocument();
    const failedPanel = screen.getByText("Import Excel fallito").closest("div.rounded-2xl") as HTMLElement;
    expect(failedPanel.className).toContain("border-red-100");
    expect(within(failedPanel).getByText("failed").className).toContain("bg-red-50 text-red-800");
    expect(screen.queryByText(/Dettaglio errori/)).not.toBeInTheDocument();
    expect(historyRow("ko.xlsx").className).toContain("border-sky-200");
    expect(historyRow("ok.xlsx").className).toContain("border-gray-100");
  });

  test("uploads a file with progress, reloads the batches and keeps the matching active batch", async () => {
    const existing = makeBatch({ id: "b1", filename: "old.xlsx" });
    mocks.getUtenzeXlsxImportBatches.mockResolvedValueOnce([existing]);
    await renderPage();
    await screen.findByText("Import Excel completato");

    const upload = deferred<{ batch_id: string; status: string; message: string }>();
    mocks.importUtenzeSubjectsXlsx.mockImplementation((_token: string, _file: File, onProgress: (value: number) => void) => {
      onProgress(40);
      return upload.promise;
    });
    const created = makeBatch({ id: "b9", filename: "new.xlsx", status: "completed" });
    mocks.getUtenzeXlsxImportBatch.mockResolvedValue(created);
    mocks.getUtenzeXlsxImportBatches.mockResolvedValueOnce([created, existing]);

    const input = screen.getByLabelText("File Excel (.xlsx)");
    const file = new File(["x"], "new.xlsx");
    fireEvent.change(input, { target: { files: [file] } });
    const startButton = screen.getByRole("button", { name: "Avvia import anagrafica" });
    expect(startButton).toBeEnabled();
    fireEvent.click(startButton);

    expect(await screen.findByRole("button", { name: "Upload 40%..." })).toBeDisabled();
    expect(input).toBeDisabled();
    expect(mocks.importUtenzeSubjectsXlsx).toHaveBeenCalledWith("token-1", file, expect.any(Function));

    await act(async () => {
      upload.resolve({ batch_id: "b9", status: "pending", message: "ok" });
    });

    expect(mocks.getUtenzeXlsxImportBatch).toHaveBeenCalledWith("token-1", "b9");
    expect(await screen.findByRole("button", { name: "Avvia import anagrafica" })).toBeDisabled();
    await waitFor(() => expect(within(miniStat("Ultimo batch Excel")).getByText("new.xlsx")).toBeInTheDocument());
    expect(mocks.getUtenzeXlsxImportBatches).toHaveBeenCalledTimes(2);
  });

  test("falls back to the first batch or null when the active batch disappears and ignores load failures", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    mocks.getUtenzeXlsxImportBatches.mockResolvedValueOnce([makeBatch({ id: "b1", filename: "first.xlsx", status: "pending" })]);
    await renderPage();
    await screen.findByText("Import Excel in corso");

    mocks.getUtenzeXlsxImportBatches.mockResolvedValueOnce([makeBatch({ id: "b2", filename: "second.xlsx", status: "running" })]);
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    await waitFor(() => expect(within(miniStat("Ultimo batch Excel")).getByText("second.xlsx")).toBeInTheDocument());

    mocks.getUtenzeXlsxImportBatches.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(within(miniStat("Ultimo batch Excel")).getByText("second.xlsx")).toBeInTheDocument();

    mocks.getUtenzeXlsxImportBatches.mockResolvedValueOnce([]);
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    await waitFor(() => expect(within(miniStat("Ultimo batch Excel")).getByText("Nessun batch selezionato.")).toBeInTheDocument());
    expect(screen.queryByText("Import Excel in corso")).not.toBeInTheDocument();
  });

  test("shows upload errors and clears a selected file", async () => {
    await renderPage();
    const input = screen.getByLabelText("File Excel (.xlsx)");
    const startButton = screen.getByRole("button", { name: "Avvia import anagrafica" });

    fireEvent.change(input, { target: { files: [new File(["x"], "a.xlsx")] } });
    mocks.importUtenzeSubjectsXlsx.mockRejectedValueOnce(new Error("File non valido"));
    fireEvent.click(startButton);
    expect(await screen.findByText("File non valido")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avvia import anagrafica" })).toBeEnabled();

    mocks.importUtenzeSubjectsXlsx.mockRejectedValueOnce("boom");
    fireEvent.click(startButton);
    expect(await screen.findByText("Errore import Excel")).toBeInTheDocument();
    expect(screen.queryByText("File non valido")).not.toBeInTheDocument();

    fireEvent.change(input, { target: { files: [] } });
    expect(startButton).toBeDisabled();
    expect(mocks.importUtenzeSubjectsXlsx).toHaveBeenCalledTimes(2);
  });
});

describe("UtenzeImportPage NAS archive", () => {
  test("renders the job history, registry rows and the selected job detail", async () => {
    const registryRunning = makeJob({
      job_id: "reg-run",
      status: "running",
      running_items: 2,
      completed_at: null,
      items: [
        makeItem({ id: "i1", payload_json: { subject_type: "person", requires_review: true }, last_error: "Cartella non trovata" }),
        makeItem({ id: "i2", folder_name: "BIANCHI", payload_json: { subject_type: "", requires_review: false } }),
        makeItem({ id: "i3", folder_name: "VERDI", payload_json: ["x"] }),
      ],
    });
    const registryPending = makeJob({ job_id: "reg-pend", status: "pending" });
    const registryFailed = makeJob({ job_id: "reg-fail", status: "failed" });
    const registryDone = makeJob({ job_id: "reg-done", status: "completed" });
    const all = makeJob({ job_id: "all-1", letter: "ALL", completed_at: null });
    const letter = makeJob({ job_id: "let-b", letter: "B" });
    const unknown = makeJob({ job_id: "let-x", letter: "" });
    mocks.getUtenzeImportJobs.mockResolvedValue([registryRunning, registryPending, registryFailed, registryDone, all, letter, unknown]);
    await renderPage();
    await openNas();

    expect(screen.getByText("Storico aggiornamenti massivi")).toBeInTheDocument();
    expect(within(miniStat("Job import")).getByText("7")).toBeInTheDocument();
    expect(screen.getByText("Archivio completo")).toBeInTheDocument();
    expect(screen.getAllByText("Aggiornamento da anagrafiche")).toHaveLength(4);
    expect(screen.getByText("Lettera B")).toBeInTheDocument();
    expect(screen.getByText("Lettera ?")).toBeInTheDocument();

    const registryRow = (jobId: string) => screen.getAllByText(jobId).find((node) => node.tagName === "P" && node.className.includes("font-mono"))!.closest("div.rounded-lg") as HTMLElement;
    const runningRow = registryRow("reg-run");
    expect(runningRow.className).toContain("border-[#1D4E35]/40");
    expect(runningRow).toHaveTextContent("3 completati · 1 errori · 4 soggetti previsti · 2 warning · 2 in lavorazione");
    expect(within(runningRow).getByRole("button", { name: "Interrompi" })).toBeEnabled();
    expect(within(runningRow).getByRole("button", { name: "Riprendi" })).toBeEnabled();
    expect(within(registryRow("reg-pend")).queryByRole("button", { name: "Interrompi" })).not.toBeInTheDocument();
    expect(within(registryRow("reg-pend")).getByRole("button", { name: "Riprendi" })).toBeInTheDocument();
    expect(within(registryRow("reg-fail")).getByRole("button", { name: "Riprendi" })).toBeInTheDocument();
    expect(within(registryRow("reg-done")).queryByRole("button", { name: "Riprendi" })).not.toBeInTheDocument();
    expect(registryRow("reg-done")).not.toHaveTextContent("in lavorazione");
    expect(registryRow("reg-done").className).toContain("border-gray-100");

    expect(screen.getByText("Dettaglio job selezionato")).toBeInTheDocument();
    expect(screen.getByText("Job reg-run · 3 completati · 1 errori.")).toBeInTheDocument();
    expect(screen.getAllByText("REGISTRY")[0]).toBeInTheDocument();
    expect(screen.getByText("tipo person · review si")).toBeInTheDocument();
    expect(screen.getByText("tipo unknown · review no")).toBeInTheDocument();
    expect(screen.getByText("Cartella non trovata")).toBeInTheDocument();
    expect(screen.getAllByText(/^tipo /)).toHaveLength(2);

    fireEvent.click(within(registryRow("reg-run")).getByText("running"));
    fireEvent.click(within(registryRow("reg-done")).getByText(/Aggiornamento anagrafiche/));
    expect(await screen.findByText("Nessun item disponibile per questo job.")).toBeInTheDocument();

    const allRow = screen.getByText("Archivio completo").closest("div.rounded-lg") as HTMLElement;
    fireEvent.click(within(allRow).getByRole("button", { name: "Dettaglio" }));
    expect(await screen.findByText("Staging")).toBeInTheDocument();
    expect(screen.getByText("Job all-1 · 3 completati · 1 errori.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna preview disponibile")).toBeInTheDocument();
  });

  test("shows empty states and clears jobs when loading fails", async () => {
    mocks.getUtenzeImportJobs.mockRejectedValue(new Error("down"));
    await renderPage();
    await openNas();

    expect(screen.getByText("Nessun job disponibile.")).toBeInTheDocument();
    expect(screen.getByText("Seleziona un job dall'elenco qui sotto per vedere il dettaglio.")).toBeInTheDocument();
    expect(screen.queryByText("Storico aggiornamenti massivi")).not.toBeInTheDocument();
  });

  test("generates previews and reports preview errors", async () => {
    await renderPage();
    await openNas();

    const pendingPreview = deferred<UtenzeImportPreview>();
    mocks.previewUtenzeImport.mockReturnValueOnce(pendingPreview.promise);
    fireEvent.click(screen.getByRole("button", { name: "Genera preview archivio" }));
    expect(await screen.findByRole("button", { name: "Anteprima..." })).toBeDisabled();
    await act(async () => {
      pendingPreview.resolve(
        makePreview({
          subjects: [
            makeSubject({ nas_folder_path: "p1", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA", requires_review: true }),
            makeSubject({ nas_folder_path: "p2", cognome: "Neri", nome: null, partita_iva: "0123" }),
            makeSubject({ nas_folder_path: "p3" }),
            makeSubject({ nas_folder_path: "p4", subject_type: "company", ragione_sociale: "ACME SRL", documents: [{} as never] }),
            makeSubject({ nas_folder_path: "p5", subject_type: "company", source_name_raw: "COMPANY RAW" }),
          ],
        }),
      );
    });

    expect(screen.getByText("Preview archivio completo")).toBeInTheDocument();
    expect(screen.getByText("5 cartelle · 4 soggetti · 9 documenti")).toBeInTheDocument();
    expect(screen.queryByText(/Nessuna cartella trovata/)).not.toBeInTheDocument();
    expect(screen.getByText("Rossi Mario")).toBeInTheDocument();
    expect(screen.getByText("Neri")).toBeInTheDocument();
    expect(screen.getByText("RAW NAME")).toBeInTheDocument();
    expect(screen.getByText("ACME SRL")).toBeInTheDocument();
    expect(screen.getByText("COMPANY RAW")).toBeInTheDocument();
    expect(screen.getByText("RSSMRA · 0 documenti")).toBeInTheDocument();
    expect(screen.getByText("0123 · 0 documenti")).toBeInTheDocument();
    expect(screen.getByText("Identificativo non disponibile · 1 documenti")).toBeInTheDocument();
    expect(screen.getByText("Review", { selector: "span" }).className).toContain("bg-amber-50");
    expect(screen.getAllByText("OK")[0].className).toContain("bg-emerald-50");

    mocks.previewUtenzeImport.mockResolvedValueOnce(makePreview({ letter: "C", total_folders: 0 }));
    fireEvent.click(screen.getByRole("button", { name: "Genera preview archivio" }));
    expect(await screen.findByText("Preview lettera C")).toBeInTheDocument();
    expect(screen.getByText(/Nessuna cartella trovata nell'archivio NAS configurato/)).toBeInTheDocument();

    mocks.previewUtenzeImport.mockRejectedValueOnce(new Error("NAS offline"));
    fireEvent.click(screen.getByRole("button", { name: "Genera preview archivio" }));
    expect(await screen.findByText("NAS offline")).toBeInTheDocument();

    mocks.previewUtenzeImport.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: "Genera preview archivio" }));
    expect(await screen.findByText("Errore preview import")).toBeInTheDocument();
  });

  test("saves snapshots and reports snapshot errors", async () => {
    await renderPage();
    await openNas();

    const snapshotJob = makeJob({ job_id: "snap-1", letter: "ALL" });
    mocks.runUtenzeImport.mockResolvedValueOnce(makeRunResult());
    mocks.getUtenzeImportJob.mockResolvedValueOnce(snapshotJob);
    mocks.getUtenzeImportJobs.mockResolvedValue([snapshotJob]);
    fireEvent.click(screen.getByRole("button", { name: "Salva snapshot" }));
    expect(await screen.findByText("Ultimo snapshot salvato")).toBeInTheDocument();
    expect(screen.getByText("Snapshot snap-1 con stato completed.")).toBeInTheDocument();
    expect(statValue("Cartelle")).toHaveTextContent("7");
    expect(statValue("Soggetti parsati")).toHaveTextContent("6");
    expect(mocks.getUtenzeImportJob).toHaveBeenCalledWith("token-1", "snap-1");
    expect(await screen.findByText("Job snap-1 · 3 completati · 1 errori.")).toBeInTheDocument();
    expect(mocks.getUtenzeImportJobs).toHaveBeenCalledTimes(2);

    mocks.runUtenzeImport.mockRejectedValueOnce(new Error("snapshot ko"));
    fireEvent.click(screen.getByRole("button", { name: "Salva snapshot" }));
    expect(await screen.findByText("snapshot ko")).toBeInTheDocument();

    const pendingSnapshot = deferred<UtenzeImportRunResult>();
    mocks.runUtenzeImport.mockReturnValueOnce(pendingSnapshot.promise);
    fireEvent.click(screen.getByRole("button", { name: "Salva snapshot" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    await act(async () => {
      pendingSnapshot.reject(42);
    });
    expect(await screen.findByText("Errore salvataggio snapshot")).toBeInTheDocument();
  });

  test("resets imported NAS data after confirmation", async () => {
    await renderPage();
    await openNas();
    const confirmSpy = vi.mocked(window.confirm);

    confirmSpy.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Pulisci dati importati NAS" }));
    expect(confirmSpy).toHaveBeenCalledWith("Confermi la pulizia dei dati importati dal NAS? Le anagrafiche resteranno intatte.");
    expect(mocks.resetUtenzeData).not.toHaveBeenCalled();

    const pendingReset = deferred<UtenzeResetResult>();
    mocks.resetUtenzeData.mockReturnValueOnce(pendingReset.promise);
    fireEvent.click(screen.getByRole("button", { name: "Pulisci dati importati NAS" }));
    expect(await screen.findByRole("button", { name: "Reset..." })).toBeDisabled();
    await act(async () => {
      pendingReset.resolve(RESET_RESULT);
    });
    expect(screen.getByText("Reset completato")).toBeInTheDocument();
    expect(statValue("Link NAS puliti")).toHaveTextContent("11");
    expect(statValue("File locali")).toHaveTextContent("16");
    expect(mocks.resetUtenzeData).toHaveBeenCalledWith("token-1");

    mocks.resetUtenzeData.mockRejectedValueOnce(new Error("reset ko"));
    fireEvent.click(screen.getByRole("button", { name: "Pulisci dati importati NAS" }));
    expect(await screen.findByText("reset ko")).toBeInTheDocument();

    mocks.resetUtenzeData.mockRejectedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Pulisci dati importati NAS" }));
    expect(await screen.findByText("Errore reset utenze")).toBeInTheDocument();
  });
});

describe("UtenzeImportPage bulk registry update", () => {
  test("starts a bulk update, polls the tracked job and shows the final summary", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await renderPage();
    await openNas();

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    expect(screen.getByText("Aggiorna utenze da NAS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Aggiorna utenze da NAS")).not.toBeInTheDocument();

    const post = deferred<UtenzeImportRunResult>();
    mocks.runUtenzeImportFromSubjects.mockReturnValueOnce(post.promise);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma aggiornamento" }));

    expect(await screen.findByText("Connessione al server e avvio del job di sincronizzazione…")).toBeInTheDocument();
    expect(screen.queryByText("Aggiorna utenze da NAS")).not.toBeInTheDocument();
    expect(screen.getByText("starting")).toBeInTheDocument();
    expect(statValue("Avanzamento")).toHaveTextContent("3%");
    expect(statValue("Totale soggetti")).toHaveTextContent("…");
    expect(statValue("In lavorazione")).toHaveTextContent("0");
    expect(within(miniStat("Aggiorna utenze")).getByText("In corso")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aggiornamento..." })).toBeDisabled();

    const pendingJob = makeJob({ job_id: "bulk-1", status: "pending", completed_items: 0, failed_items: 0, total_folders: 0 });
    mocks.getUtenzeImportJob.mockResolvedValue(pendingJob);
    mocks.getUtenzeImportJobs.mockResolvedValue([pendingJob]);
    await act(async () => {
      post.resolve(makeRunResult({ job_id: "bulk-1" }));
    });

    expect(await screen.findByText("Job bulk-1: 0/1 soggetti elaborati")).toBeInTheDocument();
    expect(screen.getByText("Job in coda sul worker, in attesa di presa in carico…")).toBeInTheDocument();
    expect(screen.getAllByText("pending").length).toBeGreaterThan(0);
    expect(mocks.runUtenzeImportFromSubjects).toHaveBeenCalledWith("token-1");

    const runningJob = makeJob({ job_id: "bulk-1", status: "running", running_items: 1, completed_items: 1, failed_items: 0, total_folders: 4 });
    mocks.getUtenzeImportJob.mockResolvedValue(runningJob);
    mocks.getUtenzeImportJobs.mockResolvedValue([runningJob]);
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(await screen.findByText("Lettura NAS / aggiornamento documenti in corso…")).toBeInTheDocument();
    expect(statValue("Avanzamento")).toHaveTextContent("25%");
    const runningRow = screen.getAllByText("bulk-1").find((node) => node.className.includes("font-mono"))!.closest("div.rounded-lg") as HTMLElement;
    expect(within(runningRow).getByRole("button", { name: "Riprendi" })).toBeDisabled();
    expect(within(runningRow).getByRole("button", { name: "Elimina" })).toBeDisabled();

    const doneJob = makeJob({
      job_id: "bulk-1",
      letter: null,
      status: "completed",
      completed_items: 3,
      failed_items: 1,
      started_at: "2026-10-04T10:00:00Z",
      log_json: { created_documents: 8, updated_documents: 5 },
    });
    mocks.getUtenzeImportJob.mockResolvedValue(doneJob);
    mocks.getUtenzeImportJobs.mockResolvedValue([doneJob]);
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });

    expect(await screen.findByText("Ultimo aggiornamento utenze da anagrafica")).toBeInTheDocument();
    expect(screen.getByText("Job bulk-1 con stato completed.")).toBeInTheDocument();
    expect(statValue("Soggetti processati")).toHaveTextContent("3");
    expect(statValue("Doc creati")).toHaveTextContent("8");
    expect(statValue("Doc aggiornati")).toHaveTextContent("5");
    expect(screen.queryByText("Aggiornamento utenze da NAS")).not.toBeInTheDocument();
    const callsAfterDone = mocks.getUtenzeImportJob.mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(2400);
    });
    expect(mocks.getUtenzeImportJob).toHaveBeenCalledTimes(callsAfterDone);
  });

  test("derives document totals from items when the job log has no numeric counters", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await renderPage();
    await openNas();

    const items = [makeItem({ id: "a", documents_created: 2, documents_updated: 1 }), makeItem({ id: "b", documents_created: 3, documents_updated: 4 })];
    const runningJob = makeJob({ job_id: "bulk-2", status: "running" });
    mocks.runUtenzeImportFromSubjects.mockResolvedValueOnce(makeRunResult({ job_id: "bulk-2" }));
    mocks.getUtenzeImportJob.mockResolvedValue(runningJob);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma aggiornamento" }));
    expect(await screen.findByText("Job bulk-2: 4/4 soggetti elaborati")).toBeInTheDocument();
    expect(screen.queryByText("Lettura NAS / aggiornamento documenti in corso…")).not.toBeInTheDocument();
    expect(screen.queryByText("Job in coda sul worker, in attesa di presa in carico…")).not.toBeInTheDocument();

    mocks.getUtenzeImportJob.mockResolvedValue(makeJob({ job_id: "bulk-2", status: "failed", items, log_json: { created_documents: 1, updated_documents: "x" } }));
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(await screen.findByText("Ultimo aggiornamento utenze da anagrafica")).toBeInTheDocument();
    expect(statValue("Doc creati")).toHaveTextContent("5");
    expect(statValue("Doc aggiornati")).toHaveTextContent("5");

    for (const log_json of [["entry"], null]) {
      mocks.runUtenzeImportFromSubjects.mockResolvedValueOnce(makeRunResult({ job_id: `bulk-${String(log_json)}` }));
      mocks.getUtenzeImportJob.mockResolvedValue(makeJob({ job_id: `bulk-${String(log_json)}`, status: "completed", items, log_json }));
      fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
      fireEvent.click(screen.getByRole("button", { name: "Conferma aggiornamento" }));
      expect(await screen.findByText(`Job bulk-${String(log_json)} con stato completed.`)).toBeInTheDocument();
      expect(statValue("Doc creati")).toHaveTextContent("5");
    }
  });

  test("reports bulk start failures and keeps tracking without an active job", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await renderPage();
    await openNas();

    mocks.runUtenzeImportFromSubjects.mockRejectedValueOnce(new Error("bulk ko"));
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma aggiornamento" }));
    expect(await screen.findByText("bulk ko")).toBeInTheDocument();
    expect(screen.queryByText("Aggiornamento utenze da NAS")).not.toBeInTheDocument();

    mocks.runUtenzeImportFromSubjects.mockResolvedValueOnce(makeRunResult({ job_id: "bulk-3" }));
    mocks.getUtenzeImportJob.mockRejectedValue("unreachable");
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma aggiornamento" }));
    expect(await screen.findByText("Errore durante l'aggiornamento utenze da NAS")).toBeInTheDocument();
    expect(screen.getByText("Connessione al server e avvio del job di sincronizzazione…")).toBeInTheDocument();
    expect(screen.getByText("starting")).toBeInTheDocument();
    expect(statValue("Avanzamento")).toHaveTextContent("0%");
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.getByText("starting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aggiornamento..." })).toBeDisabled();
  });

  test("ignores a tracked job response that arrives after unmount", async () => {
    await renderPage();
    await openNas();

    const lateJob = deferred<UtenzeImportJob>();
    mocks.runUtenzeImportFromSubjects.mockResolvedValueOnce(makeRunResult({ job_id: "bulk-4" }));
    mocks.getUtenzeImportJob.mockReturnValueOnce(new Promise(() => undefined)).mockReturnValueOnce(lateJob.promise);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma aggiornamento" }));
    await waitFor(() => expect(mocks.getUtenzeImportJob).toHaveBeenCalledTimes(2));
    const jobsCalls = mocks.getUtenzeImportJobs.mock.calls.length;

    cleanup();
    await act(async () => {
      lateJob.resolve(makeJob({ job_id: "bulk-4", status: "completed" }));
    });
    expect(mocks.getUtenzeImportJobs).toHaveBeenCalledTimes(jobsCalls);
  });
});

describe("UtenzeImportPage registry job actions", () => {
  test("aborts registry jobs, updating the tracked job only when it matches", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tracked = makeJob({ job_id: "reg-a", status: "running", completed_items: 0, failed_items: 0 });
    const other = makeJob({ job_id: "reg-b", status: "running" });
    mocks.getUtenzeImportJobs.mockResolvedValue([other, tracked]);
    await renderPage();
    await openNas();

    mocks.runUtenzeImportFromSubjects.mockResolvedValueOnce(makeRunResult({ job_id: "reg-a" }));
    mocks.getUtenzeImportJob.mockResolvedValue(tracked);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma aggiornamento" }));
    expect(await screen.findByText("Job reg-a: 0/4 soggetti elaborati")).toBeInTheDocument();

    const row = (jobId: string) => screen.getAllByText(jobId).find((node) => node.className.includes("font-mono"))!.closest("div.rounded-lg") as HTMLElement;
    expect(within(row("reg-b")).getByRole("button", { name: "Riprendi" })).toBeDisabled();
    expect(within(row("reg-a")).getByRole("button", { name: "Riprendi" })).toBeDisabled();

    const abortOther = deferred<UtenzeImportJob>();
    mocks.abortUtenzeRegistryImportJob.mockReturnValueOnce(abortOther.promise);
    fireEvent.click(within(row("reg-b")).getByRole("button", { name: "Interrompi" }));
    expect(within(row("reg-b")).getAllByRole("button", { name: "…" })).toHaveLength(3);
    await act(async () => {
      abortOther.resolve(makeJob({ job_id: "reg-b", status: "failed" }));
    });
    expect(mocks.abortUtenzeRegistryImportJob).toHaveBeenCalledWith("token-1", "reg-b");
    expect(screen.getByText("Job reg-a: 0/4 soggetti elaborati")).toBeInTheDocument();

    const aborted = makeJob({ job_id: "reg-a", status: "failed", completed_items: 0, failed_items: 4 });
    mocks.abortUtenzeRegistryImportJob.mockResolvedValueOnce(aborted);
    mocks.getUtenzeImportJobs.mockResolvedValue([other, aborted]);
    fireEvent.click(within(row("reg-a")).getByRole("button", { name: "Interrompi" }));
    await waitFor(() => expect(screen.queryByText("Aggiornamento utenze da NAS")).not.toBeInTheDocument());
    expect(within(miniStat("Aggiorna utenze")).getByText("—")).toBeInTheDocument();

    mocks.abortUtenzeRegistryImportJob.mockRejectedValueOnce(new Error("abort ko"));
    fireEvent.click(within(row("reg-b")).getByRole("button", { name: "Interrompi" }));
    expect(await screen.findByText("abort ko")).toBeInTheDocument();
    mocks.abortUtenzeRegistryImportJob.mockRejectedValueOnce({});
    fireEvent.click(within(row("reg-b")).getByRole("button", { name: "Interrompi" }));
    expect(await screen.findByText("Errore durante l'interruzione del job")).toBeInTheDocument();
  });

  test("resumes registry jobs and reports resume errors", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const failed = makeJob({ job_id: "reg-f", status: "failed" });
    mocks.getUtenzeImportJobs.mockResolvedValue([failed]);
    await renderPage();
    await openNas();
    const row = () => screen.getAllByText("reg-f").find((node) => node.className.includes("font-mono"))!.closest("div.rounded-lg") as HTMLElement;

    mocks.resumeUtenzeRegistryImportJob.mockRejectedValueOnce(new Error("resume ko"));
    fireEvent.click(within(row()).getByRole("button", { name: "Riprendi" }));
    expect(await screen.findByText("resume ko")).toBeInTheDocument();
    mocks.resumeUtenzeRegistryImportJob.mockRejectedValueOnce(undefined);
    fireEvent.click(within(row()).getByRole("button", { name: "Riprendi" }));
    expect(await screen.findByText("Errore durante la ripresa del job")).toBeInTheDocument();

    const resumed = makeJob({ job_id: "reg-f", status: "failed", completed_items: 1, failed_items: 1 });
    const resumeRequest = deferred<unknown>();
    mocks.resumeUtenzeRegistryImportJob.mockReturnValueOnce(resumeRequest.promise);
    mocks.getUtenzeImportJob.mockResolvedValue(makeJob({ job_id: "reg-f", status: "running" }));
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    fireEvent.click(within(row()).getByRole("button", { name: "Riprendi" }));
    await act(async () => {
      resumeRequest.resolve({});
    });
    expect(screen.getByRole("button", { name: "Annulla" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Aggiornamento in corso..." })).toBeDisabled();
    mocks.getUtenzeImportJob.mockResolvedValue(resumed);
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    await waitFor(() => expect(mocks.resumeUtenzeRegistryImportJob).toHaveBeenLastCalledWith("token-1", "reg-f"));
    expect(await screen.findByText("Job reg-f con stato failed.")).toBeInTheDocument();
    expect(screen.queryByText("resume ko")).not.toBeInTheDocument();
    expect(within(row()).getByRole("button", { name: "Riprendi" })).toBeEnabled();
  });

  test("enables Riprendi on the tracked row only while its listed status is not active", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const failed = makeJob({ job_id: "reg-t", status: "failed" });
    const other = makeJob({ job_id: "reg-o", status: "pending" });
    mocks.getUtenzeImportJobs.mockResolvedValue([failed, other]);
    await renderPage();
    await openNas();
    const row = (jobId: string) => screen.getAllByText(jobId).find((node) => node.className.includes("font-mono"))!.closest("div.rounded-lg") as HTMLElement;
    const expectButtons = (cases: Array<{ jobId: string; resumeEnabled: boolean; deleteEnabled: boolean }>) => {
      for (const { jobId, resumeEnabled, deleteEnabled } of cases) {
        expect(within(row(jobId)).getByRole("button", { name: "Riprendi" }).hasAttribute("disabled")).toBe(!resumeEnabled);
        expect(within(row(jobId)).getByRole("button", { name: "Elimina" }).hasAttribute("disabled")).toBe(!deleteEnabled);
      }
    };
    expectButtons([
      { jobId: "reg-t", resumeEnabled: true, deleteEnabled: true },
      { jobId: "reg-o", resumeEnabled: true, deleteEnabled: true },
    ]);

    mocks.resumeUtenzeRegistryImportJob.mockResolvedValueOnce({});
    mocks.getUtenzeImportJob.mockResolvedValue(makeJob({ job_id: "reg-t", status: "running" }));
    fireEvent.click(within(row("reg-t")).getByRole("button", { name: "Riprendi" }));
    await waitFor(() => expect(mocks.getUtenzeImportJob).toHaveBeenCalledWith("token-1", "reg-t"));
    await waitFor(() => expect(within(row("reg-t")).getByRole("button", { name: "Elimina" })).toBeDisabled());

    // Tracked row listed as failed: Riprendi resta abilitato; riga non tracciata pending: disabilitato.
    expectButtons([
      { jobId: "reg-t", resumeEnabled: true, deleteEnabled: false },
      { jobId: "reg-o", resumeEnabled: false, deleteEnabled: true },
    ]);
  });

  test("deletes registry jobs after confirmation and clears matching state", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tracked = makeJob({ job_id: "reg-t", status: "running", completed_items: 0, failed_items: 0 });
    const other = makeJob({ job_id: "reg-o", status: "completed" });
    mocks.getUtenzeImportJobs.mockResolvedValue([other, tracked]);
    await renderPage();
    await openNas();
    const row = (jobId: string) => screen.getAllByText(jobId).find((node) => node.className.includes("font-mono"))!.closest("div.rounded-lg") as HTMLElement;
    const confirmSpy = vi.mocked(window.confirm);

    confirmSpy.mockReturnValueOnce(false);
    fireEvent.click(within(row("reg-o")).getByRole("button", { name: "Elimina" }));
    expect(confirmSpy).toHaveBeenCalledWith("Eliminare questo job dallo storico? I soggetti e i documenti già importati non vengono rimossi.");
    expect(mocks.deleteUtenzeRegistryImportJob).not.toHaveBeenCalled();

    mocks.deleteUtenzeRegistryImportJob.mockRejectedValueOnce(new Error("delete ko"));
    fireEvent.click(within(row("reg-o")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("delete ko")).toBeInTheDocument();
    mocks.deleteUtenzeRegistryImportJob.mockRejectedValueOnce(0);
    fireEvent.click(within(row("reg-o")).getByRole("button", { name: "Elimina" }));
    expect(await screen.findByText("Errore durante l'eliminazione del job")).toBeInTheDocument();

    mocks.runUtenzeImportFromSubjects.mockResolvedValueOnce(makeRunResult({ job_id: "reg-t" }));
    mocks.getUtenzeImportJob.mockResolvedValue(tracked);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna utenze" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma aggiornamento" }));
    expect(await screen.findByText("Job reg-t: 0/4 soggetti elaborati")).toBeInTheDocument();
    expect(screen.getByText("Job reg-t · 0 completati · 0 errori.")).toBeInTheDocument();

    mocks.deleteUtenzeRegistryImportJob.mockResolvedValueOnce(undefined);
    mocks.getUtenzeImportJobs.mockResolvedValue([tracked]);
    fireEvent.click(within(row("reg-o")).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(mocks.deleteUtenzeRegistryImportJob).toHaveBeenCalledWith("token-1", "reg-o"));
    await waitFor(() => expect(screen.queryByText("reg-o")).not.toBeInTheDocument());
    expect(screen.getByText("Job reg-t: 0/4 soggetti elaborati")).toBeInTheDocument();

    // Il job tracciato non si puo eliminare: il bottone e disabilitato finche il tracking e attivo.
    expect(within(row("reg-t")).getByRole("button", { name: "Elimina" })).toBeDisabled();

    // Interrompere ferma il tracking ma il job resta attivo (running): pannello e dettaglio restano visibili
    // e "Elimina" si abilita. L'eliminazione azzera activeBulkJob e selectedJob dalla UI reale.
    mocks.abortUtenzeRegistryImportJob.mockResolvedValueOnce(tracked);
    fireEvent.click(within(row("reg-t")).getByRole("button", { name: "Interrompi" }));
    await waitFor(() => expect(within(row("reg-t")).getByRole("button", { name: "Elimina" })).toBeEnabled());
    expect(screen.getByText("Aggiornamento utenze da NAS")).toBeInTheDocument();
    expect(screen.getByText("Job reg-t · 0 completati · 0 errori.")).toBeInTheDocument();

    mocks.deleteUtenzeRegistryImportJob.mockResolvedValueOnce(undefined);
    mocks.getUtenzeImportJobs.mockResolvedValue([]);
    fireEvent.click(within(row("reg-t")).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(mocks.deleteUtenzeRegistryImportJob).toHaveBeenLastCalledWith("token-1", "reg-t"));
    await waitFor(() => expect(screen.queryByText("Aggiornamento utenze da NAS")).not.toBeInTheDocument());
    expect(screen.getByText("Seleziona un job dall'elenco qui sotto per vedere il dettaglio.")).toBeInTheDocument();
  });
});
