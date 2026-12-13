import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { RiordinoBlock, RiordinoBlockSelectionPreview } from "@/types/riordino";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  preview: vi.fn(),
  create: vi.fn(),
}));

vi.mock("@/lib/riordino-api", () => ({
  listRiordinoBlocks: (...args: unknown[]) => mocks.list(...args),
  previewRiordinoBlockSelection: (...args: unknown[]) => mocks.preview(...args),
  createRiordinoBlock: (...args: unknown[]) => mocks.create(...args),
}));

import { RiordinoBlockList } from "@/components/riordino/blocks/block-list";

function block(overrides: Partial<RiordinoBlock> = {}): RiordinoBlock {
  return {
    id: "block-1",
    code: "BLK-001",
    title: "Blocco uno",
    description: null,
    municipality: "Oristano",
    selection_type: "municipality",
    selection_json: {},
    status: "draft",
    coordinator_user_id: 7,
    created_by: 1,
    parcel_count: 12,
    mismatch_count: 3,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    deleted_at: null,
    ...overrides,
  };
}

const previewResult: RiordinoBlockSelectionPreview = {
  parcel_count: 41,
  matched_count: 42,
  mismatch_count: 43,
  ambiguous_count: 44,
  unmatched_count: 45,
  sister_missing_keys_count: 46,
  sample: [],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function field(label: string): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

function fillFullForm() {
  type("Titolo", "  Nuovo blocco  ");
  type("Comune label", "  Cabras ");
  type("Criterio", "parcel_list");
  type("Codice catastale", " B314 ");
  type("Administrative unit", " AU1 ");
  type("Foglio", " 12 ");
  type("Maglia", " M1 ");
  type("Lotto", " L2 ");
  type("ID coordinatore", "7");
  type("ID AdE particelle", " uuid-1, uuid-2\nuuid-3 ");
  type("Operatori", "3, x 4  5");
  type("Riferimenti particelle", "B314;1;10\n\n B314 , 2 , 20 \nincompleta;1\n");
  type("Descrizione", "  Note  ");
}

const fullPayload = {
  title: "Nuovo blocco",
  description: "Note",
  municipality: "Cabras",
  selection_type: "parcel_list",
  codice_catastale: "B314",
  administrative_unit: "AU1",
  foglio: "12",
  grid_code: "M1",
  lot_code: "L2",
  coordinator_user_id: 7,
  operator_user_ids: [3, 4, 5],
  ade_particella_ids: ["uuid-1", "uuid-2", "uuid-3"],
  parcel_refs: [
    { codice_catastale: "B314", foglio: "1", particella: "10" },
    { codice_catastale: "B314", foglio: "2", particella: "20" },
  ],
};

beforeEach(() => {
  mocks.list.mockResolvedValue({ items: [], total: 0, page: 1, per_page: 100, total_pages: 0 });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("RiordinoBlockList - caricamento", () => {
  test("usa per_page 100 di default e mostra lo stato vuoto", async () => {
    render(<RiordinoBlockList token="tok" />);
    await waitFor(() => expect(mocks.list).toHaveBeenCalledWith("tok", { per_page: "100" }));
    expect(await screen.findByText("Nessun blocco disponibile.")).toBeInTheDocument();
    expect(
      screen.getByText("Il super admin potrà creare blocchi da comune, lotto/maglia, lista particelle o selezione GIS."),
    ).toBeInTheDocument();
    expect(screen.getByText("Nuovo blocco operativo")).toBeInTheDocument();
    expect(screen.getByText("Blocchi di riordino")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vedi tutti" })).toHaveAttribute("href", "/riordino/blocchi");
    expect(screen.queryByText("Particelle")).not.toBeInTheDocument();
  });

  test("rende le card dei blocchi e ricarica al cambio di limit o token", async () => {
    mocks.list.mockResolvedValue({
      items: [block(), block({ id: "block-2", code: "BLK-002", title: "Blocco due", municipality: null, status: "open", selection_type: "lot", parcel_count: 5, mismatch_count: 0 })],
      total: 2,
      page: 1,
      per_page: 5,
      total_pages: 1,
    });
    const { rerender } = render(<RiordinoBlockList token="tok" limit={5} />);
    const first = await screen.findByRole("link", { name: /Blocco uno/ });
    expect(mocks.list).toHaveBeenCalledWith("tok", { per_page: "5" });
    expect(first).toHaveAttribute("href", "/riordino/blocchi/block-1");
    expect(within(first).getByText("BLK-001")).toBeInTheDocument();
    expect(within(first).getByRole("heading", { level: 3, name: "Blocco uno" })).toBeInTheDocument();
    expect(within(first).getByText("Oristano")).toBeInTheDocument();
    expect(within(first).getByText("12")).toBeInTheDocument();
    expect(within(first).getByText("3")).toBeInTheDocument();
    expect(within(first).getByText("municipality")).toBeInTheDocument();
    const second = screen.getByRole("link", { name: /Blocco due/ });
    expect(within(second).getByText("Comune non specificato")).toBeInTheDocument();
    expect(within(second).getByText("lot")).toBeInTheDocument();
    expect(screen.queryByText("Nessun blocco disponibile.")).not.toBeInTheDocument();

    rerender(<RiordinoBlockList token="tok" limit={9} />);
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith("tok", { per_page: "9" }));
    rerender(<RiordinoBlockList token="tok2" limit={9} />);
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith("tok2", { per_page: "9" }));
    expect(mocks.list).toHaveBeenCalledTimes(3);
  });

  test("mostra il messaggio di Error e lo azzera al caricamento successivo riuscito", async () => {
    mocks.list.mockRejectedValueOnce(new Error("Rete giu"));
    const { rerender } = render(<RiordinoBlockList token="tok" />);
    expect(await screen.findByText("Rete giu")).toBeInTheDocument();
    rerender(<RiordinoBlockList token="tok" limit={3} />);
    await waitFor(() => expect(screen.queryByText("Rete giu")).not.toBeInTheDocument());
  });

  test("usa il fallback per errori non Error", async () => {
    mocks.list.mockRejectedValueOnce("boom");
    render(<RiordinoBlockList token="tok" />);
    expect(await screen.findByText("Errore nel caricamento blocchi")).toBeInTheDocument();
  });
});

describe("RiordinoBlockList - preview", () => {
  test("invia il sottoinsieme del payload e mostra i contatori", async () => {
    const pending = deferred<RiordinoBlockSelectionPreview>();
    mocks.preview.mockReturnValueOnce(pending.promise);
    render(<RiordinoBlockList token="tok" />);
    await screen.findByText("Nessun blocco disponibile.");
    fillFullForm();
    fireEvent.click(screen.getByRole("button", { name: "Preview selezione" }));
    expect(screen.getByRole("button", { name: "Preview..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Crea blocco" })).toBeDisabled();
    expect(mocks.preview).toHaveBeenCalledWith("tok", {
      selection_type: "parcel_list",
      codice_catastale: "B314",
      administrative_unit: "AU1",
      foglio: "12",
      ade_particella_ids: ["uuid-1", "uuid-2", "uuid-3"],
      parcel_refs: fullPayload.parcel_refs,
    });
    pending.resolve(previewResult);
    expect(await screen.findByText("41")).toBeInTheDocument();
    for (const [label, value] of [
      ["Particelle", "41"],
      ["Allineate", "42"],
      ["Disall.", "43"],
      ["Ambigue", "44"],
      ["Chiavi mancanti", "46"],
    ]) {
      expect(screen.getByText(label).nextElementSibling).toHaveTextContent(value);
    }
    expect(screen.queryByText("45")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview selezione" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Crea blocco" })).toBeEnabled();
  });

  test("con form vuoto invia null e liste vuote", async () => {
    mocks.preview.mockResolvedValueOnce(previewResult);
    render(<RiordinoBlockList token="tok" />);
    fireEvent.click(screen.getByRole("button", { name: "Preview selezione" }));
    await waitFor(() =>
      expect(mocks.preview).toHaveBeenCalledWith("tok", {
        selection_type: "municipality",
        codice_catastale: null,
        administrative_unit: null,
        foglio: null,
        ade_particella_ids: [],
        parcel_refs: [],
      }),
    );
  });

  test("mostra errore Error, poi lo azzera alla preview riuscita", async () => {
    mocks.preview.mockRejectedValueOnce(new Error("Preview KO")).mockResolvedValueOnce(previewResult);
    render(<RiordinoBlockList token="tok" />);
    fireEvent.click(screen.getByRole("button", { name: "Preview selezione" }));
    expect(await screen.findByText("Preview KO")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview selezione" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Preview selezione" }));
    expect(await screen.findByText("Chiavi mancanti")).toBeInTheDocument();
    expect(screen.queryByText("Preview KO")).not.toBeInTheDocument();
  });

  test("usa il fallback per errori non Error", async () => {
    mocks.preview.mockRejectedValueOnce({ detail: "x" });
    render(<RiordinoBlockList token="tok" />);
    fireEvent.click(screen.getByRole("button", { name: "Preview selezione" }));
    expect(await screen.findByText("Preview non riuscita")).toBeInTheDocument();
  });
});

