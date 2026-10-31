import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import TransazioniNonRisoltePage from "@/app/operazioni/mezzi/transazioni-non-risolte/page";
import type { PersistedUnresolvedRow, UnresolvedAnomalies } from "@/features/operazioni/api/client";

const mocks = vi.hoisted(() => ({
  getUnresolvedTransactions: vi.fn(),
  getUnresolvedAnomalies: vi.fn(),
  skipUnresolvedTransaction: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getUnresolvedTransactions: mocks.getUnresolvedTransactions,
  getUnresolvedAnomalies: mocks.getUnresolvedAnomalies,
  skipUnresolvedTransaction: mocks.skipUnresolvedTransaction,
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

const fetchMock = vi.fn();

function unresolvedRow(overrides: Partial<PersistedUnresolvedRow> & { id: string }): PersistedUnresolvedRow {
  return {
    status: "pending",
    created_at: "2026-03-04T10:00:00Z",
    targa: "AB123CD",
    fueled_at_iso: "2026-03-01T08:30:00",
    liters: 42,
    total_cost: 80.5,
    odometer_km: 12000,
    card_code: "C-1",
    station_name: "Q8 Oristano",
    notes_extra: "nota",
    reason_detail: "Targa non trovata",
    ...overrides,
  } as PersistedUnresolvedRow;
}

function page(items: PersistedUnresolvedRow[], total = items.length, total_pages = 1) {
  return { items, total, total_pages };
}

const emptyAnomalies: UnresolvedAnomalies = {
  high_volume: [],
  same_day_multiple: [],
  top_operators: [],
  no_operator_cards: [],
  thresholds: { liters_threshold: 150, same_day_min: 3 },
};

const fullAnomalies: UnresolvedAnomalies = {
  high_volume: [
    {
      id: "hv1",
      card_code: "CARD-1",
      targa: "XY999ZZ",
      operator_name: "Mario Rossi",
      fueled_at_iso: "2026-02-03T07:45:12",
      liters: 12345.56,
      total_cost: 23456.789,
      station_name: "Eni Arborea",
    },
    {
      id: "hv2",
      card_code: null,
      targa: null,
      operator_name: null,
      fueled_at_iso: null,
      liters: 200,
      total_cost: 300,
      station_name: null,
    },
  ],
  same_day_multiple: [
    { card_code: "CARD-2", day: "2026-02-04", count: 4, tot_liters: 98.25, operator_name: "Anna Bianchi" },
    { card_code: null, day: "2026-02-05", count: 3, tot_liters: 60, operator_name: null },
  ],
  top_operators: [],
  no_operator_cards: [
    { card_code: "CARD-3", count: 7, tot_liters: 321.04 },
    { card_code: null, count: 2, tot_liters: 10 },
  ],
  thresholds: { liters_threshold: 150, same_day_min: 3 },
};

function jsonResponse(body: unknown, ok = true, text = "") {
  return { ok, json: async () => body, text: async () => text } as unknown as Response;
}

beforeEach(() => {
  mocks.getUnresolvedTransactions.mockReset();
  mocks.getUnresolvedAnomalies.mockReset();
  mocks.skipUnresolvedTransaction.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  mocks.getUnresolvedAnomalies.mockResolvedValue(emptyAnomalies);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AnomaliePanel", () => {
  test("requests anomalies with fixed thresholds and renders nothing when all lists are empty", async () => {
    mocks.getUnresolvedTransactions.mockResolvedValue(page([]));
    const { container } = render(<TransazioniNonRisoltePage />);
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    await waitFor(() => expect(container.querySelector(".animate-pulse")).toBeNull());
    expect(mocks.getUnresolvedAnomalies).toHaveBeenCalledTimes(1);
    expect(mocks.getUnresolvedAnomalies).toHaveBeenCalledWith({ liters_threshold: 150, same_day_min: 3 });
    expect(screen.queryByText("Anomalie rilevate")).toBeNull();
  });

  test("renders nothing when the anomalies request fails", async () => {
    mocks.getUnresolvedAnomalies.mockRejectedValue(new Error("boom"));
    mocks.getUnresolvedTransactions.mockResolvedValue(page([]));
    const { container } = render(<TransazioniNonRisoltePage />);
    await waitFor(() => expect(container.querySelector(".animate-pulse")).toBeNull());
    expect(screen.queryByText("Anomalie rilevate")).toBeNull();
  });

  test("renders sections with counts, it-IT formats, fallbacks and toggles", async () => {
    mocks.getUnresolvedAnomalies.mockResolvedValue(fullAnomalies);
    mocks.getUnresolvedTransactions.mockResolvedValue(page([]));
    render(<TransazioniNonRisoltePage />);

    const heading = await screen.findByText("Anomalie rilevate");
    expect(heading.nextElementSibling?.textContent).toBe("6");

    const highBtn = screen.getByRole("button", { name: /Volumi anomali/ });
    const sameBtn = screen.getByRole("button", { name: /Stessa tessera, stesso giorno/ });
    const noOpBtn = screen.getByRole("button", { name: /Tessere senza operatore/ });
    expect(highBtn.textContent).toBe("Volumi anomali2");
    expect(sameBtn.textContent).toBe("Stessa tessera, stesso giorno2");
    expect(noOpBtn.textContent).toBe("Tessere senza operatore2");
    expect(highBtn.parentElement?.className).toBe("rounded-2xl border bg-rose-50 border-rose-200");
    expect(sameBtn.parentElement?.className).toBe("rounded-2xl border bg-amber-50 border-amber-200");
    expect(noOpBtn.parentElement?.className).toBe("rounded-2xl border bg-sky-50 border-sky-200");
    expect(highBtn.querySelector("svg")?.getAttribute("class")).toBe("h-4 w-4 transition-transform text-rose-700 rotate-180");
    expect(sameBtn.querySelector("svg")?.getAttribute("class")).toBe("h-4 w-4 transition-transform text-amber-700");

    // high_volume expanded by default
    let tables = screen.getAllByRole("table");
    expect(tables).toHaveLength(1);
    const hvHeaders = within(tables[0]).getAllByRole("columnheader").map((th) => th.textContent);
    expect(hvHeaders).toEqual(["Tessera", "Targa", "Operatore", "Data", "Litri", "Costo", "Stazione"]);
    const hvRows = within(tables[0]).getAllByRole("row").slice(1);
    expect(within(hvRows[0]).getAllByRole("cell").map((td) => td.textContent)).toEqual([
      "CARD-1",
      "XY999ZZ",
      "Mario Rossi",
      "2026-02-03T07:45",
      "12.345,6 L",
      "€ 23.456,79",
      "Eni Arborea",
    ]);
    expect(within(hvRows[1]).getAllByRole("cell").map((td) => td.textContent)).toEqual([
      "—",
      "—",
      "N/D",
      "—",
      "200,0 L",
      "€ 300,00",
      "—",
    ]);
    expect(within(hvRows[1]).getByText("N/D").className).toBe("italic text-gray-400");

    // toggle same_day open (closes high_volume)
    fireEvent.click(sameBtn);
    tables = screen.getAllByRole("table");
    expect(tables).toHaveLength(1);
    expect(within(tables[0]).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Tessera",
      "Operatore",
      "Giorno",
      "N rifornimenti",
      "Litri totali",
    ]);
    const sdRows = within(tables[0]).getAllByRole("row").slice(1);
    expect(within(sdRows[0]).getAllByRole("cell").map((td) => td.textContent)).toEqual([
      "CARD-2",
      "Anna Bianchi",
      "2026-02-04",
      "4",
      "98,3 L",
    ]);
    expect(within(sdRows[1]).getAllByRole("cell").map((td) => td.textContent)).toEqual([
      "—",
      "N/D",
      "2026-02-05",
      "3",
      "60,0 L",
    ]);

    fireEvent.click(noOpBtn);
    tables = screen.getAllByRole("table");
    expect(within(tables[0]).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Tessera",
      "N transazioni",
      "Litri totali",
    ]);
    const noRows = within(tables[0]).getAllByRole("row").slice(1);
    expect(within(noRows[0]).getAllByRole("cell").map((td) => td.textContent)).toEqual(["CARD-3", "7", "321,0 L"]);
    expect(within(noRows[1]).getAllByRole("cell").map((td) => td.textContent)).toEqual(["—", "2", "10,0 L"]);

    // collapse
    fireEvent.click(noOpBtn);
    expect(screen.queryAllByRole("table")).toHaveLength(0);
  });

  test("hides sections with zero rows", async () => {
    mocks.getUnresolvedAnomalies.mockResolvedValue({
      ...emptyAnomalies,
      no_operator_cards: [{ card_code: "CARD-9", count: 1, tot_liters: 5 }],
    });
    mocks.getUnresolvedTransactions.mockResolvedValue(page([]));
    render(<TransazioniNonRisoltePage />);
    const heading = await screen.findByText("Anomalie rilevate");
    expect(heading.nextElementSibling?.textContent).toBe("1");
    expect(screen.queryByRole("button", { name: /Volumi anomali/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Stessa tessera/ })).toBeNull();
    expect(screen.queryAllByRole("table")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Tessere senza operatore/ }));
    expect(screen.getAllByRole("table")).toHaveLength(1);
  });

  test("renders only the same_day section when it is the only non-empty list", async () => {
    mocks.getUnresolvedAnomalies.mockResolvedValue({
      ...emptyAnomalies,
      same_day_multiple: [{ card_code: "CARD-5", day: "2026-01-01", count: 3, tot_liters: 1 }],
    });
    mocks.getUnresolvedTransactions.mockResolvedValue(page([]));
    render(<TransazioniNonRisoltePage />);
    const heading = await screen.findByText("Anomalie rilevate");
    expect(heading.nextElementSibling?.textContent).toBe("1");
    expect(screen.getByRole("button", { name: /Stessa tessera/ })).toBeTruthy();
  });
});

