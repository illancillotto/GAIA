import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ImportFuelCardsModal } from "@/components/operazioni/import-fuel-cards-modal";

const mocks = vi.hoisted(() => ({
  importFuelCards: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  importFuelCards: mocks.importFuelCards,
}));

type ImportResult = {
  imported: number;
  updated: number;
  skipped: number;
  assignments_created: number;
  assignments_closed: number;
  rows_read: number;
  unmatched_drivers: number;
  errors: string[];
};

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function xlsx(name = "carte.xlsx"): File {
  return new File(["x"], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function fileInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("file input not found");
  }
  return input;
}

function dropZone(): HTMLElement {
  const label = screen.getByText("Scegli file").closest("label");
  if (!label) {
    throw new Error("drop zone not found");
  }
  return label;
}

function result(overrides: Partial<ImportResult> = {}): ImportResult {
  return {
    imported: 4,
    updated: 6,
    skipped: 1,
    assignments_created: 2,
    assignments_closed: 1,
    rows_read: 11,
    unmatched_drivers: 3,
    errors: [],
    ...overrides,
  };
}

const placeholder = "Trascina qui il file .xlsx oppure selezionalo dal computer";
const missingFile = "Seleziona un file .xlsx da importare.";
const idle = "border-[#d9dfd6] bg-[#fbfcfa]";
const dragging = "border-[#1D4E35] bg-[#edf5f0]";

