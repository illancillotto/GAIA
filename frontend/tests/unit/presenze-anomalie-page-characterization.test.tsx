import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PresenzeAnomaliePage from "@/app/presenze/anomalie/page";
import { currentMonthValue, monthLabel, previousMonthValue } from "@/lib/presenze-anomaly-months";

type Row = Record<string, unknown> & { id: string };
type Column = {
  header: string;
  accessorKey: string;
  cell?: (context: { row: { original: Row } }) => ReactNode;
};

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  getCurrentUser: vi.fn(),
  getPresenzeDailyRecord: vi.fn(),
  getPresenzeAnomalyMonthSummary: vi.fn(),
  listPresenzeAnomalyRecords: vi.fn(),
  listPresenzeCollaborators: vi.fn(),
  updatePresenzeDailyRecord: vi.fn(),
  rowClick: { current: null as null | ((row: { id: string }) => void) },
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  getCurrentUser: mocks.getCurrentUser,
  getPresenzeAnomalyMonthSummary: mocks.getPresenzeAnomalyMonthSummary,
  getPresenzeDailyRecord: mocks.getPresenzeDailyRecord,
  listPresenzeAnomalyRecords: mocks.listPresenzeAnomalyRecords,
  listPresenzeCollaborators: mocks.listPresenzeCollaborators,
  updatePresenzeDailyRecord: mocks.updatePresenzeDailyRecord,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: ReactNode; title: string }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children, variant }: { children: ReactNode; variant: string }) => <span data-variant={variant}>{children}</span>,
}));

vi.mock("@/components/presenze/whatsapp-reminder-alert", () => ({
  WhatsAppReminderAlert: ({ record }: { record: { id: string } }) => <div data-testid="whatsapp-alert">{record.id}</div>,
}));

vi.mock("@/components/table/data-table", () => ({
  DataTable: ({ data, columns, onRowClick }: { data: Row[]; columns: Column[]; onRowClick: (row: Row) => void }) => {
    mocks.rowClick.current = onRowClick;
    return (
      <div data-testid="anomalie-table">
        {data.map((row) => (
          <div key={row.id} data-testid={`row-${row.id}`}>
            {columns.map((column) => (
              <div key={column.header} data-testid={`cell-${row.id}-${column.header}`}>
                {column.cell ? column.cell({ row: { original: row } }) : String(row[column.accessorKey] ?? "")}
              </div>
            ))}
            <button type="button" onClick={() => onRowClick(row)}>
              apri {row.id}
            </button>
          </div>
        ))}
      </div>
    );
  },
}));

const currentMonth = currentMonthValue();
const previousMonth = previousMonthValue(currentMonth);

function makeRow(id: string, overrides: Record<string, unknown> = {}): Row {
  return {
    id,
    work_date: `${currentMonth}-03`,
    collaborator_name: "AMADU SALVATORE",
    collaborator_code: "1854",
    company: "CBO",
    status: "Anomala",
    programmed_schedule: "OPESAB",
    evidenze: "Ore mancanti",
    has_anomalies: true,
    has_requests: false,
    special_day: false,
    km_value: null,
    ...overrides,
  };
}

function makeDetail(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    collaborator_id: "collab-1",
    work_date: `${currentMonth}-03`,
    schedule_code: "SCH",
    straordinario_minutes: 90,
    mpe_minutes: null,
    km_value: 12,
    trasferta_minutes: 75,
    trasferta_montano: false,
    reperibilita_unit: "days",
    reperibilita_quantity: 1,
    override_straordinario_minutes: 65,
    override_mpe_minutes: null,
    manual_note: "nota iniziale",
    detail_status: "Giornata anomala",
    stato: "Stato raw",
    detail_programmed_schedule: "OPESAB",
    detail_anomalies: [{ "Anomalia giornata": "Ore mancanti" }],
    detail_error: null,
    detail_requests: [],
    special_day: false,
    effective_extra_minutes: null,
    punches: [],
    ...overrides,
  };
}

