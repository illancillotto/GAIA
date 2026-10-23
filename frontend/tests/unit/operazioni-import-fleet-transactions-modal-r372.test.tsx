import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ImportFleetTransactionsModal } from "@/components/operazioni/import-fleet-transactions-modal";
import type { UnresolvedRow } from "@/features/operazioni/api/client";

const mocks = vi.hoisted(() => ({
  getVehicles: vi.fn(),
  importFleetTransactions: vi.fn(),
  resolveFleetTransactions: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getVehicles: mocks.getVehicles,
  importFleetTransactions: mocks.importFleetTransactions,
  resolveFleetTransactions: mocks.resolveFleetTransactions,
}));

function row(overrides: Partial<UnresolvedRow>): UnresolvedRow {
  return {
    db_id: null,
    row_index: 1,
    reason_type: "no_vehicle",
    reason_detail: "",
    targa: null,
    identificativo: null,
    fueled_at_iso: null,
    liters: null,
    total_cost: null,
    odometer_km: null,
    operator_name: null,
    wc_operator_id: null,
    card_code: null,
    station_name: null,
    notes_extra: null,
    ...overrides,
  };
}

const ROWS: UnresolvedRow[] = [
  row({
    db_id: "u-2",
    row_index: 2,
    operator_name: "Mario Rossi",
    fueled_at_iso: "2026-03-01T08:30:00",
    liters: "40",
    total_cost: "70",
    odometer_km: "1200",
    card_code: "C1",
    station_name: "Q8",
    notes_extra: "n2",
    targa: "AB123CD",
  }),
  row({ row_index: 3, operator_name: "Mario Rossi" }),
  row({ row_index: 4, reason_type: "no_card_operator", card_code: "C9", liters: "10" }),
  row({ row_index: 5, targa: "ZZ999ZZ" }),
  row({ row_index: 6 }),
];

const VEHICLES = [
  { id: "v-1", plate_number: "AA111AA", code: "M1", description: "Panda" },
  { id: "v-2", plate_number: null, code: null, description: null },
  { id: "v-3", plate_number: "BB222BB", code: null, description: "Ducato" },
];

function importResult(overrides: Record<string, unknown> = {}) {
  return { imported: 3, skipped: 1, errors: [], rows_read: 9, matched_white_refuels: 2, unresolved: ROWS, ...overrides };
}

async function upload(result: Record<string, unknown>) {
  mocks.importFleetTransactions.mockResolvedValueOnce(result);
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["x"], "flotte.xlsx")] } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));
  });
}

async function openWizard(onClose = vi.fn()) {
  render(<ImportFleetTransactionsModal open onClose={onClose} />);
  await upload(importResult());
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Risolvi 5 casi →" }));
  });
  await act(async () => {
    await mocks.getVehicles.mock.results.at(-1)?.value.catch(() => undefined);
  });
  return onClose;
}

function groupCard(label: string): HTMLElement {
  return screen.getByText(label, { selector: "p.text-sm" }).closest("div.rounded-\\[20px\\]") as HTMLElement;
}

function rowCard(index: number): HTMLElement {
  return screen.getByText(new RegExp(`^Riga ${index} — `)).closest("div.rounded-\\[14px\\]") as HTMLElement;
}