describe("ImportFuelCardsModal", () => {
  beforeEach(() => {
    mocks.importFuelCards.mockReset();
  });

  test("renders nothing when closed", () => {
    const { container } = render(<ImportFuelCardsModal open={false} onClose={vi.fn()} />);
    expect(container.innerHTML).toBe("");
  });

  test("renders texts, input attributes and buttons when open", () => {
    const { container } = render(<ImportFuelCardsModal open onClose={vi.fn()} />);
    expect(screen.getByText("Carte carburante")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Carica file Excel carte" })).toBeTruthy();
    expect(screen.getByText(/L'import aggiorna anagrafica carte \(PAN\)/)).toBeTruthy();
    expect(screen.getByText(placeholder)).toBeTruthy();
    expect(screen.getByText(/Formato atteso: `Codice`, `Driver`/)).toBeTruthy();
    expect(screen.getByText(/Matching operatori: colonna `Driver`/)).toBeTruthy();
    const input = fileInput(container);
    expect(input.getAttribute("accept")).toBe(".xlsx");
    expect(input.className).toBe("hidden");
    expect(dropZone().className).toContain(idle);
    expect((screen.getByRole("button", { name: "Chiudi" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Importa" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("requires a file before importing", () => {
    render(<ImportFuelCardsModal open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    expect(screen.getByText(missingFile)).toBeTruthy();
    expect(mocks.importFuelCards).not.toHaveBeenCalled();
  });

  test("selecting a file clears a previous error and shows the file name", () => {
    const { container } = render(<ImportFuelCardsModal open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    expect(screen.getByText(missingFile)).toBeTruthy();
    fireEvent.change(fileInput(container), { target: { files: [xlsx("scelto.xlsx")] } });
    expect(screen.queryByText(missingFile)).toBeNull();
    expect(screen.getByText("scelto.xlsx")).toBeTruthy();
  });

  test("an empty or null file list resets the selection", () => {
    const { container } = render(<ImportFuelCardsModal open onClose={vi.fn()} />);
    const input = fileInput(container);
    fireEvent.change(input, { target: { files: [xlsx("scelto.xlsx")] } });
    expect(screen.getByText("scelto.xlsx")).toBeTruthy();
    fireEvent.change(input, { target: { files: [] } });
    expect(screen.getByText(placeholder)).toBeTruthy();
    fireEvent.change(input, { target: { files: [xlsx("di-nuovo.xlsx")] } });
    expect(screen.getByText("di-nuovo.xlsx")).toBeTruthy();
    fireEvent.change(input, { target: { files: null } });
    expect(screen.getByText(placeholder)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    expect(screen.getByText(missingFile)).toBeTruthy();
  });

  test("drag over highlights, drag leave restores and drop selects the file", () => {
    render(<ImportFuelCardsModal open onClose={vi.fn()} />);
    const zone = dropZone();
    fireEvent.dragOver(zone);
    expect(zone.className).toContain(dragging);
    fireEvent.dragLeave(zone);
    expect(zone.className).toContain(idle);
    fireEvent.dragOver(zone);
    fireEvent.drop(zone, { dataTransfer: { files: [xlsx("trascinato.xlsx")] } });
    expect(zone.className).toContain(idle);
    expect(screen.getByText("trascinato.xlsx")).toBeTruthy();
    fireEvent.drop(zone, { dataTransfer: { files: [] } });
    expect(screen.getByText(placeholder)).toBeTruthy();
  });

  test("imports the selected file and shows the summary with errors", async () => {
    const pending = deferred<ImportResult>();
    mocks.importFuelCards.mockReturnValueOnce(pending.promise);
    const onClose = vi.fn();
    const file = xlsx();
    const { container } = render(<ImportFuelCardsModal open onClose={onClose} />);
    fireEvent.change(fileInput(container), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));

    expect(mocks.importFuelCards).toHaveBeenCalledTimes(1);
    expect(mocks.importFuelCards).toHaveBeenCalledWith(file);
    const busy = screen.getByRole("button", { name: "Import in corso..." }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Chiudi" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      pending.resolve(result({ errors: ["riga 4", "riga 9"] }));
      await pending.promise;
    });

    expect(screen.getByText("Esito import")).toBeTruthy();
    expect(screen.getByText("Nuove").nextElementSibling?.textContent).toBe("4");
    expect(screen.getByText("Aggiornate").nextElementSibling?.textContent).toBe("6");
    expect(screen.getByText("Passaggi").nextElementSibling?.textContent).toBe("2");
    expect(screen.getByText("Driver non matchati").nextElementSibling?.textContent).toBe("3");
    expect(screen.getByText("Errori: riga 4 · riga 9")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Importa" }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  test("summary omits empty errors; selecting a new file clears it", async () => {
    mocks.importFuelCards.mockResolvedValueOnce(result());
    const onClose = vi.fn();
    const { container } = render(<ImportFuelCardsModal open onClose={onClose} />);
    fireEvent.change(fileInput(container), { target: { files: [xlsx()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    });
    expect(screen.getByText("Esito import")).toBeTruthy();
    expect(screen.queryByText(/Errori:/)).toBeNull();

    fireEvent.change(fileInput(container), { target: { files: [xlsx("altro.xlsx")] } });
    expect(screen.queryByText("Esito import")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(false);
  });

  test("shows the error message of a failed import", async () => {
    mocks.importFuelCards.mockRejectedValueOnce(new Error("File non valido"));
    const { container } = render(<ImportFuelCardsModal open onClose={vi.fn()} />);
    fireEvent.change(fileInput(container), { target: { files: [xlsx()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    });
    expect(screen.getByText("File non valido")).toBeTruthy();
    expect(screen.queryByText("Esito import")).toBeNull();
    expect((screen.getByRole("button", { name: "Importa" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("uses a fallback message for non-Error rejections", async () => {
    mocks.importFuelCards.mockRejectedValueOnce("boom");
    const { container } = render(<ImportFuelCardsModal open onClose={vi.fn()} />);
    fireEvent.change(fileInput(container), { target: { files: [xlsx()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    });
    expect(screen.getByText("Import non riuscito")).toBeTruthy();
  });

  test("closing resets selection, error and result for the next opening", async () => {
    mocks.importFuelCards.mockResolvedValueOnce(result());
    const onClose = vi.fn();
    const { container, rerender } = render(<ImportFuelCardsModal open onClose={onClose} />);
    fireEvent.change(fileInput(container), { target: { files: [xlsx("vecchio.xlsx")] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    });
    expect(screen.getByText("Esito import")).toBeTruthy();
    fireEvent.dragOver(dropZone());

    rerender(<ImportFuelCardsModal open={false} onClose={onClose} />);
    expect(container.innerHTML).toBe("");
    rerender(<ImportFuelCardsModal open onClose={onClose} />);

    expect(screen.getByText(placeholder)).toBeTruthy();
    expect(screen.queryByText("vecchio.xlsx")).toBeNull();
    expect(screen.queryByText("Esito import")).toBeNull();
    expect(dropZone().className).toContain(idle);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(false);
  });
});