function listResponse(items: Row[]) {
  return { items, total: items.length, page: 1, page_size: 5000 };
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

const collaborator = {
  id: "collab-1",
  employee_code: "1854",
  name: "AMADU SALVATORE",
};

async function renderWithRows(rows: Row[]) {
  mocks.listPresenzeAnomalyRecords.mockResolvedValue(listResponse(rows));
  render(<PresenzeAnomaliePage />);
  await waitFor(() => expect(screen.getByText(`${rows.length} righe`)).toBeInTheDocument());
}

async function openRow(id: string) {
  fireEvent.click(screen.getByRole("button", { name: `apri ${id}` }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Salva rettifiche" })).toBeInTheDocument());
}

describe("Presenze anomalie page characterization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rowClick.current = null;
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getCurrentUser.mockResolvedValue({ id: 1, username: "admin" });
    mocks.listPresenzeCollaborators.mockResolvedValue({ items: [collaborator], total: 1, page: 1, page_size: 200 });
    mocks.getPresenzeDailyRecord.mockImplementation(async (_token: string, id: string) => makeDetail(id));
  });

  test("does nothing without a stored token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<PresenzeAnomaliePage />);
    expect(screen.getByText("0 righe")).toBeInTheDocument();
    expect(screen.getByText("Seleziona una giornata per aprire il pannello operativo.")).toBeInTheDocument();
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
    expect(mocks.listPresenzeAnomalyRecords).not.toHaveBeenCalled();
    expect(screen.queryByText(/Cerca anomalie negli ultimi/)).toBeNull();
  });

  test("shows session errors with Error message and fallback text", async () => {
    mocks.getCurrentUser.mockRejectedValueOnce(new Error("sessione scaduta"));
    await renderWithRows([makeRow("r1")]);
    expect(await screen.findByText("sessione scaduta")).toBeInTheDocument();
  });

  test("shows fallback text when collaborator loading fails with a non-Error", async () => {
    mocks.listPresenzeCollaborators.mockRejectedValueOnce("boom");
    mocks.listPresenzeAnomalyRecords.mockResolvedValue(listResponse([makeRow("r1")]));
    render(<PresenzeAnomaliePage />);
    expect(await screen.findByText("Errore caricamento anomalie")).toBeInTheDocument();
  });

  test("shows row loading errors and the loading placeholders", async () => {
    const pending = deferred<unknown>();
    mocks.listPresenzeAnomalyRecords.mockReturnValueOnce(pending.promise);
    render(<PresenzeAnomaliePage />);
    expect(screen.getByText("Caricamento...")).toBeInTheDocument();
    expect(screen.getByText("Caricamento anomalie...")).toBeInTheDocument();
    await act(async () => pending.reject(new Error("lista non disponibile")));
    expect(await screen.findByText("lista non disponibile")).toBeInTheDocument();
    expect(screen.getByText("0 righe")).toBeInTheDocument();
  });

  test("shows fallback row loading error for non-Error rejections", async () => {
    mocks.listPresenzeAnomalyRecords.mockRejectedValueOnce("nope");
    render(<PresenzeAnomaliePage />);
    expect(await screen.findByText("Errore caricamento anomalie")).toBeInTheDocument();
  });

  test("renders table cells, counters and passes backend filters", async () => {
    await renderWithRows([
      makeRow("r1"),
      makeRow("r2", { has_anomalies: false, special_day: true, has_requests: true, status: null, evidenze: null }),
      makeRow("r3", { has_anomalies: false, special_day: false, status: "Ok" }),
    ]);

    const statusCell1 = screen.getByTestId("cell-r1-Stato");
    expect(within(statusCell1).getByText("Anomala")).toHaveAttribute("data-variant", "danger");
    expect(within(statusCell1).queryByText("richieste")).toBeNull();
    expect(within(statusCell1).queryByText("speciale")).toBeNull();
    const statusCell2 = screen.getByTestId("cell-r2-Stato");
    expect(within(statusCell2).getByText("—")).toHaveAttribute("data-variant", "warning");
    expect(within(statusCell2).getByText("richieste")).toBeInTheDocument();
    expect(within(statusCell2).getByText("speciale")).toBeInTheDocument();
    expect(within(screen.getByTestId("cell-r3-Stato")).getByText("Ok")).toHaveAttribute("data-variant", "neutral");
    expect(screen.getByTestId("cell-r1-Evidenze")).toHaveTextContent("Ore mancanti");
    expect(screen.getByTestId("cell-r2-Evidenze")).toHaveTextContent("—");
    expect(screen.getByTestId("cell-r1-Collaboratore")).toHaveTextContent("AMADU SALVATORE1854 · CBO");
    expect(screen.getByTestId("cell-r1-Data")).toHaveTextContent(`${currentMonth}-03`);
    expect(screen.getByTestId("cell-r1-Orario")).toHaveTextContent("OPESAB");

    expect(screen.getByText("giornate con alert").previousElementSibling).toHaveTextContent("1");
    expect(screen.getByText("giornate con richieste").previousElementSibling).toHaveTextContent("1");
    expect(screen.getByText("festivi / fuori orario").previousElementSibling).toHaveTextContent("1");

    const [firstCall] = mocks.listPresenzeAnomalyRecords.mock.calls;
    expect(firstCall[1]).toEqual({
      dateFrom: `${currentMonth}-01`,
      dateTo: expect.stringMatching(new RegExp(`^${currentMonth}-\\d{2}$`)),
      collaboratorId: undefined,
      q: undefined,
      onlyAnomalies: true,
      onlyRequests: false,
      page: 1,
      pageSize: 5000,
    });

    await screen.findByRole("option", { name: "AMADU SALVATORE (1854)" });
    fireEvent.change(screen.getByLabelText("Collaboratore"), { target: { value: "collab-1" } });
    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: "  ferie  " } });
    fireEvent.click(screen.getByLabelText("Solo anomalie"));
    fireEvent.click(screen.getByLabelText("Solo richieste"));
    await waitFor(() =>
      expect(mocks.listPresenzeAnomalyRecords).toHaveBeenLastCalledWith(
        "token",
        expect.objectContaining({ collaboratorId: "collab-1", q: "ferie", onlyAnomalies: false, onlyRequests: true }),
      ),
    );

    fireEvent.change(screen.getByLabelText("Mese operativo"), { target: { value: "2025-02" } });
    await waitFor(() =>
      expect(mocks.listPresenzeAnomalyRecords).toHaveBeenLastCalledWith(
        "token",
        expect.objectContaining({ dateFrom: "2025-02-01", dateTo: "2025-02-28" }),
      ),
    );
  });

  test("scans months: pending text, empty result and fallback error", async () => {
    mocks.listPresenzeAnomalyRecords.mockResolvedValue(listResponse([]));
    render(<PresenzeAnomaliePage />);
    await screen.findByText(/Nessuna anomalia in/);
    expect(screen.queryByText("Collegamenti rapidi per mese")).toBeNull();
    const scanButton = screen.getByRole("button", { name: "Cerca anomalie negli ultimi 12 mesi" });
    expect(scanButton.parentElement).toHaveClass("mt-3");

    const pending = deferred<{ items: Array<{ month: string; count: number }> }>();
    mocks.getPresenzeAnomalyMonthSummary.mockReturnValueOnce(pending.promise);
    fireEvent.click(scanButton);
    expect(await screen.findByText("Ricerca anomalie nei mesi precedenti…")).toBeInTheDocument();
    expect(mocks.getPresenzeAnomalyMonthSummary).toHaveBeenCalledWith("token", {
      months: 12,
      anchorMonth: currentMonth,
      collaboratorId: undefined,
    });
    await act(async () => pending.resolve({ items: [] }));
    await waitFor(() => expect(screen.queryByText("Ricerca anomalie nei mesi precedenti…")).toBeNull());
    expect(screen.queryByRole("button", { name: /Cerca anomalie negli ultimi/ })).toBeNull();
    expect(screen.getByText(/Nessuna anomalia in/)).toBeInTheDocument();
  });

  test("scan errors use the Error message or the fallback", async () => {
    mocks.listPresenzeAnomalyRecords.mockResolvedValue(listResponse([]));
    render(<PresenzeAnomaliePage />);
    const scanButton = await screen.findByRole("button", { name: "Cerca anomalie negli ultimi 12 mesi" });
    mocks.getPresenzeAnomalyMonthSummary.mockRejectedValueOnce(new Error("scan ko"));
    fireEvent.click(scanButton);
    expect(await screen.findByText("scan ko")).toBeInTheDocument();
    mocks.getPresenzeAnomalyMonthSummary.mockRejectedValueOnce(42);
    fireEvent.click(screen.getByRole("button", { name: "Cerca anomalie negli ultimi 12 mesi" }));
    expect(await screen.findByText("Errore scansione mesi con anomalie")).toBeInTheDocument();
  });

  test("scan is a no-op when the token disappears", async () => {
    mocks.listPresenzeAnomalyRecords.mockResolvedValue(listResponse([]));
    render(<PresenzeAnomaliePage />);
    const scanButton = await screen.findByRole("button", { name: "Cerca anomalie negli ultimi 12 mesi" });
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(scanButton);
    expect(mocks.getPresenzeAnomalyMonthSummary).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cerca anomalie negli ultimi 12 mesi" })).toBeInTheDocument();
  });

  test("month quick links without fallback highlight the selected month", async () => {
    const twoMonthsAgo = previousMonthValue(previousMonth);
    await renderWithRows([makeRow("r1")]);
    expect(screen.queryByText(/Nessuna anomalia in/)).toBeNull();
    expect(screen.queryByText("Collegamenti rapidi per mese")).toBeNull();
    // switching to a month without anomalies exposes the current month (1 anomaly) as a quick link
    mocks.listPresenzeAnomalyRecords.mockResolvedValue(listResponse([]));
    fireEvent.change(screen.getByLabelText("Mese operativo"), { target: { value: previousMonth } });
    await waitFor(() => expect(screen.getByText("0 righe")).toBeInTheDocument());
    const quickLinks = await screen.findByText("Collegamenti rapidi per mese");
    expect(quickLinks.parentElement).not.toHaveClass("mt-3");
    expect(screen.queryByText(/Nessuna anomalia in/)).toBeNull();
    const currentLink = screen.getByRole("button", { name: `${monthLabel(currentMonth)} (1)` });
    expect(currentLink).toHaveClass("border-amber-300");
    const scanButton = screen.getByRole("button", { name: "Cerca anomalie negli ultimi 12 mesi" });
    expect(scanButton.parentElement).toHaveClass("mt-3");

    mocks.getPresenzeAnomalyMonthSummary.mockResolvedValueOnce({
      items: [
        { month: twoMonthsAgo, count: 2 },
        { month: previousMonth, count: 3 },
      ],
    });
    fireEvent.click(scanButton);
    const previousLink = await screen.findByRole("button", { name: `${monthLabel(previousMonth)} (3)` });
    expect(previousLink).toHaveClass("bg-amber-900");
    expect(screen.queryByRole("button", { name: `${monthLabel(currentMonth)} (1)` })).toBeNull();
    expect(screen.getAllByRole("button", { name: /\(\d+\)$/ }).map((button) => button.textContent)).toEqual([
      `${monthLabel(previousMonth)} (3)`,
      `${monthLabel(twoMonthsAgo)} (2)`,
    ]);

    mocks.listPresenzeAnomalyRecords.mockResolvedValue(listResponse([makeRow("r9")]));
    fireEvent.click(screen.getByRole("button", { name: `${monthLabel(twoMonthsAgo)} (2)` }));
    await waitFor(() => expect(screen.getByText("1 righe")).toBeInTheDocument());
    expect(mocks.listPresenzeAnomalyRecords).toHaveBeenLastCalledWith(
      "token",
      expect.objectContaining({ dateFrom: `${twoMonthsAgo}-01` }),
    );
  });

  test("fallback banner places quick links below it", async () => {
    mocks.listPresenzeAnomalyRecords.mockImplementation(async (_token: string, params: { dateFrom: string }) =>
      params.dateFrom.startsWith(`${currentMonth}-`) ? listResponse([]) : listResponse([makeRow("p1")]),
    );
    render(<PresenzeAnomaliePage />);
    await screen.findByText(/Nessuna anomalia in/);
    const quickLinks = await screen.findByText("Collegamenti rapidi per mese");
    expect(quickLinks.parentElement).toHaveClass("mt-3");
    expect(screen.getByRole("button", { name: `${monthLabel(previousMonth)} (1)` })).toHaveClass("bg-amber-900");
  });

  test("opens a record, renders read values and saves rectifications", async () => {
    mocks.getPresenzeDailyRecord.mockImplementation(async (_token: string, id: string) =>
      makeDetail(id, {
        detail_error: "Errore sorgente",
        detail_requests: [{ Tipo: "Ferie", Stato: "Approvata" }],
        punches: [{ id: "p1", sequence: 1, entry_time: "07:00", exit_time: null }],
        effective_extra_minutes: 30,
        special_day: true,
      }),
    );
    await renderWithRows([makeRow("r1"), makeRow("r2", { collaborator_name: "ALTRO" })]);
    await openRow("r1");

    expect(screen.getByTestId("whatsapp-alert")).toHaveTextContent("r1");
    expect(screen.getByText("AMADU SALVATORE ·", { exact: false })).toHaveTextContent("AMADU SALVATORE · OPESAB");
    expect(screen.getByText("Giornata anomala")).toHaveAttribute("data-variant", "danger");
    expect(screen.getByText("giorno speciale")).toBeInTheDocument();
    expect(screen.getByText("extra 0.50 h")).toBeInTheDocument();
    expect(screen.getByText("Anomalie da gestire")).toBeInTheDocument();
    expect(screen.getByText("Errore sorgente")).toBeInTheDocument();
    expect(screen.getByText("Anomalia giornata:")).toBeInTheDocument();
    expect(screen.getByText("Tipo:")).toBeInTheDocument();
    expect(screen.getByText("07:00 / —")).toBeInTheDocument();
    expect(screen.getByText("Straordinario: 1.50 h")).toBeInTheDocument();
    expect(screen.getByText("Maggior presenza: —")).toBeInTheDocument();
    expect(screen.getByText("KM registrati: 12")).toBeInTheDocument();
    expect(screen.getByText("Trasferta: 1.25 h")).toBeInTheDocument();
    expect(screen.getByText(/Reperibilita:\s+Giornaliera/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri dettaglio collaboratore" })).toHaveAttribute("href", "/presenze/collaboratori/collab-1");

    expect(screen.getByPlaceholderText("Es. 24")).toHaveValue("12");
    const [trasferta, straordinario, mpe] = screen.getAllByPlaceholderText("HH:MM oppure minuti");
    expect(trasferta).toHaveValue("01:15");
    expect(straordinario).toHaveValue("01:05");
    expect(mpe).toHaveValue("");
    expect(screen.getByLabelText("Reperibilita giornaliera")).toBeChecked();
    expect(screen.getByLabelText("Comune montano")).not.toBeChecked();

    fireEvent.change(screen.getByPlaceholderText("Es. 24"), { target: { value: " 30 " } });
    fireEvent.change(trasferta, { target: { value: "45" } });
    fireEvent.click(screen.getByLabelText("Comune montano"));
    fireEvent.click(screen.getByLabelText("Reperibilita giornaliera"));
    fireEvent.change(straordinario, { target: { value: "02:30" } });
    fireEvent.change(mpe, { target: { value: "abc" } });
    fireEvent.change(screen.getByPlaceholderText(/Note per giustificazioni/), { target: { value: "  " } });

    const save = deferred<unknown>();
    mocks.updatePresenzeDailyRecord.mockReturnValueOnce(save.promise);
    fireEvent.click(screen.getByRole("button", { name: "Salva rettifiche" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    expect(mocks.updatePresenzeDailyRecord).toHaveBeenCalledWith("token", "r1", {
      km_value: 30,
      trasferta_minutes: 45,
      trasferta_montano: true,
      reperibilita_unit: "none",
      reperibilita_quantity: null,
      override_straordinario_minutes: 150,
      override_mpe_minutes: null,
      manual_note: null,
    });
    await act(async () =>
      save.resolve(
        makeDetail("r1", {
          km_value: 30,
          trasferta_minutes: 45,
          trasferta_montano: true,
          reperibilita_unit: "none",
          reperibilita_quantity: null,
          manual_note: null,
        }),
      ),
    );
    expect(await screen.findByText(`Giornata ${currentMonth}-03 aggiornata.`)).toBeInTheDocument();
    expect(screen.getByText("Trasferta: 0.75 h · comune montano")).toBeInTheDocument();
    expect(screen.getByText(/Reperibilita:\s+Nessuna/)).toBeInTheDocument();
    expect(screen.getByText("KM registrati: 30")).toBeInTheDocument();
  });

  test("saves empty fields and the opposite toggles", async () => {
    mocks.getPresenzeDailyRecord.mockImplementation(async (_token: string, id: string) =>
      makeDetail(id, {
        km_value: null,
        trasferta_minutes: null,
        trasferta_montano: true,
        reperibilita_unit: "hours",
        reperibilita_quantity: null,
        override_straordinario_minutes: null,
        manual_note: null,
        detail_anomalies: [],
        detail_status: null,
        stato: null,
        detail_programmed_schedule: null,
        schedule_code: null,
      }),
    );
    await renderWithRows([makeRow("r1")]);
    await openRow("r1");
    expect(screen.getByText("n/d")).toHaveAttribute("data-variant", "neutral");
    expect(screen.getByText("AMADU SALVATORE ·", { exact: false })).toHaveTextContent("AMADU SALVATORE · Orario non disponibile");
    expect(screen.queryByText("Anomalie da gestire")).toBeNull();
    expect(screen.queryByText(/^extra /)).toBeNull();
    expect(screen.getByText("Nessuna richiesta registrata.")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento timbrature…")).toBeNull();
    expect(screen.getByText("Trasferta: Comune montano (X)")).toBeInTheDocument();
    expect(screen.getByText(/Reperibilita:\s+— ore/)).toBeInTheDocument();
    expect(screen.getByText("KM registrati: —")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Es. 24")).toHaveValue("");
    expect(screen.getAllByPlaceholderText("HH:MM oppure minuti")[0]).toHaveValue("");
    expect(screen.getByLabelText("Reperibilita giornaliera")).not.toBeChecked();
    expect(screen.getByLabelText("Comune montano")).toBeChecked();

    fireEvent.click(screen.getByLabelText("Reperibilita giornaliera"));
    fireEvent.change(screen.getByPlaceholderText(/Note per giustificazioni/), { target: { value: " ok " } });
    mocks.updatePresenzeDailyRecord.mockResolvedValueOnce(makeDetail("r1", { work_date: "2026-01-02" }));
    fireEvent.click(screen.getByRole("button", { name: "Salva rettifiche" }));
    expect(await screen.findByText("Giornata 2026-01-02 aggiornata.")).toBeInTheDocument();
    expect(mocks.updatePresenzeDailyRecord).toHaveBeenCalledWith("token", "r1", {
      km_value: null,
      trasferta_minutes: null,
      trasferta_montano: true,
      reperibilita_unit: "days",
      reperibilita_quantity: 1,
      override_straordinario_minutes: null,
      override_mpe_minutes: null,
      manual_note: "ok",
    });
  });

  test("read-value formatting edge cases", async () => {
    mocks.getPresenzeDailyRecord
      .mockResolvedValueOnce(
        makeDetail("r1", { trasferta_minutes: 0, trasferta_montano: false, reperibilita_unit: "none", reperibilita_quantity: 2, detail_anomalies: [], special_day: true }),
      )
      .mockResolvedValueOnce(makeDetail("r2", { trasferta_minutes: 0, trasferta_montano: true, reperibilita_unit: "days", reperibilita_quantity: 0 }))
      .mockResolvedValueOnce(makeDetail("r3", { trasferta_minutes: null, reperibilita_unit: "shifts", reperibilita_quantity: 2 }))
      .mockResolvedValueOnce(
        makeDetail("r4", {
          reperibilita_unit: "days",
          reperibilita_quantity: null,
          punches: [{ id: "p9", sequence: 2, entry_time: null, exit_time: "16:00" }],
        }),
      );
    await renderWithRows([makeRow("r1"), makeRow("r2"), makeRow("r3"), makeRow("r4")]);
    await openRow("r1");
    expect(screen.getByText("Trasferta: Nessuna")).toBeInTheDocument();
    expect(screen.getByText(/Reperibilita:\s+Nessuna/)).toBeInTheDocument();
    expect(screen.getByLabelText("Reperibilita giornaliera")).not.toBeChecked();
    expect(screen.getByText("Giornata anomala")).toHaveAttribute("data-variant", "warning");

    fireEvent.click(screen.getByRole("button", { name: "apri r2" }));
    await screen.findByText("Trasferta: Comune montano (X)");
    expect(screen.getByText(/Reperibilita:\s+0 giorni/)).toBeInTheDocument();
    expect(screen.getByLabelText("Reperibilita giornaliera")).not.toBeChecked();
    expect(screen.getAllByPlaceholderText("HH:MM oppure minuti")[0]).toHaveValue("00:00");

    fireEvent.click(screen.getByRole("button", { name: "apri r3" }));
    await screen.findByText(/Reperibilita:\s+2 turni/);
    expect(screen.getByText("Trasferta: Nessuna")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "apri r4" }));
    await screen.findByText(/Reperibilita:\s+— giorni/);
    expect(screen.getByText("— / 16:00")).toBeInTheDocument();
    expect(screen.getByLabelText("Reperibilita giornaliera")).not.toBeChecked();
  });

  test("save errors use the Error message or the fallback", async () => {
    await renderWithRows([makeRow("r1")]);
    await openRow("r1");
    mocks.updatePresenzeDailyRecord.mockRejectedValueOnce(new Error("salvataggio ko"));
    fireEvent.click(screen.getByRole("button", { name: "Salva rettifiche" }));
    expect(await screen.findByText("salvataggio ko")).toBeInTheDocument();
    mocks.updatePresenzeDailyRecord.mockRejectedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Salva rettifiche" }));
    expect(await screen.findByText("Errore salvataggio giornaliera")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salva rettifiche" })).toBeEnabled();
  });

  test("save is a no-op when the token disappears", async () => {
    await renderWithRows([makeRow("r1")]);
    await openRow("r1");
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Salva rettifiche" }));
    expect(mocks.updatePresenzeDailyRecord).not.toHaveBeenCalled();
  });

  test("save button is disabled without a session user", async () => {
    mocks.getCurrentUser.mockRejectedValueOnce(new Error("no session"));
    await renderWithRows([makeRow("r1")]);
    await openRow("r1");
    expect(screen.getByRole("button", { name: "Salva rettifiche" })).toBeDisabled();
  });

  test("detail loading errors and pending punches placeholder", async () => {
    await renderWithRows([makeRow("r1"), makeRow("r2"), makeRow("r3")]);
    await openRow("r1");

    const pending = deferred<unknown>();
    mocks.getPresenzeDailyRecord.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "apri r2" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Salva rettifiche" })).toBeNull());
    expect(screen.getByText("Seleziona una giornata per aprire il pannello operativo.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "apri r1" }));
    expect(await screen.findByText("Caricamento timbrature…")).toBeInTheDocument();
    expect(mocks.getPresenzeDailyRecord).toHaveBeenCalledTimes(2);
    await act(async () => pending.reject(new Error("dettaglio ko")));
    expect(await screen.findByText("dettaglio ko")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento timbrature…")).toBeNull();

    mocks.getPresenzeDailyRecord.mockRejectedValueOnce(undefined);
    fireEvent.click(screen.getByRole("button", { name: "apri r3" }));
    expect(await screen.findByText("Errore caricamento dettaglio giornaliera")).toBeInTheDocument();
  });

  test("detail is not requested without a token", async () => {
    await renderWithRows([makeRow("r1")]);
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "apri r1" }));
    expect(mocks.getPresenzeDailyRecord).not.toHaveBeenCalled();
    expect(screen.getByText("Seleziona una giornata per aprire il pannello operativo.")).toBeInTheDocument();
  });

  test("collaborator label falls back to the directory and to the raw id", async () => {
    await renderWithRows([makeRow("r1", { collaborator_name: "Riga" })]);
    await screen.findByRole("option", { name: "AMADU SALVATORE (1854)" });
    mocks.getPresenzeDailyRecord.mockResolvedValueOnce(makeDetail("ghost", { collaborator_id: "collab-1" }));
    act(() => mocks.rowClick.current?.({ id: "ghost" }));
    expect(await screen.findByText("AMADU SALVATORE ·", { exact: false })).toHaveTextContent("AMADU SALVATORE · OPESAB");

    mocks.getPresenzeDailyRecord.mockResolvedValueOnce(makeDetail("ghost-2", { collaborator_id: "collab-x" }));
    act(() => mocks.rowClick.current?.({ id: "ghost-2" }));
    expect(await screen.findByText("collab-x ·", { exact: false })).toHaveTextContent("collab-x · OPESAB");
  });
});