function pick(label: string, search: string, option: string) {
  const card = groupCard(label);
  fireEvent.change(within(card).getByPlaceholderText("Cerca veicolo..."), { target: { value: search } });
  fireEvent.click(within(card).getByRole("button", { name: option }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getVehicles.mockResolvedValue({ items: VEHICLES });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ImportFleetTransactionsModal upload and result steps", () => {
  test("renders nothing when closed and requires a file before importing", async () => {
    const { container, rerender } = render(<ImportFleetTransactionsModal open={false} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<ImportFleetTransactionsModal open onClose={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Carica file Excel rifornimenti" })).toBeInTheDocument();
    expect(screen.getByText(/L'import completa i fuel log/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    expect(screen.getByText("Seleziona un file .xlsx da importare.")).toBeInTheDocument();
    expect(mocks.importFleetTransactions).not.toHaveBeenCalled();
  });

  test("handles drag and drop and import errors", async () => {
    render(<ImportFleetTransactionsModal open onClose={vi.fn()} />);
    const label = screen.getByText("Scegli file").closest("label") as HTMLElement;
    fireEvent.dragOver(label);
    expect(label.className).toContain("border-[#1D4E35]");
    fireEvent.dragLeave(label);
    expect(label.className).toContain("border-[#d9dfd6]");
    fireEvent.drop(label, { dataTransfer: {} });
    expect(screen.getByText(/Trascina qui il file/)).toBeInTheDocument();
    const file = new File(["x"], "drop.xlsx");
    fireEvent.drop(label, { dataTransfer: { files: [file] } });
    expect(screen.getByText("drop.xlsx")).toBeInTheDocument();
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [] } });
    expect(screen.getByText(/Trascina qui il file/)).toBeInTheDocument();
    fireEvent.drop(label, { dataTransfer: { files: [file] } });

    let reject!: (reason: unknown) => void;
    mocks.importFleetTransactions.mockReturnValueOnce(new Promise((_resolve, rej) => { reject = rej; }));
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    expect(screen.getByRole("button", { name: "Import in corso..." })).toBeDisabled();
    await act(async () => { reject(new Error("File non valido")); });
    expect(screen.getByText("File non valido")).toBeInTheDocument();
    expect(mocks.importFleetTransactions).toHaveBeenCalledWith(file);

    mocks.importFleetTransactions.mockRejectedValueOnce("boom");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Importa" })); });
    expect(screen.getByText("Import non riuscito")).toBeInTheDocument();
  });

  test("shows the result summary without unresolved rows and closes", async () => {
    const onClose = vi.fn();
    render(<ImportFleetTransactionsModal open onClose={onClose} />);
    await upload(importResult({ matched_white_refuels: undefined, unresolved: [], errors: ["riga 4", "riga 8"] }));
    expect(screen.getByText("Esito import")).toBeInTheDocument();
    expect(screen.getByText("Importate").nextSibling).toHaveTextContent("3");
    expect(screen.getByText("Saltate / dup.").nextSibling).toHaveTextContent("1");
    expect(screen.getByText("Righe lette").nextSibling).toHaveTextContent("9");
    expect(screen.getByText(/Match con eventi WhiteCompany/)).toHaveTextContent("Match con eventi WhiteCompany: 0");
    expect(screen.getByText("riga 4 · riga 8")).toBeInTheDocument();
    expect(screen.queryByText(/transazioni non risolte/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(true);
  });
});

describe("ImportFleetTransactionsModal wizard step", () => {
  test("groups unresolved rows and renders their details", async () => {
    await openWizard();
    expect(mocks.getVehicles).toHaveBeenCalledWith({ page_size: "500" });
    expect(screen.getByRole("heading", { name: "Risolvi transazioni in sospeso" })).toBeInTheDocument();
    expect(screen.queryByText(/L'import completa i fuel log/)).not.toBeInTheDocument();
    expect(screen.getByText("Wizard — Transazioni non risolte")).toBeInTheDocument();

    const labels = Array.from(document.querySelectorAll("div.rounded-\\[20px\\] p.text-sm.font-semibold")).map((p) => p.textContent);
    expect(labels).toEqual(["Mario Rossi", "Tessera C9", "ZZ999ZZ", "?"]);
    expect(within(groupCard("Mario Rossi")).getByText(/Operatore senza mezzo assegnato/)).toHaveTextContent(
      "Operatore senza mezzo assegnato · 2 transazionei",
    );
    expect(within(groupCard("Tessera C9")).getByText(/Tessera senza operatore/)).toHaveTextContent(
      "Tessera senza operatore · 1 transazione",
    );
    expect(rowCard(2)).toHaveTextContent(`Riga 2 — ${new Date("2026-03-01T08:30:00").toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`);
    expect(rowCard(2)).toHaveTextContent("40 L · €70 · Targa: AB123CD");
    expect(rowCard(3)).toHaveTextContent("Riga 3 — —");
    expect(rowCard(4)).toHaveTextContent("10 L");
    expect(screen.getByText(/assegnate$/)).toHaveTextContent("0 assegnate");
    expect(screen.getByText(/da gestire$/)).toHaveTextContent("5 da gestire");
    expect(screen.getByRole("button", { name: "Importa 0 transazioni" })).toBeDisabled();
  });

  test("falls back to the raw date when formatting throws", async () => {
    vi.spyOn(Date.prototype, "toLocaleDateString").mockImplementation(() => {
      throw new RangeError("bad");
    });
    await openWizard();
    expect(rowCard(2)).toHaveTextContent("Riga 2 — 2026-03-01T08:30:00");
  });

  test("searches vehicles, assigns groups, skips and restores rows", async () => {
    await openWizard();
    const mario = groupCard("Mario Rossi");
    const search = within(mario).getByPlaceholderText("Cerca veicolo...");
    expect(within(mario).queryByRole("button", { name: /AA111AA/ })).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "nessuno" } });
    expect(within(mario).getByText("Nessun veicolo trovato")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "  " } });
    expect(within(mario).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "AA111AA · M1 · Panda",
      "v-2",
      "BB222BB · Ducato",
      "Salta",
      "Salta",
    ]);

    pick("Mario Rossi", "panda", "AA111AA · M1 · Panda");
    expect(search).toHaveValue("AA111AA · M1 · Panda");
    expect(within(mario).getByText("✓ AA111AA · M1 · Panda")).toBeInTheDocument();
    expect(rowCard(2).className).toContain("border-emerald-200");
    expect(within(rowCard(3)).getByText("AA111AA · M1 · Panda", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText(/assegnate$/)).toHaveTextContent("2 assegnate");
    expect(screen.getByText(/da gestire$/)).toHaveTextContent("3 da gestire");

    fireEvent.click(within(rowCard(3)).getByRole("button", { name: "Salta" }));
    expect(rowCard(3).className).toContain("opacity-50");
    expect(within(mario).queryByText(/^✓ /)).not.toBeInTheDocument();
    expect(screen.getByText(/saltate$/)).toHaveTextContent("1 saltate");

    fireEvent.click(within(rowCard(2)).getByRole("button", { name: "Salta" }));
    expect(within(mario).queryByText(/^✓ /)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importa 0 transazioni" })).toBeDisabled();

    fireEvent.click(within(rowCard(3)).getByRole("button", { name: "Ripristina" }));
    expect(rowCard(3).className).toContain("border-[#e6ebe5] bg-white");
    expect(screen.getByText(/saltate$/)).toHaveTextContent("1 saltate");

    pick("Tessera C9", "v-2", "v-2");
    expect(within(groupCard("Tessera C9")).getByText("✓ v-2")).toBeInTheDocument();
  });

  test("submits only assigned rows with the import payload", async () => {
    await openWizard();
    pick("Mario Rossi", "ducato", "BB222BB · Ducato");
    pick("?", "panda", "AA111AA · M1 · Panda");
    fireEvent.click(within(rowCard(3)).getByRole("button", { name: "Salta" }));

    let resolve!: (value: unknown) => void;
    mocks.resolveFleetTransactions.mockReturnValueOnce(new Promise((res) => { resolve = res; }));
    fireEvent.click(screen.getByRole("button", { name: "Importa 2 transazioni" }));
    expect(screen.getByRole("button", { name: "Importazione..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "← Indietro" })).toBeDisabled();
    expect(mocks.resolveFleetTransactions).toHaveBeenCalledWith([
      {
        vehicle_id: "v-3",
        fueled_at_iso: "2026-03-01T08:30:00",
        liters: "40",
        total_cost: "70",
        odometer_km: "1200",
        card_code: "C1",
        station_name: "Q8",
        notes_extra: "n2",
        unresolved_id: "u-2",
      },
      {
        vehicle_id: "v-1",
        fueled_at_iso: "",
        liters: "0",
        total_cost: null,
        odometer_km: null,
        card_code: null,
        station_name: null,
        notes_extra: null,
        unresolved_id: null,
      },
    ]);
    await act(async () => { resolve({ imported: 2, skipped: 0, errors: [] }); });
    expect(screen.getByText("2 transazioni importate")).toBeInTheDocument();
    expect(screen.getByText(/Le transazioni risolte manualmente/)).toBeInTheDocument();
  });

  test("shows resolution errors and keeps the wizard open", async () => {
    await openWizard();
    pick("ZZ999ZZ", "bb", "BB222BB · Ducato");
    mocks.resolveFleetTransactions.mockRejectedValueOnce(new Error("Veicolo non valido"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Importa 1 transazioni" })); });
    expect(screen.getByText("Veicolo non valido")).toBeInTheDocument();
    mocks.resolveFleetTransactions.mockRejectedValueOnce("boom");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Importa 1 transazioni" })); });
    expect(screen.getByText("Errore durante la risoluzione")).toBeInTheDocument();
  });

  test("goes back, resolves later and closes from the done step", async () => {
    const onClose = await openWizard();
    fireEvent.click(screen.getByRole("button", { name: "← Indietro" }));
    expect(screen.getByText("Esito import")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Risolvi 5 casi →" }));
    });
    await act(async () => {
      await mocks.getVehicles.mock.results.at(-1)?.value;
    });
    expect(mocks.getVehicles).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Risolvi più tardi" }));
    expect(screen.getByText("Operazione completata")).toBeInTheDocument();
    expect(screen.getByText("Nessuna nuova transazione da importare.")).toBeInTheDocument();
    expect(mocks.resolveFleetTransactions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  test("tolerates a vehicles failure or a missing items list", async () => {
    mocks.getVehicles.mockRejectedValueOnce(new Error("offline"));
    await openWizard();
    fireEvent.change(within(groupCard("?")).getByPlaceholderText("Cerca veicolo..."), { target: { value: "a" } });
    expect(screen.getByText("Nessun veicolo trovato")).toBeInTheDocument();
  });

  test("treats a response without items as an empty vehicle list", async () => {
    mocks.getVehicles.mockResolvedValueOnce({});
    await openWizard();
    fireEvent.change(within(groupCard("?")).getByPlaceholderText("Cerca veicolo..."), { target: { value: "a" } });
    expect(screen.getByText("Nessun veicolo trovato")).toBeInTheDocument();
  });

  test("resets to the upload step when the modal is closed and reopened", async () => {
    const onClose = vi.fn();
    const { rerender } = render(<ImportFleetTransactionsModal open onClose={onClose} />);
    await upload(importResult({ unresolved: [] }));
    expect(screen.getByText("Esito import")).toBeInTheDocument();
    rerender(<ImportFleetTransactionsModal open={false} onClose={onClose} />);
    rerender(<ImportFleetTransactionsModal open onClose={onClose} />);
    expect(screen.getByRole("button", { name: "Importa" })).toBeInTheDocument();
    expect(screen.queryByText("Esito import")).not.toBeInTheDocument();
  });
});
