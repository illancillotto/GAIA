import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import AnagraficaPage from "@/app/utenze/page";
import type {
  UtenzeDocumentSummary,
  UtenzeImportJob,
  UtenzeStats,
  UtenzeSubjectListItem,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  getUtenzeStats: vi.fn<typeof import("@/lib/api").getUtenzeStats>(),
  getUtenzeSubjects: vi.fn<typeof import("@/lib/api").getUtenzeSubjects>(),
  getUtenzeImportJobs: vi.fn<typeof import("@/lib/api").getUtenzeImportJobs>(),
  searchUtenzeSubjects: vi.fn<typeof import("@/lib/api").searchUtenzeSubjects>(),
  getUtenzeDocumentSummary: vi.fn<typeof import("@/lib/api").getUtenzeDocumentSummary>(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => mocks.searchParams,
}));
vi.mock("@/lib/api", () => ({
  getUtenzeStats: mocks.getUtenzeStats,
  getUtenzeSubjects: mocks.getUtenzeSubjects,
  getUtenzeImportJobs: mocks.getUtenzeImportJobs,
  searchUtenzeSubjects: mocks.searchUtenzeSubjects,
  getUtenzeDocumentSummary: mocks.getUtenzeDocumentSummary,
}));
vi.mock("@/components/utenze/utenze-module-page", () => ({
  UtenzeModulePage: ({ children }: { children: (context: { token: string }) => ReactNode }) => (
    <div data-testid="module-page">{children({ token: "r325-token" })}</div>
  ),
}));
vi.mock("@/components/utenze/utenze-create-subject-trigger", () => ({
  UtenzeCreateSubjectTrigger: ({ onCreated, buttonContent }: { onCreated: () => Promise<void>; buttonContent: ReactNode }) => (
    <button type="button" onClick={() => void onCreated()}>
      {buttonContent}
    </button>
  ),
}));

const timestamp = "2026-10-22T08:00:00Z";
const ROW_BASE = "flex w-full items-center justify-between rounded-lg border border-gray-100";
const ROW_TAIL = "text-left transition hover:bg-gray-50";

function statsFixture(overrides: Partial<UtenzeStats> = {}): UtenzeStats {
  return {
    total_subjects: 11,
    total_persons: 7,
    total_companies: 4,
    total_unknown: 0,
    total_documents: 23,
    requires_review: 0,
    active_subjects: 10,
    inactive_subjects: 1,
    documents_unclassified: 5,
    deceased_updates_last_24h: 0,
    deceased_updates_current_month: 0,
    deceased_updates_current_year: 0,
    by_letter: {},
    ...overrides,
  };
}

function subjectFixture(overrides: Partial<UtenzeSubjectListItem> = {}): UtenzeSubjectListItem {
  return {
    id: "subject-r325",
    subject_type: "person",
    status: "active",
    source_system: "gaia",
    source_external_id: null,
    source_name_raw: "ROSSI_MARIO",
    display_name: "Rossi Mario",
    codice_fiscale: "RSSMRA80A01H501U",
    partita_iva: null,
    nas_folder_path: null,
    nas_folder_letter: "R",
    requires_review: false,
    imported_at: null,
    document_count: 3,
    created_at: timestamp,
    updated_at: timestamp,
    ...overrides,
  };
}

function jobFixture(overrides: Partial<UtenzeImportJob> = {}): UtenzeImportJob {
  return {
    job_id: "job-r325",
    requested_by_user_id: null,
    letter: "A",
    status: "completed",
    total_folders: 1,
    imported_ok: 9,
    imported_errors: 1,
    warning_count: 2,
    pending_items: 0,
    running_items: 0,
    completed_items: 1,
    failed_items: 0,
    items: [],
    log_json: null,
    created_at: timestamp,
    started_at: null,
    completed_at: timestamp,
    updated_at: timestamp,
    ...overrides,
  };
}