describe("RiordinoBlockList - creazione", () => {
  test("blocca senza titolo o con coordinatore non numerico senza chiamare l'API", async () => {
    render(<RiordinoBlockList token="tok" />);
    await screen.findByText("Nessun blocco disponibile.");
    type("ID coordinatore", "7");
    fireEvent.click(screen.getByRole("button", { name: "Crea blocco" }));
    expect(screen.getByText("Titolo e ID coordinatore sono obbligatori.")).toBeInTheDocument();
    type("ID coordinatore", "abc");
    type("Titolo", "Ok");
    fireEvent.click(screen.getByRole("button", { name: "Crea blocco" }));
    expect(screen.getByText("Titolo e ID coordinatore sono obbligatori.")).toBeInTheDocument();
    type("Titolo", "   ");
    type("ID coordinatore", "7");
    fireEvent.click(screen.getByRole("button", { name: "Crea blocco" }));
    expect(screen.getByText("Titolo e ID coordinatore sono obbligatori.")).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Crea blocco" })).toBeEnabled();
  });

  test("crea il blocco, lo antepone e azzera form, preview ed errore", async () => {
    mocks.list.mockResolvedValue({ items: [block()], total: 1, page: 1, per_page: 100, total_pages: 1 });
    mocks.preview.mockResolvedValueOnce(previewResult);
    const pending = deferred<RiordinoBlock>();
    mocks.create.mockReturnValueOnce(pending.promise);
    render(<RiordinoBlockList token="tok" />);
    await screen.findByRole("link", { name: /Blocco uno/ });
    fireEvent.click(screen.getByRole("button", { name: "Crea blocco" }));
    expect(screen.getByText("Titolo e ID coordinatore sono obbligatori.")).toBeInTheDocument();
    fillFullForm();
    fireEvent.click(screen.getByRole("button", { name: "Preview selezione" }));
    await screen.findByText("Chiavi mancanti");
    fireEvent.click(screen.getByRole("button", { name: "Crea blocco" }));
    expect(screen.getByRole("button", { name: "Creazione..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Preview selezione" })).toBeDisabled();
    expect(mocks.create).toHaveBeenCalledWith("tok", fullPayload);
    pending.resolve(block({ id: "block-new", code: "BLK-NEW", title: "Nuovo blocco" }));
    await screen.findByRole("link", { name: /Nuovo blocco/ });
    const cards = screen.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/riordino/blocchi/"));
    expect(cards.map((card) => card.getAttribute("href"))).toEqual(["/riordino/blocchi/block-new", "/riordino/blocchi/block-1"]);
    expect(screen.queryByText("Chiavi mancanti")).not.toBeInTheDocument();
    expect(screen.queryByText("Titolo e ID coordinatore sono obbligatori.")).not.toBeInTheDocument();
    expect(field("Titolo")).toHaveValue("");
    expect(field("Criterio")).toHaveValue("municipality");
    expect(field("Riferimenti particelle")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Crea blocco" })).toBeEnabled();
  });

  test("mostra errore Error e conserva il form", async () => {
    mocks.create.mockRejectedValueOnce(new Error("Creazione KO"));
    render(<RiordinoBlockList token="tok" />);
    type("Titolo", "T");
    type("ID coordinatore", "2");
    fireEvent.click(screen.getByRole("button", { name: "Crea blocco" }));
    expect(await screen.findByText("Creazione KO")).toBeInTheDocument();
    expect(field("Titolo")).toHaveValue("T");
    expect(screen.getByRole("button", { name: "Crea blocco" })).toBeEnabled();
  });

  test("usa il fallback per errori non Error", async () => {
    mocks.create.mockRejectedValueOnce(42);
    render(<RiordinoBlockList token="tok" />);
    type("Titolo", "T");
    type("ID coordinatore", "2");
    fireEvent.click(screen.getByRole("button", { name: "Crea blocco" }));
    expect(await screen.findByText("Creazione blocco non riuscita")).toBeInTheDocument();
  });
});

describe("RiordinoBlockList - a11y del form", () => {
  test("ogni campo e etichettato e i placeholder sono invariati", () => {
    render(<RiordinoBlockList token="tok" />);
    for (const label of [
      "Titolo",
      "Comune label",
      "Criterio",
      "Codice catastale",
      "Administrative unit",
      "Foglio",
      "Maglia",
      "Lotto",
      "ID coordinatore",
      "ID AdE particelle",
      "Operatori",
      "Riferimenti particelle",
      "Descrizione",
    ]) {
      expect(field(label)).toBeInTheDocument();
    }
    expect(field("ID AdE particelle")).toHaveAttribute("placeholder", "UUID separati da virgola o spazio");
    expect(field("Operatori")).toHaveAttribute("placeholder", "ID separati da virgola");
    expect(field("Riferimenti particelle")).toHaveAttribute("placeholder", "Una riga per particella: H501;1;10");
    const options = within(field("Criterio") as HTMLSelectElement).getAllByRole("option");
    expect(options.map((option) => [option.getAttribute("value"), option.textContent])).toEqual([
      ["municipality", "Comune"],
      ["lot", "Foglio / lotto"],
      ["parcel_list", "Lista particelle"],
      ["gis_selection", "Selezione GIS"],
    ]);
  });
});
