import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ApiError } from "@/lib/api/core";
import type { RiordinoDocument, RiordinoDocumentTypeConfig, RiordinoPhase, RiordinoStep } from "@/types/riordino";

const mocks = vi.hoisted(() => ({
  listTypes: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/riordino-api", () => ({
  listRiordinoDocumentTypes: (...args: unknown[]) => mocks.listTypes(...args),
  uploadRiordinoDocument: (...args: unknown[]) => mocks.upload(...args),
  downloadRiordinoDocument: (...args: unknown[]) => mocks.download(...args),
  deleteRiordinoDocument: (...args: unknown[]) => mocks.remove(...args),
}));

import { RiordinoDocumentPanel } from "@/components/riordino/documents/document-panel";

function docType(code: string, isActive = true, label = `Tipo ${code}`): RiordinoDocumentTypeConfig {
  return {
    id: `type-${code}`,
    code,
    label,
    description: null,
    is_active: isActive,
    sort_order: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function step(id: string, code: string, title: string): RiordinoStep {
  return { id, code, title } as RiordinoStep;
}

function phase(id: string, phaseCode: string, steps: RiordinoStep[]): RiordinoPhase {
  return { id, phase_code: phaseCode, steps } as RiordinoPhase;
}

function doc(overrides: Partial<RiordinoDocument>): RiordinoDocument {
  return {
    id: "doc-1",
    practice_id: "practice-1",
    phase_id: null,
    step_id: null,
    issue_id: null,
    appeal_id: null,
    document_type: "decreto_finale",
    version_no: 1,
    storage_path: "x",
    original_filename: "atto.pdf",
    mime_type: "application/pdf",
    file_size_bytes: 2048,
    uploaded_by: 1,
    uploaded_at: "2026-01-02T10:00:00Z",
    deleted_at: null,
    notes: null,
    ...overrides,
  };
}

const phases = [phase("phase-1", "F1", [step("step-1", "S1", "Primo"), step("step-2", "S2", "Secondo")]), phase("phase-2", "F2", [])];

function selects() {
  const [typeSelect, phaseSelect, stepSelect] = screen.getAllByRole("combobox") as HTMLSelectElement[];
  return { typeSelect, phaseSelect, stepSelect };
}

function fileInput(container: HTMLElement) {
  return container.querySelector('input[type="file"]') as HTMLInputElement;
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPanel(documents: RiordinoDocument[] = [], onUpdated = vi.fn(async () => undefined)) {
  const view = render(<RiordinoDocumentPanel token="tok" practiceId="practice-1" phases={phases} documents={documents} onUpdated={onUpdated} />);
  return { ...view, onUpdated };
}

beforeEach(() => {
  mocks.listTypes.mockReset().mockResolvedValue([docType("decreto"), docType("verbale")]);
  mocks.upload.mockReset().mockResolvedValue({});
  mocks.download.mockReset();
  mocks.remove.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("RiordinoDocumentPanel characterization (R448)", () => {
  test("renders the empty state and the upload form defaults", async () => {
    const { container } = renderPanel();
    await waitFor(() => expect(mocks.listTypes).toHaveBeenCalledWith("tok"));
    expect(screen.getByText("Documenti")).toBeTruthy();
    expect(screen.getByText("Nessun documento")).toBeTruthy();
    expect(screen.getByText("I documenti caricati per la pratica compariranno qui.")).toBeTruthy();
    expect(screen.getAllByText("Carica documento").map((node) => node.tagName)).toEqual(["P", "BUTTON"]);
    const { typeSelect, phaseSelect, stepSelect } = selects();
    await waitFor(() => expect(typeSelect.options).toHaveLength(2));
    expect(typeSelect.value).toBe("decreto");
    expect(Array.from(typeSelect.options).map((option) => option.textContent)).toEqual(["Tipo decreto", "Tipo verbale"]);
    expect(Array.from(phaseSelect.options).map((option) => option.textContent)).toEqual(["Fase opzionale", "F1", "F2"]);
    expect(stepSelect.disabled).toBe(true);
    expect(Array.from(stepSelect.options).map((option) => option.textContent)).toEqual(["Step opzionale"]);
    expect(screen.getByPlaceholderText("Note documento")).toBeTruthy();
    expect(fileInput(container)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Carica documento" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Conferma delete" })).toBeNull();
  });

  test("renders documents with labels, notes and deleted state", async () => {
    renderPanel([
      doc({ id: "doc-1", original_filename: "atto.pdf", notes: "Nota atto" }),
      doc({ id: "doc-2", original_filename: "vecchio.pdf", deleted_at: "2026-01-03T00:00:00Z" }),
    ]);
    await waitFor(() => expect(mocks.listTypes).toHaveBeenCalled());
    expect(screen.queryByText("Nessun documento")).toBeNull();
    expect(screen.getByText("atto.pdf")).toBeTruthy();
    expect(screen.getByText("Nota atto")).toBeTruthy();
    expect(screen.getAllByText(/Decreto Finale • 2(\.0|,0)? KB •/).length).toBeGreaterThan(0);
    expect(screen.getByText("eliminato")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Scarica" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Soft delete" })).toHaveLength(1);
  });

  test("keeps current type when the list is empty", async () => {
    mocks.listTypes.mockResolvedValue([]);
    renderPanel();
    await waitFor(() => expect(mocks.listTypes).toHaveBeenCalled());
    await act(async () => undefined);
    expect(selects().typeSelect.options).toHaveLength(0);
  });

  test("falls back to the first active type, or the first item when none is active", async () => {
    mocks.listTypes.mockResolvedValue([docType("inactive", false), docType("altro")]);
    const first = renderPanel();
    await waitFor(() => expect(selects().typeSelect.value).toBe("altro"));
    expect(Array.from(selects().typeSelect.options).map((option) => option.value)).toEqual(["altro"]);
    first.unmount();

    mocks.listTypes.mockResolvedValue([docType("solo", false)]);
    const upload = deferred();
    mocks.upload.mockReturnValue(upload.promise);
    const { container } = renderPanel();
    await waitFor(() => expect(mocks.listTypes).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    expect(selects().typeSelect.options).toHaveLength(0);
    fireEvent.change(fileInput(container), { target: { files: [new File(["a"], "a.pdf")] } });
    fireEvent.click(screen.getByRole("button", { name: "Carica documento" }));
    expect(mocks.upload.mock.calls[0][2].document_type).toBe("solo");
    await act(async () => upload.resolve());
  });

  test("replaces the current type when it is inactive", async () => {
    mocks.listTypes.mockResolvedValue([docType("verbale"), docType("decreto", false)]);
    renderPanel();
    await waitFor(() => expect(selects().typeSelect.value).toBe("verbale"));
  });

  test("shows type loading errors via resolveActionError", async () => {
    mocks.listTypes.mockRejectedValue(new ApiError("conflict", undefined, 409));
    const first = renderPanel();
    expect(await screen.findByText("Dati modificati da un altro utente. Ricarica la pratica e riprova.")).toBeTruthy();
    first.unmount();

    mocks.listTypes.mockRejectedValue(new ApiError("Server rotto", undefined, 500));
    const second = renderPanel();
    expect(await screen.findByText("Server rotto")).toBeTruthy();
    second.unmount();

    mocks.listTypes.mockRejectedValue("boom");
    renderPanel();
    expect(await screen.findByText("Impossibile caricare le tipologie documento")).toBeTruthy();
  });

  test("phase change resets the step and populates step options", async () => {
    renderPanel();
    await waitFor(() => expect(selects().typeSelect.options).toHaveLength(2));
    fireEvent.change(selects().phaseSelect, { target: { value: "phase-1" } });
    expect(selects().stepSelect.disabled).toBe(false);
    expect(Array.from(selects().stepSelect.options).map((option) => option.textContent)).toEqual(["Step opzionale", "S1 · Primo", "S2 · Secondo"]);
    fireEvent.change(selects().stepSelect, { target: { value: "step-2" } });
    expect(selects().stepSelect.value).toBe("step-2");
    fireEvent.change(selects().phaseSelect, { target: { value: "phase-2" } });
    expect(selects().stepSelect.value).toBe("");
    expect(selects().stepSelect.options).toHaveLength(1);
  });

  test("uploads with full payload, resets fields, then calls onUpdated", async () => {
    const order: string[] = [];
    mocks.upload.mockImplementation(async () => {
      order.push("upload");
      return {};
    });
    const onUpdated = vi.fn(async () => {
      order.push("updated");
    });
    const { container } = renderPanel([], onUpdated);
    await waitFor(() => expect(selects().typeSelect.options).toHaveLength(2));
    const file = new File(["data"], "decreto.pdf", { type: "application/pdf" });
    fireEvent.change(selects().typeSelect, { target: { value: "verbale" } });
    fireEvent.change(selects().phaseSelect, { target: { value: "phase-1" } });
    fireEvent.change(selects().stepSelect, { target: { value: "step-1" } });
    fireEvent.change(fileInput(container), { target: { files: [file] } });
    fireEvent.change(screen.getByPlaceholderText("Note documento"), { target: { value: "Note x" } });
    const button = screen.getByRole("button", { name: "Carica documento" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(mocks.upload).toHaveBeenCalledWith("tok", "practice-1", {
      file,
      document_type: "verbale",
      phase_id: "phase-1",
      step_id: "step-1",
      notes: "Note x",
    });
    expect(order).toEqual(["upload", "updated"]);
    expect((screen.getByPlaceholderText("Note documento") as HTMLTextAreaElement).value).toBe("");
    expect(selects().stepSelect.value).toBe("");
    expect(selects().phaseSelect.value).toBe("phase-1");
    expect(button.disabled).toBe(true);
  });

  test("uploads with null optional fields and disables the button while busy", async () => {
    const upload = deferred<unknown>();
    mocks.upload.mockReturnValue(upload.promise);
    const { container, onUpdated } = renderPanel();
    await waitFor(() => expect(selects().typeSelect.options).toHaveLength(2));
    const file = new File(["x"], "a.pdf");
    fireEvent.change(fileInput(container), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Carica documento" }));
    expect(mocks.upload).toHaveBeenCalledWith("tok", "practice-1", { file, document_type: "decreto", phase_id: null, step_id: null, notes: null });
    expect((screen.getByRole("button", { name: "Carica documento" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => upload.resolve({}));
    expect(onUpdated).toHaveBeenCalledTimes(1);
  });

  test("clearing the file input disables upload and an empty file list keeps it disabled", async () => {
    const { container } = renderPanel();
    await waitFor(() => expect(selects().typeSelect.options).toHaveLength(2));
    fireEvent.change(fileInput(container), { target: { files: [new File(["x"], "a.pdf")] } });
    expect((screen.getByRole("button", { name: "Carica documento" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(fileInput(container), { target: { files: [] } });
    expect((screen.getByRole("button", { name: "Carica documento" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("upload errors are shown and keep the form values", async () => {
    mocks.upload.mockRejectedValueOnce(new ApiError("x", undefined, 409)).mockRejectedValueOnce(new Error("Formato non valido")).mockRejectedValueOnce(42);
    const { container, onUpdated } = renderPanel();
    await waitFor(() => expect(selects().typeSelect.options).toHaveLength(2));
    fireEvent.change(fileInput(container), { target: { files: [new File(["x"], "a.pdf")] } });
    fireEvent.change(screen.getByPlaceholderText("Note documento"), { target: { value: "resto" } });
    const button = () => screen.getByRole("button", { name: "Carica documento" });
    fireEvent.click(button());
    expect(await screen.findByText("Dati modificati da un altro utente. Ricarica la pratica e riprova.")).toBeTruthy();
    fireEvent.click(button());
    expect(await screen.findByText("Formato non valido")).toBeTruthy();
    fireEvent.click(button());
    expect(await screen.findByText("Impossibile caricare il documento")).toBeTruthy();
    expect(screen.getByText("Impossibile caricare il documento").className).toBe("text-sm text-red-600");
    expect((screen.getByPlaceholderText("Note documento") as HTMLTextAreaElement).value).toBe("resto");
    expect(onUpdated).not.toHaveBeenCalled();
  });

  test("downloads through an object URL and an anchor click", async () => {
    const blob = new Blob(["pdf"]);
    mocks.download.mockResolvedValue(blob);
    const order: string[] = [];
    const createObjectURL = vi.fn(() => {
      order.push("create");
      return "blob:url";
    });
    const revokeObjectURL = vi.fn(() => order.push("revoke"));
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      order.push(`click:${this.href}:${this.download}`);
    });
    renderPanel([doc({ id: "doc-9", original_filename: "nove.pdf" })]);
    fireEvent.click(screen.getByRole("button", { name: "Scarica" }));
    expect((screen.getByRole("button", { name: "Scarica" }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:url"));
    expect(mocks.download).toHaveBeenCalledWith("tok", "doc-9");
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(order).toEqual(["create", "click:blob:url:nove.pdf", "revoke"]);
    expect(click).toHaveBeenCalledTimes(1);
    await waitFor(() => expect((screen.getByRole("button", { name: "Scarica" }) as HTMLButtonElement).disabled).toBe(false));
  });

  test("download errors are shown", async () => {
    mocks.download.mockRejectedValueOnce(new ApiError("x", undefined, 409)).mockRejectedValueOnce(new Error("Non trovato")).mockRejectedValueOnce(null);
    renderPanel([doc({})]);
    fireEvent.click(screen.getByRole("button", { name: "Scarica" }));
    expect(await screen.findByText("Dati modificati da un altro utente. Ricarica la pratica e riprova.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Scarica" }));
    expect(await screen.findByText("Non trovato")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Scarica" }));
    expect(await screen.findByText("Impossibile scaricare il documento")).toBeTruthy();
  });

  test("soft delete opens the dialog, cancels, then confirms in order", async () => {
    const order: string[] = [];
    const removal = deferred();
    mocks.remove.mockImplementation(async (...args: unknown[]) => {
      order.push(`delete:${args.join(",")}`);
      await removal.promise;
    });
    const onUpdated = vi.fn(async () => {
      order.push("updated");
    });
    renderPanel([doc({ id: "doc-5", original_filename: "cinque.pdf" })], onUpdated);
    await waitFor(() => expect(mocks.listTypes).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "Soft delete" }));
    expect(screen.getByText("Confermare soft delete documento?")).toBeTruthy();
    expect(screen.getByText("Il documento cinque.pdf verrà marcato come eliminato ma resterà tracciato nello storico.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Confermare soft delete documento?")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Soft delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma delete" }));
    expect(screen.getByRole("button", { name: "Attendere..." })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Scarica" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => removal.resolve());
    await waitFor(() => expect(screen.queryByText("Confermare soft delete documento?")).toBeNull());
    expect(order).toEqual(["delete:tok,doc-5", "updated"]);
  });

  test("delete errors keep the dialog open", async () => {
    mocks.remove.mockRejectedValueOnce(new ApiError("x", undefined, 409)).mockRejectedValueOnce(new Error("Vietato")).mockRejectedValueOnce(undefined);
    const { onUpdated } = renderPanel([doc({ original_filename: "uno.pdf" })]);
    fireEvent.click(screen.getByRole("button", { name: "Soft delete" }));
    const confirm = () => screen.getByRole("button", { name: "Conferma delete" });
    fireEvent.click(confirm());
    expect(await screen.findByText("Dati modificati da un altro utente. Ricarica la pratica e riprova.")).toBeTruthy();
    fireEvent.click(confirm());
    expect(await screen.findByText("Vietato")).toBeTruthy();
    fireEvent.click(confirm());
    expect(await screen.findByText("Impossibile eliminare il documento")).toBeTruthy();
    expect(screen.getByText("Confermare soft delete documento?")).toBeTruthy();
    expect(onUpdated).not.toHaveBeenCalled();
  });

  test("a failing onUpdated after delete surfaces the error and keeps the dialog", async () => {
    const onUpdated = vi.fn(async () => {
      throw new Error("Ricarica fallita");
    });
    renderPanel([doc({})], onUpdated);
    fireEvent.click(screen.getByRole("button", { name: "Soft delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma delete" }));
    expect(await screen.findByText("Ricarica fallita")).toBeTruthy();
    const dialogTitle = screen.getByText("Confermare soft delete documento?");
    expect(within(dialogTitle.parentElement as HTMLElement).getByRole("button", { name: "Conferma delete" })).toBeTruthy();
  });

  test("reloads document types when the token changes", async () => {
    const { rerender } = renderPanel();
    await waitFor(() => expect(mocks.listTypes).toHaveBeenCalledTimes(1));
    rerender(<RiordinoDocumentPanel token="tok-2" practiceId="practice-1" phases={phases} documents={[]} onUpdated={vi.fn()} />);
    await waitFor(() => expect(mocks.listTypes).toHaveBeenCalledTimes(2));
    expect(mocks.listTypes).toHaveBeenLastCalledWith("tok-2");
  });
});