function summaryFixture(overrides: Partial<UtenzeDocumentSummary> = {}): UtenzeDocumentSummary {
  return {
    total_documents: 30,
    documents_unclassified: 4,
    classified_documents: 26,
    by_doc_type: [{ doc_type: "visura", count: 12 }],
    recent_unclassified: [
      {
        document_id: "doc-r325",
        subject_id: "subject-unclassified",
        subject_display_name: "Bianchi Anna",
        filename: "scansione.pdf",
        doc_type: "unknown",
        classification_source: "auto",
        created_at: timestamp,
      },
    ],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setDashboardData(subjects: UtenzeSubjectListItem[], jobs: UtenzeImportJob[], stats = statsFixture()) {
  mocks.getUtenzeStats.mockResolvedValue(stats);
  mocks.getUtenzeSubjects.mockResolvedValue({ items: subjects, total: subjects.length, page: 1, page_size: 6 });
  mocks.getUtenzeImportJobs.mockResolvedValue(jobs);
}

async function renderLoaded() {
  const view = render(<AnagraficaPage />);
  await waitFor(() => expect(screen.queryByText("Caricamento soggetti in corso.")).not.toBeInTheDocument());
  return view;
}

function recentSubjectsPanel(): HTMLElement {
  return screen.getByText("Soggetti recenti").closest("article") as HTMLElement;
}

function searchPanel(): HTMLElement {
  return screen.getByText("Ricerca soggetti").closest("article") as HTMLElement;
}

beforeEach(() => {
  mocks.searchParams = new URLSearchParams();
  mocks.getUtenzeStats.mockReset();
  mocks.getUtenzeSubjects.mockReset();
  mocks.getUtenzeImportJobs.mockReset();
  mocks.searchUtenzeSubjects.mockReset();
  mocks.getUtenzeDocumentSummary.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("R325 utenze dashboard characterization", () => {
  test("loads stats, recent subjects and jobs with their rows and tones", async () => {
    const subjects = [
      subjectFixture(),
      subjectFixture({
        id: "subject-company",
        subject_type: "company",
        display_name: "Azienda Srl",
        codice_fiscale: null,
        partita_iva: "12345678901",
        nas_folder_letter: null,
        requires_review: true,
        document_count: 0,
      }),
      subjectFixture({
        id: "subject-unknown",
        subject_type: "unknown",
        display_name: "Ignoto",
        codice_fiscale: null,
        partita_iva: null,
      }),
    ];
    const jobs = [
      jobFixture({ job_id: "j1", letter: "ALL", status: "completed" }),
      jobFixture({ job_id: "j2", letter: null, status: "failed", completed_at: null }),
      jobFixture({ job_id: "j3", letter: "B", status: "active" }),
      jobFixture({ job_id: "j4", letter: "C", status: "inactive" }),
      jobFixture({ job_id: "j5", letter: "D", status: "running" }),
      jobFixture({ job_id: "j6", letter: "E", status: "completed" }),
    ];
    setDashboardData(
      subjects,
      jobs,
      statsFixture({
        requires_review: 2,
        deceased_updates_last_24h: 1,
        deceased_updates_current_month: 2,
        deceased_updates_current_year: 3,
      }),
    );

    await renderLoaded();

    expect(mocks.getUtenzeStats).toHaveBeenCalledWith("r325-token");
    expect(mocks.getUtenzeSubjects).toHaveBeenCalledWith("r325-token", { pageSize: 6 });
    expect(mocks.getUtenzeImportJobs).toHaveBeenCalledWith("r325-token");
    expect(mocks.searchUtenzeSubjects).not.toHaveBeenCalled();
    expect(screen.getByText("7 PF · 4 PG")).toBeInTheDocument();
    expect(screen.getByText("5 non classificati")).toBeInTheDocument();
    expect(screen.getByText("1 completi")).toBeInTheDocument();
    expect(screen.getByText("Panoramica documenti")).toBeInTheDocument();
    expect(screen.getByText("Ricerca pronta")).toBeInTheDocument();

    const panel = recentSubjectsPanel();
    const rows = within(panel).getAllByRole("button");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveClass("px-3", "py-2.5");
    expect(rows[0].getAttribute("class")).toBe(`${ROW_BASE} px-3 py-2.5 ${ROW_TAIL}`);
    expect(within(rows[0]).getByText("PERSON")).toHaveClass("bg-emerald-50", "text-emerald-700");
    expect(within(rows[0]).getByText("RSSMRA80A01H501U · 3 documenti · R")).toBeInTheDocument();
    expect(within(rows[0]).getByText("OK")).toHaveClass("bg-gray-100", "text-gray-600");
    expect(within(rows[1]).getByText("COMPANY")).toHaveClass("bg-sky-50", "text-sky-700");
    expect(within(rows[1]).getByText("12345678901 · 0 documenti · ?")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Review")).toHaveClass("bg-amber-50", "text-amber-700");
    expect(within(rows[2]).getByText("UNKNOWN")).toHaveClass("bg-amber-50", "text-amber-700");
    expect(within(rows[2]).getByText("Identificativo non disponibile · 3 documenti · R")).toBeInTheDocument();

    expect(screen.getByText("Archivio completo")).toBeInTheDocument();
    expect(screen.getByText("Lettera ?")).toBeInTheDocument();
    expect(screen.getByText("Lettera B")).toBeInTheDocument();
    expect(screen.queryByText("Lettera E")).not.toBeInTheDocument();
    expect(screen.getByText("failed")).toHaveClass("bg-rose-50");
    expect(screen.getByText("inactive")).toHaveClass("bg-rose-50");
    expect(screen.getByText("active")).toHaveClass("bg-emerald-50");
    expect(screen.getByText("running")).toHaveClass("bg-amber-50");
    expect(screen.getAllByText("9 importati · 1 errori · 2 warning")).toHaveLength(5);
  });

  test("shows empty states and load error with Error and non-Error rejections", async () => {
    setDashboardData([], []);
    await renderLoaded();
    expect(screen.getByText("Nessun soggetto disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessuno snapshot disponibile")).toBeInTheDocument();
    cleanup();

    mocks.getUtenzeStats.mockRejectedValueOnce(new Error("Stats KO"));
    await renderLoaded();
    expect(screen.getByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("Stats KO")).toBeInTheDocument();
    cleanup();

    mocks.getUtenzeStats.mockRejectedValueOnce("boom");
    await renderLoaded();
    expect(screen.getByText("Errore nel caricamento modulo")).toBeInTheDocument();
  });

  test("keeps loading state when unmounted before the dashboard load settles and reloads after creation", async () => {
    const pending = deferred<UtenzeStats>();
    mocks.getUtenzeStats.mockReturnValueOnce(pending.promise);
    mocks.getUtenzeSubjects.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 6 });
    mocks.getUtenzeImportJobs.mockResolvedValue([]);
    const view = render(<AnagraficaPage />);
    expect(screen.getByText("Caricamento soggetti in corso.")).toBeInTheDocument();
    expect(screen.getByText("Caricamento import in corso.")).toBeInTheDocument();
    view.unmount();
    await act(async () => {
      pending.resolve(statsFixture());
      await pending.promise;
    });

    setDashboardData([], []);
    await renderLoaded();
    expect(mocks.getUtenzeStats).toHaveBeenCalledTimes(2);
    setDashboardData([subjectFixture({ display_name: "Creato Ora" })], []);
    fireEvent.click(screen.getByRole("button", { name: "Crea nuovo utente" }));
    await waitFor(() => expect(screen.getByText("Creato Ora")).toBeInTheDocument());
    expect(mocks.getUtenzeStats).toHaveBeenCalledTimes(3);
  });

  test("runs the subject search through short, pending, empty, results and error states", async () => {
    setDashboardData([], []);
    await renderLoaded();
    const input = screen.getByRole("searchbox");

    fireEvent.change(input, { target: { value: "RO" } });
    expect(await screen.findByText("Inserisci almeno 3 lettere")).toBeInTheDocument();
    expect(mocks.searchUtenzeSubjects).not.toHaveBeenCalled();

    const pending = deferred<Awaited<ReturnType<typeof import("@/lib/api").searchUtenzeSubjects>>>();
    mocks.searchUtenzeSubjects.mockReturnValueOnce(pending.promise);
    fireEvent.change(input, { target: { value: " ros " } });
    expect(await screen.findByText("Ricerca in corso per “ros”.")).toBeInTheDocument();
    expect(mocks.searchUtenzeSubjects).toHaveBeenCalledWith("r325-token", "ros", 12);
    await act(async () => {
      pending.resolve({ items: [], total: 0, page: 1, page_size: 12 });
      await pending.promise;
    });
    expect(await screen.findByText("Nessun risultato")).toBeInTheDocument();
    expect(screen.getByText("Nessun soggetto trovato per “ros”.")).toBeInTheDocument();

    mocks.searchUtenzeSubjects.mockResolvedValueOnce({
      items: [
        subjectFixture(),
        subjectFixture({
          id: "s2",
          subject_type: "company",
          display_name: "Rossi Srl",
          codice_fiscale: null,
          partita_iva: "98765432109",
          nas_folder_letter: null,
          requires_review: true,
        }),
        subjectFixture({ id: "s3", display_name: "Rossi Ignoto", codice_fiscale: null, partita_iva: null }),
      ],
      total: 5,
      page: 1,
      page_size: 12,
    });
    fireEvent.change(input, { target: { value: "ross" } });
    expect(await screen.findByText("Mostrati i primi 3")).toBeInTheDocument();
    const rows = within(searchPanel()).getAllByRole("button");
    expect(rows).toHaveLength(3);
    expect(rows[0].getAttribute("class")).toBe(`${ROW_BASE} px-4 py-3 ${ROW_TAIL}`);
    expect(within(rows[0]).getByText("PERSON")).toHaveClass("bg-emerald-50");
    expect(within(rows[0]).getByText("RSSMRA80A01H501U · 3 documenti · R")).toBeInTheDocument();
    expect(within(rows[0]).getByText("OK")).toHaveClass("bg-gray-100", "text-gray-600");
    expect(within(rows[1]).getByText("COMPANY")).toHaveClass("bg-sky-50");
    expect(within(rows[1]).getByText("98765432109 · 3 documenti · ?")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Review")).toHaveClass("bg-amber-50", "text-amber-700");
    expect(within(rows[2]).getByText("Identificativo non disponibile · 3 documenti · R")).toBeInTheDocument();

    mocks.searchUtenzeSubjects.mockResolvedValueOnce({ items: [subjectFixture()], total: 1, page: 1, page_size: 12 });
    fireEvent.change(input, { target: { value: "rossi" } });
    await waitFor(() => expect(screen.queryByText(/Mostrati i primi/)).not.toBeInTheDocument());
    expect(within(searchPanel()).getAllByRole("button")).toHaveLength(1);

    mocks.searchUtenzeSubjects.mockRejectedValueOnce(new Error("Search KO"));
    fireEvent.change(input, { target: { value: "rossa" } });
    expect(await screen.findByText("Search KO")).toBeInTheDocument();

    mocks.searchUtenzeSubjects.mockRejectedValueOnce("boom");
    fireEvent.change(input, { target: { value: "rosse" } });
    expect(await screen.findByText("Errore durante la ricerca")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "" } });
    expect(await screen.findByText("Ricerca pronta")).toBeInTheDocument();
  });

  test("syncs the search term from the URL and opens the subject modal from both lists", async () => {
    mocks.searchParams = new URLSearchParams("search=%20bia%20");
    mocks.searchUtenzeSubjects.mockResolvedValue({
      items: [subjectFixture({ id: "found", display_name: "Bianchi Found" })],
      total: 1,
      page: 1,
      page_size: 12,
    });
    setDashboardData([subjectFixture({ id: "recent", display_name: "Recente Uno" })], []);
    const view = await renderLoaded();
    expect(screen.getByRole("searchbox")).toHaveValue("bia");
    await screen.findByText("Bianchi Found");

    mocks.searchParams = new URLSearchParams("search=imm");
    view.rerender(<AnagraficaPage />);
    await waitFor(() => expect(screen.getByRole("searchbox")).toHaveValue("imm"));
    await waitFor(() => expect(mocks.searchUtenzeSubjects).toHaveBeenLastCalledWith("r325-token", "imm", 12));
    await screen.findByText("Bianchi Found");

    fireEvent.click(within(searchPanel()).getByRole("button"));
    expect(screen.getByText("Dettaglio soggetto")).toBeInTheDocument();
    expect(screen.getByTitle("Dettaglio Bianchi Found")).toHaveAttribute("src", "/utenze/found?embedded=1");
    expect(screen.getByRole("link", { name: "Apri pagina" })).toHaveAttribute("href", "/utenze/found");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Dettaglio soggetto")).not.toBeInTheDocument();

    fireEvent.click(within(recentSubjectsPanel()).getByRole("button"));
    expect(screen.getByTitle("Dettaglio Recente Uno")).toHaveAttribute("src", "/utenze/recent?embedded=1");
  });

  test("opens the document summary, caches it and opens an unclassified subject", async () => {
    setDashboardData([], []);
    await renderLoaded();
    const pending = deferred<UtenzeDocumentSummary>();
    mocks.getUtenzeDocumentSummary.mockReturnValueOnce(pending.promise);

    fireEvent.click(screen.getByRole("button", { name: "Riepilogo documenti" }));
    expect(screen.getByText("Caricamento riepilogo documenti...")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Riepilogo documenti" }));
    expect(mocks.getUtenzeDocumentSummary).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve(summaryFixture());
      await pending.promise;
    });

    expect(await screen.findByText("Classificazione per categoria")).toBeInTheDocument();
    expect(screen.getByText("26")).toBeInTheDocument();
    expect(screen.getByText("visura")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Riepilogo documenti", { selector: "p" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Riepilogo documenti" }));
    expect(mocks.getUtenzeDocumentSummary).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /scansione\.pdf/ }));
    expect(screen.queryByText("Classificazione per categoria")).not.toBeInTheDocument();
    expect(screen.getByTitle("Dettaglio Bianchi Anna")).toHaveAttribute("src", "/utenze/subject-unclassified?embedded=1");
  });

  test("shows empty unclassified list and summary errors", async () => {
    setDashboardData([], []);
    await renderLoaded();
    mocks.getUtenzeDocumentSummary.mockResolvedValueOnce(summaryFixture({ recent_unclassified: [], by_doc_type: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Riepilogo documenti" }));
    expect(await screen.findByText("Nessun documento non classificato.")).toBeInTheDocument();
    cleanup();

    setDashboardData([], []);
    await renderLoaded();
    mocks.getUtenzeDocumentSummary.mockRejectedValueOnce(new Error("Summary KO"));
    fireEvent.click(screen.getByRole("button", { name: "Riepilogo documenti" }));
    expect(await screen.findByText("Summary KO")).toBeInTheDocument();
    expect(screen.queryByText("Classificazione per categoria")).not.toBeInTheDocument();
    cleanup();

    setDashboardData([], []);
    await renderLoaded();
    mocks.getUtenzeDocumentSummary.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Riepilogo documenti" }));
    expect(await screen.findByText("Errore caricamento riepilogo documenti")).toBeInTheDocument();
  });
});
