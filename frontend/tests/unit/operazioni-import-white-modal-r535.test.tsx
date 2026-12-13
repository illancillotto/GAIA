import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ImportWhiteModal } from "@/components/operazioni/import-white-modal";

const mocks = vi.hoisted(() => ({
  importWhiteReports: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  importWhiteReports: mocks.importWhiteReports,
}));

type ImportResult = {
  imported: number;
  skipped: number;
  errors: string[];
  categories_created: string[];
  total_events_created: number;
};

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

function xlsx(name = "segnalazioni.xlsx"): File {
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
    imported: 3,
    skipped: 2,
    errors: [],
    categories_created: [],
    total_events_created: 7,
    ...overrides,
  };
}

const placeholder = "Trascina qui il file .xlsx oppure selezionalo dal computer";

describe("ImportWhiteModal", () => {
  beforeEach(() => {
    mocks.importWhiteReports.mockReset();
  });

  test("renders nothing when closed", () => {
    const { container } = render(<ImportWhiteModal open={false} onClose={vi.fn()} />);
    expect(container.innerHTML).toBe("");
  });

  test("renders texts, input attributes and buttons when open", () => {
    const { container } = render(<ImportWhiteModal open onClose={vi.fn()} />);
    expect(screen.getByText("Import White Company")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Carica file Excel segnalazioni" })).toBeTruthy();
    expect(screen.getByText(/L'import è idempotente/)).toBeTruthy();
    expect(screen.getByText(placeholder)).toBeTruthy();
    expect(screen.getByText("Formato supportato: Excel `.xlsx` esportato da White Company.")).toBeTruthy();
    const input = fileInput(container);
    expect(input.getAttribute("accept")).toBe(".xlsx");
    expect(input.className).toBe("hidden");
    expect(dropZone().className).toContain("border-[#d9dfd6] bg-[#fbfcfa]");
    expect((screen.getByRole("button", { name: "Chiudi" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Importa" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("requires a file before importing", () => {
    render(<ImportWhiteModal open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    expect(screen.getByText("Seleziona un file .xlsx da importare.")).toBeTruthy();
    expect(mocks.importWhiteReports).not.toHaveBeenCalled();
  });

  test("selecting a file clears a previous error and shows the file name", () => {
    const { container } = render(<ImportWhiteModal open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    expect(screen.getByText("Seleziona un file .xlsx da importare.")).toBeTruthy();
    fireEvent.change(fileInput(container), { target: { files: [xlsx("scelto.xlsx")] } });
    expect(screen.queryByText("Seleziona un file .xlsx da importare.")).toBeNull();
    expect(screen.getByText("scelto.xlsx")).toBeTruthy();
  });

  test("an empty or null file list resets the selection", () => {
    const { container } = render(<ImportWhiteModal open onClose={vi.fn()} />);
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
    expect(screen.getByText("Seleziona un file .xlsx da importare.")).toBeTruthy();
  });

  test("drag over highlights, drag leave restores and drop selects the file", () => {
    render(<ImportWhiteModal open onClose={vi.fn()} />);
    const zone = dropZone();
    fireEvent.dragOver(zone);
    expect(zone.className).toContain("border-[#1D4E35] bg-[#edf5f0]");
    fireEvent.dragLeave(zone);
    expect(zone.className).toContain("border-[#d9dfd6] bg-[#fbfcfa]");
    fireEvent.dragOver(zone);
    fireEvent.drop(zone, { dataTransfer: { files: [xlsx("trascinato.xlsx")] } });
    expect(zone.className).toContain("border-[#d9dfd6] bg-[#fbfcfa]");
    expect(screen.getByText("trascinato.xlsx")).toBeTruthy();
    fireEvent.drop(zone, { dataTransfer: { files: [] } });
    expect(screen.getByText(placeholder)).toBeTruthy();
  });

  test("imports the selected file and shows the summary with categories and errors", async () => {
    const pending = deferred<ImportResult>();
    mocks.importWhiteReports.mockReturnValueOnce(pending.promise);
    const onClose = vi.fn();
    const file = xlsx();
    const { container } = render(<ImportWhiteModal open onClose={onClose} />);
    fireEvent.change(fileInput(container), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Importa" }));

    expect(mocks.importWhiteReports).toHaveBeenCalledTimes(1);
    expect(mocks.importWhiteReports).toHaveBeenCalledWith(file);
    const busy = screen.getByRole("button", { name: "Import in corso..." }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Chiudi" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      pending.resolve(result({ categories_created: ["Buche", "Rifiuti"], errors: ["riga 4", "riga 9"] }));
      await pending.promise;
    });

    expect(screen.getByText("Esito import")).toBeTruthy();
    expect(screen.getByText("Importate").nextElementSibling?.textContent).toBe("3");
    expect(screen.getByText("Saltate").nextElementSibling?.textContent).toBe("2");
    expect(screen.getByText("Eventi creati").nextElementSibling?.textContent).toBe("7");
    expect(screen.getByText("Categorie create: Buche, Rifiuti")).toBeTruthy();
    expect(screen.getByText("Errori: riga 4 · riga 9")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Importa" }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  test("summary omits empty categories and errors; selecting a new file clears it", async () => {
    mocks.importWhiteReports.mockResolvedValueOnce(result());
    const onClose = vi.fn();
    const { container } = render(<ImportWhiteModal open onClose={onClose} />);
    fireEvent.change(fileInput(container), { target: { files: [xlsx()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    });
    expect(screen.getByText("Esito import")).toBeTruthy();
    expect(screen.queryByText(/Categorie create/)).toBeNull();
    expect(screen.queryByText(/Errori:/)).toBeNull();

    fireEvent.change(fileInput(container), { target: { files: [xlsx("altro.xlsx")] } });
    expect(screen.queryByText("Esito import")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(false);
  });

  test("shows the error message of a failed import", async () => {
    mocks.importWhiteReports.mockRejectedValueOnce(new Error("File non valido"));
    const { container } = render(<ImportWhiteModal open onClose={vi.fn()} />);
    fireEvent.change(fileInput(container), { target: { files: [xlsx()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    });
    expect(screen.getByText("File non valido")).toBeTruthy();
    expect(screen.queryByText("Esito import")).toBeNull();
    expect((screen.getByRole("button", { name: "Importa" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("uses a fallback message for non-Error rejections", async () => {
    mocks.importWhiteReports.mockRejectedValueOnce("boom");
    const { container } = render(<ImportWhiteModal open onClose={vi.fn()} />);
    fireEvent.change(fileInput(container), { target: { files: [xlsx()] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    });
    expect(screen.getByText("Import non riuscito")).toBeTruthy();
  });

  test("closing resets selection, error and result for the next opening", async () => {
    mocks.importWhiteReports.mockResolvedValueOnce(result());
    const onClose = vi.fn();
    const { container, rerender } = render(<ImportWhiteModal open onClose={onClose} />);
    fireEvent.change(fileInput(container), { target: { files: [xlsx("vecchio.xlsx")] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Importa" }));
    });
    expect(screen.getByText("Esito import")).toBeTruthy();
    fireEvent.dragOver(dropZone());

    rerender(<ImportWhiteModal open={false} onClose={onClose} />);
    expect(container.innerHTML).toBe("");
    rerender(<ImportWhiteModal open onClose={onClose} />);

    expect(screen.getByText(placeholder)).toBeTruthy();
    expect(screen.queryByText("vecchio.xlsx")).toBeNull();
    expect(screen.queryByText("Esito import")).toBeNull();
    expect(dropZone().className).toContain("border-[#d9dfd6] bg-[#fbfcfa]");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledWith(false);
  });
});
