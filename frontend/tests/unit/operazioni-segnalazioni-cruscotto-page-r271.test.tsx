import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import SegnalazioniCruscottoPage from "@/app/operazioni/segnalazioni/cruscotto/page";

const mocks = vi.hoisted(() => ({
  getReportsDashboard: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getReportsDashboard: mocks.getReportsDashboard,
}));

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({
    title,
    description,
    breadcrumb,
    children,
  }: {
    title: string;
    description: string;
    breadcrumb: string;
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p data-testid="module-breadcrumb">{breadcrumb}</p>
      {children()}
    </section>
  ),
}));

vi.mock("@/components/operazioni/import-white-modal", () => ({
  ImportWhiteModal: ({ open, onClose }: { open: boolean; onClose: (didImport: boolean) => void }) =>
    open ? (
      <div data-testid="import-modal">
        <button type="button" onClick={() => onClose(false)}>
          Chiudi senza import
        </button>
        <button type="button" onClick={() => onClose(true)}>
          Chiudi con import
        </button>
      </div>
    ) : null,
}));

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeItem(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "id",
    external_code: null,
    report_number: "R",
    title: "Titolo",
    description: null,
    status: "open",
    area_code: null,
    reporter_name: null,
    latitude: null,
    longitude: null,
    assigned_responsibles: null,
    completion_time_text: null,
    completion_time_minutes: null,
    created_at: null,
    resolved_at: null,
    source_system: null,
    case_id: null,
    case_status: null,
    events_count: 0,
    events: [],
    ...overrides,
  };
}

const ITEM_A = makeItem({
  id: "a",
  external_code: "A-1",
  report_number: "RA",
  status: "resolved",
  title: "Zeta",
  reporter_name: "Mario",
  created_at: "2026-01-02T10:00:00Z",
  events_count: 2,
  description: "Nota completa A",
  assigned_responsibles: "Uno, Due, ,Tre",
  source_system: "white",
  latitude: 39.9,
  longitude: 8.6,
  case_id: "case-a",
  completion_time_text: "2 ore",
  events: [
    { event_type: "presa_in_carico", event_at: "2026-01-02T11:00:00Z", note: "Nota evento" },
    { event_type: "chiusura", event_at: null, note: null },
  ],
});
const ITEM_B = makeItem({
  id: "b",
  report_number: "B-2",
  status: "open",
  title: "Alfa",
  area_code: "Nord",
  events_count: 5,
  completion_time_minutes: 30,
  assigned_responsibles: "Solo, Coppia",
});
const ITEM_C = makeItem({
  id: "c",
  external_code: "C-3",
  status: "in_progress",
  title: "Media",
  area_code: "Est",
  reporter_name: "Anna",
  created_at: "2026-03-01T10:00:00Z",
  events_count: 0,
  completion_time_minutes: 10,
  latitude: 39.9,
});
const ITEM_D = makeItem({
  id: "d",
  external_code: "D-4",
  status: "resolved",
  title: "Zeta",
  reporter_name: "Mario",
  created_at: "2026-01-02T10:00:00Z",
  events_count: 2,
});

function makeDashboard(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    items: [ITEM_A, ITEM_B, ITEM_C, ITEM_D],
    total: 40,
    page: 1,
    page_size: 25,
    total_pages: 2,
    aggregates: {
      by_status: { open: 10, in_progress: 5, resolved: 20 },
      by_area: [
        { area: "Nord", count: 8 },
        { count: 2 },
        { area: "Vuota" },
      ],
      by_reporter: [{ name: "Mario", count: 3 }, { count: 1 }],
      avg_completion_minutes: 42,
      total_with_events: 7,
      total_without_events: 33,
    },
    ...overrides,
  };
}