describe("TransazioniNonRisolteContent", () => {
  test("loads pending rows and renders the table with statuses, dates and fallbacks", async () => {
    mocks.getUnresolvedTransactions.mockResolvedValue(
      page([
        unresolvedRow({ id: "r1" }),
        unresolvedRow({ id: "r2", status: "resolved", targa: null, liters: null, fueled_at_iso: null, created_at: null }),
        unresolvedRow({ id: "r3", status: "skipped" }),
        unresolvedRow({ id: "r4", status: "weird" }),
      ]),
    );
    render(<TransazioniNonRisoltePage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Transazioni non risolte");
    expect(screen.getByText("Caricamento...")).toBeTruthy();
    const table = await screen.findByRole("table");
    expect(mocks.getUnresolvedTransactions).toHaveBeenCalledWith({ status_filter: "pending", page: 1, page_size: 50 });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(within(rows[0]).getAllByRole("cell").map((td) => td.textContent)).toEqual([
      "In attesa",
      "04/03/2026",
      "AB123CD",
      "01/03/2026",
      "42 L",
      "Targa non trovata",
      "RisolviIgnora",
    ]);
    expect(within(rows[1]).getAllByRole("cell").map((td) => td.textContent)).toEqual([
      "Risolto",
      "—",
      "—",
      "—",
      "—",
      "Targa non trovata",
      "",
    ]);
    expect(within(rows[2]).getByText("Ignorato").className).toContain("bg-gray-100 text-gray-500");
    const weird = within(rows[3]).getByText("weird");
    expect(weird.className).toContain("bg-gray-100 text-gray-600");
    expect(screen.queryByText(/Pagina/)).toBeNull();
  });

  test("shows empty states for pending and all filters and switches filter", async () => {
    mocks.getUnresolvedTransactions.mockResolvedValue(page([]));
    render(<TransazioniNonRisoltePage />);
    expect(await screen.findByText("Nessuna transazione in attesa.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tutti" }));
    expect(await screen.findByText("Nessuna transazione trovata.")).toBeTruthy();
    expect(mocks.getUnresolvedTransactions).toHaveBeenLastCalledWith({ status_filter: "all", page: 1, page_size: 50 });
    expect(screen.getByRole("button", { name: "Tutti" }).className).toContain("bg-[#4a7c59] text-white");
    expect(screen.getByRole("button", { name: "In attesa" }).className).toContain("border border-[#d8dfd8]");
  });

  test("ignores load failures", async () => {
    mocks.getUnresolvedTransactions.mockRejectedValue(new Error("down"));
    render(<TransazioniNonRisoltePage />);
    expect(await screen.findByText("Nessuna transazione in attesa.")).toBeTruthy();
  });

  test("paginates forward and back", async () => {
    mocks.getUnresolvedTransactions.mockResolvedValue(page([unresolvedRow({ id: "r1" })], 120, 3));
    render(<TransazioniNonRisoltePage />);
    expect(await screen.findByText("Pagina 1 di 3 · 120 righe totali")).toBeTruthy();
    const prev = screen.getByRole("button", { name: "← Prec" }) as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Succ →" }));
    expect(await screen.findByText("Pagina 2 di 3 · 120 righe totali")).toBeTruthy();
    expect(mocks.getUnresolvedTransactions).toHaveBeenLastCalledWith({ status_filter: "pending", page: 2, page_size: 50 });
    fireEvent.click(screen.getByRole("button", { name: "Succ →" }));
    expect(await screen.findByText("Pagina 3 di 3 · 120 righe totali")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Succ →" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "← Prec" }));
    expect(await screen.findByText("Pagina 2 di 3 · 120 righe totali")).toBeTruthy();
  });

  test("switching filter after paging resets to the first page", async () => {
    mocks.getUnresolvedTransactions.mockResolvedValue(page([unresolvedRow({ id: "r1" })], 120, 3));
    render(<TransazioniNonRisoltePage />);
    expect(await screen.findByText("Pagina 1 di 3 · 120 righe totali")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Succ →" }));
    expect(await screen.findByText("Pagina 2 di 3 · 120 righe totali")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tutti" }));
    expect(await screen.findByText("Pagina 1 di 3 · 120 righe totali")).toBeTruthy();
    expect(mocks.getUnresolvedTransactions).toHaveBeenLastCalledWith({ status_filter: "all", page: 1, page_size: 50 });
    expect(mocks.getUnresolvedTransactions.mock.calls.map(([args]) => args)).not.toContainEqual({
      status_filter: "all",
      page: 2,
      page_size: 50,
    });
  });

  test("skips a row and reloads, and swallows skip failures", async () => {
    mocks.getUnresolvedTransactions.mockResolvedValue(page([unresolvedRow({ id: "r1" })]));
    let release: () => void = () => {};
    mocks.skipUnresolvedTransaction.mockImplementationOnce(
      () => new Promise<void>((resolve) => { release = resolve; }),
    );
    render(<TransazioniNonRisoltePage />);
    const ignore = (await screen.findByRole("button", { name: "Ignora" })) as HTMLButtonElement;
    fireEvent.click(ignore);
    expect(mocks.skipUnresolvedTransaction).toHaveBeenCalledWith("r1");
    await waitFor(() => expect((screen.getByRole("button", { name: "Ignora" }) as HTMLButtonElement).disabled).toBe(true));
    release();
    await waitFor(() => expect(mocks.getUnresolvedTransactions).toHaveBeenCalledTimes(2));
    await waitFor(() => expect((screen.getByRole("button", { name: "Ignora" }) as HTMLButtonElement).disabled).toBe(false));

    mocks.skipUnresolvedTransaction.mockRejectedValueOnce(new Error("no"));
    fireEvent.click(screen.getByRole("button", { name: "Ignora" }));
    await waitFor(() => expect(mocks.skipUnresolvedTransaction).toHaveBeenCalledTimes(2));
    await waitFor(() => expect((screen.getByRole("button", { name: "Ignora" }) as HTMLButtonElement).disabled).toBe(false));
    expect(mocks.getUnresolvedTransactions).toHaveBeenCalledTimes(2);
  });
});

describe("ResolveModal", () => {
  async function openModal(row: PersistedUnresolvedRow) {
    mocks.getUnresolvedTransactions.mockResolvedValue(page([row]));
    render(<TransazioniNonRisoltePage />);
    fireEvent.click(await screen.findByRole("button", { name: "Risolvi" }));
    return screen.getByText("Risolvi transazione").closest("div.w-full") as HTMLElement;
  }

  test("searches vehicles, selects one, resolves and reloads", async () => {
    const modal = await openModal(unresolvedRow({ id: "r1" }));
    expect(within(modal).getByText("Risolvi transazione").nextElementSibling?.textContent).toBe("AB123CD · 2026-03-01 · 42 L");
    expect(within(modal).getByText("Targa non trovata")).toBeTruthy();
    const register = within(modal).getByRole("button", { name: "Registra" }) as HTMLButtonElement;
    expect(register.disabled).toBe(true);

    const input = within(modal).getByPlaceholderText("Targa, codice o nome...");
    fireEvent.change(input, { target: { value: "F" } });
    await new Promise((r) => setTimeout(r, 350));
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        items: [
          { id: "v1", name: "Fiat Panda", code: "MZ-01", plate_number: "AB123CD" },
          { id: "v2", name: "Iveco", code: "MZ-02", plate_number: null },
        ],
      }),
    );
    fireEvent.change(input, { target: { value: "Fi at" } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/operazioni/vehicles?search=Fi%20at&page_size=10"),
    );
    const option = await within(modal).findByRole("button", { name: "Fiat PandaAB123CD" });
    expect(within(modal).getByRole("button", { name: "IvecoMZ-02" })).toBeTruthy();

    fetchMock.mockResolvedValueOnce(jsonResponse({}));
    fireEvent.click(option);
    expect(within(modal).getByText("Fiat Panda", { selector: "strong" })).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe("Fiat Panda");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(within(modal).queryByRole("list")).toBeNull();

    let finish: (r: Response) => void = () => {};
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    fireEvent.click(within(modal).getByRole("button", { name: "Registra" }));
    expect(await within(modal).findByRole("button", { name: "Salvataggio..." })).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[2];
    expect(url).toBe("/api/operazioni/vehicles/fuel-logs/resolve-fleet-transactions");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual([
      {
        vehicle_id: "v1",
        fueled_at_iso: "2026-03-01T08:30:00",
        liters: 42,
        total_cost: 80.5,
        odometer_km: 12000,
        card_code: "C-1",
        station_name: "Q8 Oristano",
        notes_extra: "nota",
        unresolved_id: "r1",
      },
    ]);
    finish(jsonResponse({}));
    await waitFor(() => expect(screen.queryByText("Risolvi transazione")).toBeNull());
    expect(mocks.getUnresolvedTransactions).toHaveBeenCalledTimes(2);
  });

  test("shows server errors, generic errors, ignores search failures and closes", async () => {
    const modal = await openModal(unresolvedRow({ id: "r1" }));
    const input = within(modal).getByPlaceholderText("Targa, codice o nome...");

    fetchMock.mockRejectedValueOnce(new Error("offline"));
    fireEvent.change(input, { target: { value: "zz" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    fetchMock.mockResolvedValueOnce(jsonResponse({ items: [{ id: "v1", name: "Fiat", code: "MZ", plate_number: null }] }));
    fireEvent.change(input, { target: { value: "fia" } });
    fireEvent.click(await within(modal).findByRole("button", { name: "FiatMZ" }));
    fetchMock.mockResolvedValueOnce(jsonResponse({}));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));

    fetchMock.mockResolvedValueOnce(jsonResponse({}, false, "Mezzo non valido"));
    fireEvent.click(within(modal).getByRole("button", { name: "Registra" }));
    expect(await within(modal).findByText("Mezzo non valido")).toBeTruthy();

    fetchMock.mockRejectedValueOnce("string failure");
    fireEvent.click(within(modal).getByRole("button", { name: "Registra" }));
    expect(await within(modal).findByText("Errore")).toBeTruthy();
    expect(within(modal).getByText("Errore").className).toBe("text-xs text-red-600");

    fireEvent.click(within(modal).getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Risolvi transazione")).toBeNull();
    expect(mocks.getUnresolvedTransactions).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["missing date", { fueled_at_iso: null }, "AB123CD ·  · 42 L"],
    ["missing liters", { liters: null }, "AB123CD · 2026-03-01 ·  L"],
  ])("does not post when the row has %s", async (_label, overrides, header) => {
    const modal = await openModal(unresolvedRow({ id: "r1", ...overrides }));
    expect(within(modal).getByText("Risolvi transazione").nextElementSibling?.textContent).toBe(header);
    const input = within(modal).getByPlaceholderText("Targa, codice o nome...");
    fetchMock.mockResolvedValueOnce(jsonResponse({ items: [{ id: "v1", name: "Fiat", code: "MZ", plate_number: null }] }));
    fireEvent.change(input, { target: { value: "fia" } });
    fireEvent.click(await within(modal).findByRole("button", { name: "FiatMZ" }));
    fetchMock.mockResolvedValueOnce(jsonResponse({}));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    fireEvent.click(within(modal).getByRole("button", { name: "Registra" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(within(modal).getByRole("button", { name: "Registra" })).toBeTruthy();
  });
});
