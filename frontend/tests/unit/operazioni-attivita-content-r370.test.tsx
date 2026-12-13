import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { AttivitaContent } from "@/app/operazioni/attivita/attivita-content";

const mocks = vi.hoisted(() => ({
  getActivities: vi.fn(),
  getOperators: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getActivities: mocks.getActivities,
  getOperators: mocks.getOperators,
}));

const LOADING_TEXT = "Caricamento attività in corso.";

const operators = [
  { id: "op-full-0001", gaia_user_id: 7, username: "mrossi", first_name: "Mario", last_name: "Rossi", email: null },
  { id: "op-user-0002", gaia_user_id: 8, username: "lbianchi", first_name: null, last_name: null, email: null },
  { id: "op-mail-0003", gaia_user_id: 9, username: null, first_name: null, last_name: null, email: "anna@example.test" },
  { id: "op-anon-0004", gaia_user_id: 10, username: null, first_name: "", last_name: null, email: null },
  { id: "op-none-0005", gaia_user_id: null, username: "nouser", first_name: "No", last_name: "User", email: null },
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function waitForLoads(activityCalls: number) {
  await waitFor(() => {
    expect(mocks.getActivities).toHaveBeenCalledTimes(activityCalls);
    expect(screen.queryByText(LOADING_TEXT)).not.toBeInTheDocument();
  });
}

function lastParams(): Record<string, string> {
  return mocks.getActivities.mock.calls.at(-1)?.[0] as Record<string, string>;
}

describe("AttivitaContent characterization (R370)", () => {
  beforeEach(() => {
    mocks.getActivities.mockReset();
    mocks.getOperators.mockReset();
    mocks.getOperators.mockResolvedValue({ items: operators });
  });

  test("renders list rows, operator labels, meter context and status fallbacks", async () => {
    mocks.getActivities.mockResolvedValue({
      items: [
        {
          id: "activity-1",
          status: "in_progress",
          started_at: "2026-06-29T08:00:00Z",
          ended_at: "2026-06-30T08:00:00Z",
          operator_user_id: 7,
          catalog_name: "Lettura contatori",
          linked_meter_reading: {
            id: "reading-1",
            punto_consegna: "CNT-001",
            matricola: null,
            lettura_finale: "258.000",
            data_lettura: null,
            photo_url: null,
            source: "mobile",
            record_kind: null,
          },
        },
        {
          id: "abcdef123456",
          status: "archived",
          operator_user_id: 99,
          catalog_name: "",
          linked_meter_reading: { id: "reading-2", punto_consegna: "CNT-002", lettura_finale: null },
        },
        { id: "activity-3", status: "submitted", operator_user_id: 8, catalog_name: 12, linked_meter_reading: "x" },
        { id: "activity-4", status: "approved", operator_user_id: 9, linked_meter_reading: { id: 1, punto_consegna: "P" } },
        { id: "activity-5", status: "approved", operator_user_id: 10, linked_meter_reading: { id: "r", punto_consegna: 2 } },
        { id: "activity-6", status: "rejected", operator_user_id: "7" },
      ],
      total: 42,
    });

    render(<AttivitaContent />);
    await waitForLoads(1);
    await screen.findByRole("option", { name: "Mario Rossi" });

    expect(screen.getByText("Lettura contatori")).toBeInTheDocument();
    expect(
      screen.getByText("Mario Rossi · 29/06/2026 · Chiusa 30/06/2026 · Contatore CNT-001 · Lettura 258.000"),
    ).toBeInTheDocument();
    expect(screen.getByText("Attività abcdef12…")).toBeInTheDocument();
    expect(screen.getByText("Operatore ID 99 · Contatore CNT-002")).toBeInTheDocument();
    expect(screen.getAllByText("Attività activity…")).toHaveLength(4);
    expect(screen.getByText("lbianchi", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("anna@example.test", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Operatore op-anon-", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Operatore non associato")).toBeInTheDocument();
    expect(screen.getAllByText("Contatore mobile")).toHaveLength(2);
    expect(screen.getByText("archived")).toHaveClass("bg-gray-100");

    const links = screen.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/operazioni/attivita/"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/operazioni/attivita/activity-1",
      "/operazioni/attivita/abcdef123456",
      "/operazioni/attivita/activity-3",
      "/operazioni/attivita/activity-4",
      "/operazioni/attivita/activity-5",
      "/operazioni/attivita/activity-6",
    ]);
    expect(screen.getByRole("link", { name: "Apri cruscotto operatori" })).toHaveAttribute("href", "/operazioni/operatori");

    expect(screen.getByText("Attività totali").nextSibling).toHaveTextContent("42");
    expect(screen.getByText("Operatori visibili").nextSibling).toHaveTextContent("5");
    expect(screen.getByText("Operatori distinti nel risultato")).toBeInTheDocument();
    expect(screen.getByText("1 attività in corso, 1 in attesa revisione, 2 approvate.")).toBeInTheDocument();
    expect(screen.getByText("Usa i filtri per isolare operatore, stato, data o testo libero.")).toBeInTheDocument();
    expect(screen.getAllByText("Tutti gli stati").length).toBeGreaterThan(0);

    const operatorSelect = screen.getByRole("combobox", { name: "Operatore" });
    expect(Array.from((operatorSelect as HTMLSelectElement).options).map((option) => [option.value, option.text])).toEqual([
      ["", "Tutti gli operatori"],
      ["7", "Mario Rossi"],
      ["8", "lbianchi"],
      ["9", "anna@example.test"],
      ["10", "Operatore op-anon-"],
    ]);
    expect(lastParams()).toEqual({ page_size: "50" });
  });

  test("builds query params in order from every filter and updates hero texts", async () => {
    mocks.getActivities.mockResolvedValue({ items: [], total: 0 });

    render(<AttivitaContent />);
    await waitForLoads(1);
    await screen.findByRole("option", { name: "Mario Rossi" });

    fireEvent.change(screen.getByPlaceholderText("Cerca per catalogo, note, stato o ID"), { target: { value: "  pompa  " } });
    await waitForLoads(2);
    fireEvent.change(screen.getByRole("combobox", { name: "Filtro stato" }), { target: { value: "approved" } });
    await waitForLoads(3);
    fireEvent.change(screen.getByRole("combobox", { name: "Operatore" }), { target: { value: "7" } });
    await waitForLoads(4);
    expect(screen.getByText("Filtro operatore attivo su Mario Rossi.")).toBeInTheDocument();
    expect(screen.getByText("Mario Rossi: 0 attività in corso, 0 in attesa revisione, 0 approvate.")).toBeInTheDocument();
    expect(screen.getByText("Filtro operatore attivo")).toBeInTheDocument();
    expect(screen.getByText("Approvata", { selector: "p" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Da data"), { target: { value: "2026-06-01" } });
    await waitForLoads(5);
    fireEvent.change(screen.getByLabelText("A data"), { target: { value: "2026-06-30" } });
    await waitForLoads(6);
    fireEvent.click(screen.getByRole("button", { name: "Solo contatori mobile" }));
    await waitForLoads(7);

    const params = lastParams();
    expect(Object.entries(params)).toEqual([
      ["page_size", "50"],
      ["search", "pompa"],
      ["status", "approved"],
      ["operator_user_id", "7"],
      ["date_from", "2026-06-01T00:00:00"],
      ["date_to", "2026-06-30T23:59:59"],
      ["mobile_meter_only", "true"],
    ]);
    expect(
      screen.getByText("Vista focalizzata sulle attività mobile che hanno generato una lettura contatore in Catasto."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Solo contatori mobile" })).toHaveClass("bg-[#1D4E35]");
    expect(screen.getByRole("button", { name: "Tutte le attività" })).toHaveClass("bg-white");
    expect(screen.getByText("Nessuna attività trovata")).toBeInTheDocument();
    expect(screen.getByText("Non risultano attività con i filtri correnti.")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Cerca per catalogo, note, stato o ID"), { target: { value: "   " } });
    await waitForLoads(8);
    expect(lastParams()).not.toHaveProperty("search");
  });

  test("shows the loading text, then the empty state when the payload has no items", async () => {
    const pending = deferred<Record<string, unknown>>();
    mocks.getActivities.mockReturnValue(pending.promise);

    render(<AttivitaContent />);
    expect(screen.getByText(LOADING_TEXT)).toBeInTheDocument();
    pending.resolve({});
    await waitForLoads(1);

    expect(screen.getByText("Nessuna attività trovata")).toBeInTheDocument();
    expect(screen.getByText("Attività totali").nextSibling).toHaveTextContent("0");
  });

  test("reports Error messages and the generic fallback for load failures", async () => {
    mocks.getActivities.mockRejectedValueOnce(new Error("boom")).mockRejectedValueOnce("nope");

    render(<AttivitaContent />);
    await waitForLoads(1);
    expect(screen.getByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("boom")).toBeInTheDocument();
    expect(screen.queryByText("Lettura rapida del flusso")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Filtro stato" }), { target: { value: "rejected" } });
    await waitForLoads(2);
    expect(screen.getByText("Errore nel caricamento attività")).toBeInTheDocument();
  });

  test("clears the error after a successful reload", async () => {
    mocks.getActivities.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce({ items: [], total: 0 });

    render(<AttivitaContent />);
    await waitForLoads(1);
    expect(screen.getByText("boom")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Filtro stato" }), { target: { value: "in_progress" } });
    await waitForLoads(2);
    expect(screen.queryByText("boom")).not.toBeInTheDocument();
    expect(screen.getByText("Lettura rapida del flusso")).toBeInTheDocument();
  });

  test("handles non-array and rejected operator payloads", async () => {
    mocks.getActivities.mockResolvedValue({ items: [], total: 0 });
    mocks.getOperators.mockResolvedValueOnce({ items: null });

    const first = render(<AttivitaContent />);
    await waitForLoads(1);
    await waitFor(() => expect(mocks.getOperators).toHaveBeenCalledTimes(1));
    expect((screen.getByRole("combobox", { name: "Operatore" }) as HTMLSelectElement).options).toHaveLength(1);
    first.unmount();

    const failing = deferred<unknown>();
    mocks.getOperators.mockReturnValueOnce(failing.promise);
    render(<AttivitaContent />);
    await waitForLoads(2);
    failing.reject(new Error("operators down"));
    await failing.promise.catch(() => undefined);
    await waitFor(() => {
      expect((screen.getByRole("combobox", { name: "Operatore" }) as HTMLSelectElement).options).toHaveLength(1);
    });
    expect(mocks.getOperators).toHaveBeenCalledWith({ page_size: "100" });
  });

  test("ignores operator responses that settle after unmount", async () => {
    mocks.getActivities.mockResolvedValue({ items: [], total: 0 });
    const resolved = deferred<unknown>();
    const rejected = deferred<unknown>();
    mocks.getOperators.mockReturnValueOnce(resolved.promise).mockReturnValueOnce(rejected.promise);

    const first = render(<AttivitaContent />);
    await waitForLoads(1);
    first.unmount();
    resolved.resolve({ items: operators });
    await resolved.promise;

    const second = render(<AttivitaContent />);
    await waitForLoads(2);
    second.unmount();
    rejected.reject(new Error("late"));
    await rejected.promise.catch(() => undefined);

    expect(mocks.getOperators).toHaveBeenCalledTimes(2);
  });

  test("follows initial props, custom texts and unmatched operator filters", async () => {
    mocks.getActivities.mockResolvedValue({ items: [], total: 0 });

    const view = render(
      <AttivitaContent
        initialScopeFilter="mobile_meter"
        initialOperatorUserId="99"
        title="Titolo dedicato"
        description="Descrizione dedicata"
      />,
    );
    await waitForLoads(1);
    await screen.findByRole("option", { name: "Mario Rossi" });
    expect(screen.getByText("Titolo dedicato")).toBeInTheDocument();
    expect(screen.getByText("Descrizione dedicata")).toBeInTheDocument();
    expect(lastParams()).toEqual({ page_size: "50", operator_user_id: "99", mobile_meter_only: "true" });

    view.rerender(<AttivitaContent initialScopeFilter="all" initialOperatorUserId="99" />);
    await waitForLoads(2);
    expect(lastParams()).toEqual({ page_size: "50", operator_user_id: "99" });
    expect(screen.getByText("Usa i filtri per isolare operatore, stato, data o testo libero.")).toBeInTheDocument();
    expect(screen.getByText("Filtro operatore attivo")).toBeInTheDocument();
    expect(screen.getByText("0 attività in corso, 0 in attesa revisione, 0 approvate.")).toBeInTheDocument();

    view.rerender(<AttivitaContent initialScopeFilter="all" initialOperatorUserId="8" />);
    await waitForLoads(3);
    expect(screen.getByText("Filtro operatore attivo su lbianchi.")).toBeInTheDocument();

    view.rerender(<AttivitaContent initialScopeFilter="all" initialOperatorUserId={null} />);
    await waitForLoads(4);
    expect(lastParams()).toEqual({ page_size: "50" });
    expect(screen.getByText("Operatori distinti nel risultato")).toBeInTheDocument();
  });
});