function renderPage() {
  return render(<SegnalazioniCruscottoPage />);
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function rowCodes(): string[] {
  const table = screen.getByRole("table");
  return within(table)
    .getAllByRole("row")
    .filter((row) => row.className.includes("cursor-pointer"))
    .map((row) => within(row).getAllByRole("cell")[0].textContent ?? "");
}

function lastParams(): Record<string, string> {
  const calls = mocks.getReportsDashboard.mock.calls;
  return calls[calls.length - 1][0] as Record<string, string>;
}

function sortButton(label: string): HTMLElement {
  return within(screen.getByRole("table")).getByRole("button", { name: label });
}

describe("SegnalazioniCruscottoPage characterization (R271)", () => {
  beforeEach(() => {
    mocks.getReportsDashboard.mockReset();
  });

  test("renders loading state, then hero, metrics, stats and default created_at desc order", async () => {
    const pending = deferred<unknown>();
    mocks.getReportsDashboard.mockReturnValueOnce(pending.promise);
    renderPage();

    expect(screen.getByRole("heading", { name: "Cruscotto segnalazioni" })).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Cruscotto");
    expect(screen.getByText("Caricamento cruscotto in corso.")).toBeInTheDocument();
    expect(screen.getByText("0 segnalazioni con sotto-azioni, 0 senza avanzamenti registrati.")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(mocks.getReportsDashboard).toHaveBeenCalledWith({ page: "1", page_size: "25" });

    await act(async () => {
      pending.resolve(makeDashboard());
    });

    expect(screen.queryByText("Caricamento cruscotto in corso.")).not.toBeInTheDocument();
    expect(screen.getByText("7 segnalazioni con sotto-azioni, 33 senza avanzamenti registrati.")).toBeInTheDocument();
    expect(screen.getByText("Pagina 1 di 2")).toBeInTheDocument();
    expect(rowCodes()).toEqual(["C-3", "A-1", "D-4", "B-2"]);
    expect(sortButton("Data").className).toContain("text-[#1D4E35]");
    expect(sortButton("Codice").className).toContain("text-[#667267]");

    const areaSelect = document.querySelector("select") as HTMLSelectElement;
    const areaLabels = within(areaSelect)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(areaLabels).toEqual(["Tutte le aree", "Nord (8)", "Area non definita (2)", "Vuota (undefined)"]);
    expect(screen.getByText("Mario (3)")).toBeInTheDocument();
    expect(screen.getByText("Segnalatore non definito (1)")).toBeInTheDocument();

    expect(screen.getByText("42 min")).toBeInTheDocument();

    const statusBars = document.querySelectorAll<HTMLElement>("div.h-2.rounded-full.bg-white > div");
    expect(Array.from(statusBars).map((bar) => [bar.className, bar.style.width])).toEqual([
      ["h-2 rounded-full bg-red-500", "25%"],
      ["h-2 rounded-full bg-sky-500", "12.5%"],
      ["h-2 rounded-full bg-emerald-500", "50%"],
    ]);
    const areaBars = document.querySelectorAll<HTMLElement>("div.h-2.rounded-full.bg-\\[\\#edf1eb\\] > div");
    expect(Array.from(areaBars).map((bar) => bar.style.width)).toEqual(["100%", "25%", "10%"]);
  });

  test("renders row cells and responsibles, and expands rows with details", async () => {
    mocks.getReportsDashboard.mockResolvedValueOnce(makeDashboard());
    renderPage();
    await flush();

    const table = screen.getByRole("table");
    const rowA = within(table).getByText("A-1").closest("tr") as HTMLElement;
    const cellsA = within(rowA).getAllByRole("cell");
    expect(cellsA[1]).toHaveTextContent("Completata");
    expect(within(cellsA[1]).getByText("Completata").className).toContain("bg-emerald-50");
    expect(cellsA[2]).toHaveTextContent("ZetaImport White");
    expect(cellsA[3]).toHaveTextContent("—");
    expect(cellsA[4]).toHaveTextContent("Mario");
    expect(cellsA[5]).toHaveTextContent(new Date("2026-01-02T10:00:00Z").toLocaleString("it-IT"));
    expect(cellsA[6]).toHaveTextContent("2 azioni");
    expect(cellsA[7]).toHaveTextContent("2 ore");
    expect(cellsA[8]).toHaveTextContent("UnoDue+1");

    const rowB = within(table).getByText("B-2").closest("tr") as HTMLElement;
    const cellsB = within(rowB).getAllByRole("cell");
    expect(within(cellsB[1]).getByText("Non presa in carico").className).toContain("bg-red-50");
    expect(cellsB[2]).toHaveTextContent("AlfaSegnalazione GAIA");
    expect(cellsB[3]).toHaveTextContent("Nord");
    expect(cellsB[4]).toHaveTextContent("—");
    expect(cellsB[5]).toHaveTextContent("—");
    expect(cellsB[7]).toHaveTextContent("—");
    expect(cellsB[8]).toHaveTextContent("SoloCoppia");

    const rowC = within(table).getByText("C-3").closest("tr") as HTMLElement;
    expect(within(rowC).getByText("In lavorazione").className).toContain("bg-sky-50");
    expect(within(rowC).getAllByRole("cell")[8]).toHaveTextContent("");

    fireEvent.click(rowA);
    expect(screen.getByText("Nota completa A")).toBeInTheDocument();
    expect(screen.getByText("Tre")).toBeInTheDocument();
    const gps = screen.getByRole("link", { name: "39.9, 8.6" });
    expect(gps).toHaveAttribute("href", "https://www.google.com/maps?q=39.9,8.6");
    expect(gps).toHaveAttribute("target", "_blank");
    expect(screen.getByText("presa in carico")).toBeInTheDocument();
    expect(screen.getByText("Nota evento")).toBeInTheDocument();
    expect(screen.getByText("chiusura")).toBeInTheDocument();
    expect(screen.getByText("Nessuna nota associata.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri dettaglio segnalazione" })).toHaveAttribute(
      "href",
      "/operazioni/segnalazioni/a",
    );
    expect(screen.getByRole("link", { name: "Apri pratica collegata" })).toHaveAttribute(
      "href",
      "/operazioni/pratiche/case-a",
    );

    fireEvent.click(rowA);
    expect(screen.queryByText("Nota completa A")).not.toBeInTheDocument();

    fireEvent.click(rowC);
    expect(screen.getByText("Nessuna nota disponibile.")).toBeInTheDocument();
    expect(screen.getByText("Nessun responsabile indicato.")).toBeInTheDocument();
    expect(screen.getByText("Coordinate non disponibili.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna sotto-azione registrata.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Apri pratica collegata" })).not.toBeInTheDocument();
  });

  test("sorts by every column in both directions with stable ties", async () => {
    mocks.getReportsDashboard.mockResolvedValueOnce(makeDashboard());
    renderPage();
    await flush();

    fireEvent.click(sortButton("Data"));
    expect(rowCodes()).toEqual(["B-2", "A-1", "D-4", "C-3"]);

    fireEvent.click(sortButton("Codice"));
    expect(sortButton("Codice").className).toContain("text-[#1D4E35]");
    expect(rowCodes()).toEqual(["A-1", "B-2", "C-3", "D-4"]);
    fireEvent.click(sortButton("Codice"));
    expect(rowCodes()).toEqual(["D-4", "C-3", "B-2", "A-1"]);

    fireEvent.click(sortButton("Stato"));
    expect(rowCodes()).toEqual(["C-3", "B-2", "A-1", "D-4"]);
    fireEvent.click(sortButton("Stato"));
    expect(rowCodes()).toEqual(["A-1", "D-4", "B-2", "C-3"]);

    fireEvent.click(sortButton("Titolo / categoria"));
    expect(rowCodes()).toEqual(["B-2", "C-3", "A-1", "D-4"]);

    fireEvent.click(sortButton("Area"));
    expect(rowCodes()).toEqual(["A-1", "D-4", "C-3", "B-2"]);

    fireEvent.click(sortButton("Segnalatore"));
    expect(rowCodes()).toEqual(["B-2", "C-3", "A-1", "D-4"]);

    fireEvent.click(sortButton("Azioni"));
    expect(rowCodes()).toEqual(["C-3", "A-1", "D-4", "B-2"]);
    fireEvent.click(sortButton("Azioni"));
    expect(rowCodes()).toEqual(["B-2", "A-1", "D-4", "C-3"]);

    fireEvent.click(sortButton("Tempo"));
    expect(rowCodes()).toEqual(["A-1", "D-4", "C-3", "B-2"]);

    fireEvent.click(sortButton("Data"));
    expect(rowCodes()).toEqual(["C-3", "A-1", "D-4", "B-2"]);
  });

  test("filters update request params, reset page and can be cleared", async () => {
    mocks.getReportsDashboard.mockResolvedValue(makeDashboard({ page: 2, total_pages: 3 }));
    renderPage();
    await flush();

    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    await flush();
    expect(lastParams().page).toBe("2");

    const statusPanel = screen.getByText("Filtro stato").parentElement as HTMLElement;
    const openChip = within(statusPanel).getByRole("button", { name: "Non presa in carico" });
    expect(openChip.className).toContain("border-[#d9dfd6]");
    fireEvent.click(openChip);
    await flush();
    expect(openChip.className).toContain("border-[#1D4E35]");
    expect(lastParams()).toEqual({ page: "1", page_size: "25", status_filter: "open" });

    fireEvent.click(within(statusPanel).getByRole("button", { name: "Completata" }));
    await flush();
    expect(lastParams().status_filter).toBe("open,resolved");
    fireEvent.click(openChip);
    await flush();
    expect(lastParams().status_filter).toBe("resolved");

    fireEvent.change(document.querySelector("select") as HTMLSelectElement, { target: { value: "Nord" } });
    fireEvent.change(screen.getByPlaceholderText("Cerca per nome"), { target: { value: "Mario" } });
    fireEvent.change(screen.getByPlaceholderText("Note, codice, segnalatore"), { target: { value: "buca" } });
    const dateInputs = document.querySelectorAll<HTMLInputElement>('input[type="date"]');
    fireEvent.change(dateInputs[0], { target: { value: "2026-01-01" } });
    fireEvent.change(dateInputs[1], { target: { value: "2026-02-01" } });
    await flush();
    expect(lastParams()).toEqual({
      page: "1",
      page_size: "25",
      status_filter: "resolved",
      area_code: "Nord",
      reporter_name: "Mario",
      search: "buca",
      date_from: "2026-01-01",
      date_to: "2026-02-01",
    });

    fireEvent.click(screen.getByRole("button", { name: "Azzera filtri" }));
    await flush();
    expect(lastParams()).toEqual({ page: "1", page_size: "25" });
  });

  test("metric cards apply status filters and pagination buttons move pages", async () => {
    mocks.getReportsDashboard.mockResolvedValue(makeDashboard({ page: 2, total_pages: 3 }));
    renderPage();
    await flush();

    fireEvent.click(screen.getByText("In lavorazione", { selector: "p" }).closest("button") as HTMLElement);
    await flush();
    expect(lastParams().status_filter).toBe("in_progress");
    fireEvent.click(screen.getByText("Completate").closest("button") as HTMLElement);
    await flush();
    expect(lastParams().status_filter).toBe("resolved");
    fireEvent.click(screen.getByText("Non prese in carico").closest("button") as HTMLElement);
    await flush();
    expect(lastParams().status_filter).toBe("open");
    fireEvent.click(screen.getByText("Totale segnalazioni").closest("button") as HTMLElement);
    await flush();
    expect(lastParams().status_filter).toBeUndefined();

    expect(screen.getByText("Pagina 2 di 3")).toBeInTheDocument();
    const prev = screen.getByRole("button", { name: "Precedente" });
    const next = screen.getByRole("button", { name: "Successiva" });
    expect(prev).not.toBeDisabled();
    expect(next).not.toBeDisabled();
    fireEvent.click(next);
    await flush();
    expect(lastParams().page).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Precedente" }));
    await flush();
    expect(lastParams().page).toBe("1");
    const callsAtPageOne = mocks.getReportsDashboard.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Precedente" }));
    await flush();
    expect(mocks.getReportsDashboard.mock.calls.length).toBe(callsAtPageOne);
    expect(lastParams().page).toBe("1");
  });

  test("switches view mode between list and map", async () => {
    mocks.getReportsDashboard.mockResolvedValueOnce(makeDashboard());
    renderPage();
    await flush();

    const mapButton = screen.getByRole("button", { name: "Vista mappa" });
    const listButton = screen.getByRole("button", { name: "Vista lista" });
    expect(listButton.className).toContain("border-[#1D4E35]");
    expect(mapButton.className).toContain("border-[#d9dfd6]");
    fireEvent.click(mapButton);
    expect(screen.getByText("Vista mappa in arrivo")).toBeInTheDocument();
    expect(screen.getByText("Vista geografica delle segnalazioni con marker per stato.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(mapButton.className).toContain("border-[#1D4E35]");
    fireEvent.click(listButton);
    expect(
      screen.getByText("Righe ordinabili con espansione inline su note, timeline, coordinate e responsabili."),
    ).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  test("shows the error message for Error and non-Error failures with empty fallbacks", async () => {
    mocks.getReportsDashboard.mockRejectedValueOnce(new Error("Backend non raggiungibile"));
    const { unmount } = renderPage();
    await flush();

    expect(screen.getByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("Backend non raggiungibile")).toBeInTheDocument();
    expect(screen.getByText("Pagina 1 di 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Precedente" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Successiva" })).toBeDisabled();
    unmount();

    mocks.getReportsDashboard.mockRejectedValueOnce("boom");
    renderPage();
    await flush();
    expect(screen.getByText("Errore caricamento cruscotto")).toBeInTheDocument();
  });

  test("clears a previous error after a successful reload and handles empty aggregates", async () => {
    mocks.getReportsDashboard.mockRejectedValueOnce(new Error("Prima failure"));
    mocks.getReportsDashboard.mockResolvedValueOnce(
      makeDashboard({
        items: [
          makeItem({ id: "e", report_number: "E-5", status: "archived" }),
          makeItem({ id: "f", report_number: "F-6", status: "sospesa" }),
        ],
        total: 0,
        aggregates: {
          by_status: {},
          by_area: [{ area: "Senza conteggio" }],
          by_reporter: [],
          avg_completion_minutes: null,
          total_with_events: 0,
          total_without_events: 0,
        },
      }),
    );
    renderPage();
    await flush();
    expect(screen.getByText("Prima failure")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Azzera filtri" }));
    await flush();
    expect(screen.queryByText("Prima failure")).not.toBeInTheDocument();
    expect(rowCodes()).toEqual(["E-5", "F-6"]);
    const archived = screen.getByText("Archiviata");
    expect(archived.className).toContain("bg-gray-100");
    expect(screen.getByText("sospesa").className).toContain("bg-gray-100");
    expect(screen.getByText("—", { selector: "p" })).toBeInTheDocument();
    const statusBars = document.querySelectorAll<HTMLElement>("div.h-2.rounded-full.bg-white > div");
    expect(Array.from(statusBars).map((bar) => bar.style.width)).toEqual(["6%", "6%", "6%"]);
    const areaBars = document.querySelectorAll<HTMLElement>("div.h-2.rounded-full.bg-\\[\\#edf1eb\\] > div");
    expect(Array.from(areaBars).map((bar) => bar.style.width)).toEqual(["10%"]);
  });

  test("ignores stale responses and failures after dependencies change", async () => {
    const staleSuccess = deferred<unknown>();
    const staleFailure = deferred<unknown>();
    const fresh = deferred<unknown>();
    mocks.getReportsDashboard
      .mockReturnValueOnce(staleSuccess.promise)
      .mockReturnValueOnce(staleFailure.promise)
      .mockReturnValueOnce(fresh.promise);
    renderPage();

    const search = screen.getByPlaceholderText("Note, codice, segnalatore");
    fireEvent.change(search, { target: { value: "a" } });
    fireEvent.change(search, { target: { value: "ab" } });

    await act(async () => {
      staleSuccess.resolve(makeDashboard({ total_pages: 9 }));
      staleFailure.reject(new Error("Risposta obsoleta"));
    });
    expect(screen.getByText("Caricamento cruscotto in corso.")).toBeInTheDocument();
    expect(screen.queryByText("Risposta obsoleta")).not.toBeInTheDocument();

    await act(async () => {
      fresh.resolve(makeDashboard());
    });
    expect(screen.getByText("Pagina 1 di 2")).toBeInTheDocument();
  });

  test("import modal reloads page one only when an import completed", async () => {
    mocks.getReportsDashboard.mockResolvedValue(makeDashboard({ page: 2, total_pages: 3 }));
    renderPage();
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    await flush();
    const callsBefore = mocks.getReportsDashboard.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Importa Excel White" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi senza import" }));
    await flush();
    expect(screen.queryByTestId("import-modal")).not.toBeInTheDocument();
    expect(mocks.getReportsDashboard.mock.calls.length).toBe(callsBefore);

    fireEvent.click(screen.getByRole("button", { name: "Importa Excel White" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi con import" }));
    await flush();
    expect(screen.queryByTestId("import-modal")).not.toBeInTheDocument();
    expect(mocks.getReportsDashboard.mock.calls.length).toBe(callsBefore + 1);
    expect(lastParams().page).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "Importa Excel White" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi con import" }));
    await flush();
    expect(mocks.getReportsDashboard.mock.calls.length).toBe(callsBefore + 2);
    expect(screen.getByRole("link", { name: "Torna alla lista base" })).toHaveAttribute(
      "href",
      "/operazioni/segnalazioni",
    );
  });
});
