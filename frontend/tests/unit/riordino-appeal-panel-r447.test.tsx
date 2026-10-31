import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { RiordinoAppealPanel } from "@/components/riordino/appeals/appeal-panel";
import { ApiError } from "@/lib/api";
import type { RiordinoAppeal } from "@/types/riordino";

const api = vi.hoisted(() => ({
  createRiordinoAppeal: vi.fn<typeof import("@/lib/riordino-api").createRiordinoAppeal>(),
  resolveRiordinoAppeal: vi.fn<typeof import("@/lib/riordino-api").resolveRiordinoAppeal>(),
}));

vi.mock("@/lib/riordino-api", () => ({
  createRiordinoAppeal: api.createRiordinoAppeal,
  resolveRiordinoAppeal: api.resolveRiordinoAppeal,
}));

const token = "r447-token";
const practiceId = "practice-r447";
const conflictMessage = "Dati modificati da un altro utente. Ricarica la pratica e riprova.";

function appeal(overrides: Partial<RiordinoAppeal>): RiordinoAppeal {
  return {
    id: "appeal-id",
    practice_id: practiceId,
    phase_id: "phase-1",
    step_id: null,
    appellant_subject_id: null,
    appellant_name: "Mario Rossi",
    filed_at: "invalid-date",
    deadline_at: null,
    commission_name: null,
    commission_date: null,
    status: "open",
    resolution_notes: null,
    resolved_at: null,
    created_by: 1,
    created_at: "2026-10-01T08:00:00Z",
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function renderPanel(appeals: RiordinoAppeal[] = [], onUpdated = vi.fn(async () => undefined)) {
  const view = render(<RiordinoAppealPanel token={token} practiceId={practiceId} appeals={appeals} onUpdated={onUpdated} />);
  return { onUpdated, view };
}

function createButton() {
  return screen.getByRole("button", { name: "Crea ricorso" }) as HTMLButtonElement;
}

function formInputs() {
  const inputs = Array.from(document.querySelectorAll("article:nth-of-type(2) input")) as HTMLInputElement[];
  return { appellant: inputs[0], filedAt: inputs[1], deadline: inputs[2], commission: inputs[3] };
}

function fillCreateForm(values: { appellant: string; filedAt: string; deadline?: string; commission?: string }) {
  const inputs = formInputs();
  fireEvent.change(inputs.appellant, { target: { value: values.appellant } });
  fireEvent.change(inputs.filedAt, { target: { value: values.filedAt } });
  if (values.deadline !== undefined) fireEvent.change(inputs.deadline, { target: { value: values.deadline } });
  if (values.commission !== undefined) fireEvent.change(inputs.commission, { target: { value: values.commission } });
}

beforeEach(() => {
  api.createRiordinoAppeal.mockResolvedValue(appeal({}));
  api.resolveRiordinoAppeal.mockResolvedValue(appeal({ status: "resolved_accepted" }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RiordinoAppealPanel characterization (R447)", () => {
  test("renders the empty state, the completed badge and the create form labels", () => {
    renderPanel();

    expect(screen.getByText("Ricorsi")).toBeTruthy();
    expect(screen.getByText("Ricorsi registrati nella Fase 1 e relativo stato di lavorazione.")).toBeTruthy();
    expect(screen.getByText("Nessun ricorso")).toBeTruthy();
    expect(screen.getByText("I ricorsi registrati per la pratica compariranno qui.")).toBeTruthy();
    expect(screen.getByText("Completata")).toBeTruthy();
    expect(screen.getByText("Nuovo ricorso")).toBeTruthy();
    for (const label of ["Ricorrente", "Data deposito", "Scadenza", "Commissione"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(formInputs().filedAt.type).toBe("date");
    expect(formInputs().deadline.type).toBe("date");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText("Risolvi ricorso")).toBeNull();
    expect(screen.queryByText("Conferma azione")).toBeNull();
  });

  test.each(["open", "under_review"])("a %s appeal blocks the badge and exposes the resolve controls", (status) => {
    renderPanel([appeal({ id: "a-1", status, appellant_name: "Anna Bianchi" })]);

    expect(screen.getByText("Anna Bianchi")).toBeTruthy();
    expect(screen.getByText("Bloccato")).toBeTruthy();
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe("resolved_accepted");
    expect(Array.from(select.options).map((option) => [option.value, option.textContent])).toEqual([
      ["resolved_accepted", "Resolved Accepted"],
      ["resolved_rejected", "Resolved Rejected"],
      ["withdrawn", "Withdrawn"],
    ]);
    expect((screen.getByPlaceholderText("Note risoluzione") as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("button", { name: "Risolvi" })).toBeTruthy();
  });

  test("closed appeals render details and notes without resolve controls", () => {
    renderPanel([
      appeal({
        id: "a-1",
        status: "resolved_rejected",
        appellant_name: "Luca Verdi",
        filed_at: "2026-03-04",
        deadline_at: "2026-04-05",
        commission_name: "Commissione A",
        resolution_notes: "Respinto per decorrenza",
      }),
      appeal({ id: "a-2", status: "withdrawn", appellant_name: "Sara Neri" }),
    ]);

    expect(screen.getAllByText("Completata").length).toBeGreaterThan(0);
    expect(screen.getByText("Deposito 04/03/2026 • Termine 05/04/2026 • Commissione Commissione A")).toBeTruthy();
    expect(screen.getByText("Deposito invalid-date • Termine — • Commissione —")).toBeTruthy();
    expect(screen.getByText("Respinto per decorrenza")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Risolvi" })).toBeNull();
  });

  test("the create button requires a trimmed appellant and a filing date", () => {
    renderPanel();
    expect(createButton().disabled).toBe(true);

    fireEvent.change(formInputs().appellant, { target: { value: "   " } });
    fireEvent.change(formInputs().filedAt, { target: { value: "2026-05-01" } });
    expect(createButton().disabled).toBe(true);

    fireEvent.change(formInputs().appellant, { target: { value: "Mario" } });
    fireEvent.change(formInputs().filedAt, { target: { value: "" } });
    expect(createButton().disabled).toBe(true);

    fireEvent.change(formInputs().filedAt, { target: { value: "2026-05-01" } });
    expect(createButton().disabled).toBe(false);
  });

  test("creates an appeal with the full payload, resets the form and refreshes after the API call", async () => {
    const order: string[] = [];
    api.createRiordinoAppeal.mockImplementation(async () => {
      order.push("create");
      return appeal({});
    });
    const onUpdated = vi.fn(async () => {
      order.push("updated");
    });
    renderPanel([], onUpdated);
    fillCreateForm({ appellant: "Mario Rossi", filedAt: "2026-05-01", deadline: "2026-06-01", commission: "Commissione B" });

    fireEvent.click(createButton());

    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(api.createRiordinoAppeal).toHaveBeenCalledWith(token, practiceId, {
      appellant_name: "Mario Rossi",
      filed_at: "2026-05-01",
      deadline_at: "2026-06-01",
      commission_name: "Commissione B",
    });
    expect(order).toEqual(["create", "updated"]);
    const inputs = formInputs();
    expect([inputs.appellant.value, inputs.filedAt.value, inputs.deadline.value, inputs.commission.value]).toEqual(["", "", "", ""]);
  });

  test("sends null for empty optional fields and disables actions while busy", async () => {
    const pending = deferred<RiordinoAppeal>();
    api.createRiordinoAppeal.mockReturnValue(pending.promise);
    renderPanel([appeal({ id: "a-1" })]);
    fillCreateForm({ appellant: "Mario", filedAt: "2026-05-01" });

    fireEvent.click(createButton());

    expect(api.createRiordinoAppeal).toHaveBeenCalledWith(token, practiceId, {
      appellant_name: "Mario",
      filed_at: "2026-05-01",
      deadline_at: null,
      commission_name: null,
    });
    expect(createButton().disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Risolvi" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      pending.resolve(appeal({}));
      await pending.promise;
    });
    expect((screen.getByRole("button", { name: "Risolvi" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test.each([
    ["a 409 conflict", new ApiError("conflict", undefined, 409), conflictMessage],
    ["a non-409 API error", new ApiError("Errore API", undefined, 500), "Errore API"],
    ["a generic error", new Error("Rete assente"), "Rete assente"],
    ["a non-error value", "boom", "Impossibile creare il ricorso"],
  ])("create failure with %s shows the mapped message and keeps the form", async (_label, failure, message) => {
    api.createRiordinoAppeal.mockRejectedValue(failure);
    const { onUpdated } = renderPanel();
    fillCreateForm({ appellant: "Mario", filedAt: "2026-05-01" });

    fireEvent.click(createButton());

    expect(await screen.findByText(message)).toBeTruthy();
    expect(onUpdated).not.toHaveBeenCalled();
    expect(formInputs().appellant.value).toBe("Mario");
    expect(createButton().disabled).toBe(false);
  });

  test("a new attempt clears the previous error", async () => {
    api.createRiordinoAppeal.mockRejectedValueOnce(new Error("Prima failure"));
    const pending = deferred<RiordinoAppeal>();
    api.createRiordinoAppeal.mockReturnValueOnce(pending.promise);
    renderPanel();
    fillCreateForm({ appellant: "Mario", filedAt: "2026-05-01" });

    fireEvent.click(createButton());
    expect(await screen.findByText("Prima failure")).toBeTruthy();

    fireEvent.click(createButton());
    expect(screen.queryByText("Prima failure")).toBeNull();
    await act(async () => {
      pending.resolve(appeal({}));
      await pending.promise;
    });
  });

  test("opens the confirm dialog and cancelling closes it without API calls", () => {
    renderPanel([appeal({ id: "a-1", appellant_name: "Anna Bianchi" })]);

    fireEvent.click(screen.getByRole("button", { name: "Risolvi" }));

    expect(screen.getByText("Risolvere il ricorso selezionato?")).toBeTruthy();
    expect(screen.getByText("Il ricorso di Anna Bianchi verrà aggiornato con l'esito scelto.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Risolvere il ricorso selezionato?")).toBeNull();
    expect(api.resolveRiordinoAppeal).not.toHaveBeenCalled();
  });

  test("resolves with the default status and null notes, then refreshes and closes the dialog", async () => {
    const order: string[] = [];
    api.resolveRiordinoAppeal.mockImplementation(async () => {
      order.push("resolve");
      return appeal({});
    });
    const onUpdated = vi.fn(async () => {
      order.push("updated");
      expect(screen.getByText("Risolvere il ricorso selezionato?")).toBeTruthy();
    });
    renderPanel([appeal({ id: "a-1" })], onUpdated);

    fireEvent.click(screen.getByRole("button", { name: "Risolvi" }));
    fireEvent.click(screen.getByRole("button", { name: "Risolvi ricorso" }));

    await waitFor(() => expect(screen.queryByText("Risolvere il ricorso selezionato?")).toBeNull());
    expect(api.resolveRiordinoAppeal).toHaveBeenCalledWith(token, practiceId, "a-1", {
      status: "resolved_accepted",
      resolution_notes: null,
    });
    expect(order).toEqual(["resolve", "updated"]);
  });

  test("resolves the selected appeal with its own chosen status and notes", async () => {
    const pending = deferred<RiordinoAppeal>();
    api.resolveRiordinoAppeal.mockReturnValue(pending.promise);
    renderPanel([appeal({ id: "a-1", appellant_name: "Primo" }), appeal({ id: "a-2", appellant_name: "Secondo" })]);
    const selects = screen.getAllByRole("combobox") as HTMLSelectElement[];
    const notes = screen.getAllByPlaceholderText("Note risoluzione") as HTMLInputElement[];

    fireEvent.change(selects[1], { target: { value: "withdrawn" } });
    fireEvent.change(notes[1], { target: { value: "Ritirato dal ricorrente" } });
    expect(selects[0].value).toBe("resolved_accepted");
    expect(notes[0].value).toBe("");
    expect(selects[1].value).toBe("withdrawn");
    expect(notes[1].value).toBe("Ritirato dal ricorrente");

    fireEvent.click(screen.getAllByRole("button", { name: "Risolvi" })[1]);
    expect(screen.getByText("Il ricorso di Secondo verrà aggiornato con l'esito scelto.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Risolvi ricorso" }));

    expect(api.resolveRiordinoAppeal).toHaveBeenCalledWith(token, practiceId, "a-2", {
      status: "withdrawn",
      resolution_notes: "Ritirato dal ricorrente",
    });
    expect(screen.getByRole("button", { name: "Attendere..." })).toBeTruthy();
    await act(async () => {
      pending.resolve(appeal({}));
      await pending.promise;
    });
    await waitFor(() => expect(screen.queryByText("Risolvere il ricorso selezionato?")).toBeNull());
  });

  test.each([
    ["a 409 conflict", new ApiError("conflict", undefined, 409), conflictMessage],
    ["a generic error", new Error("Risoluzione fallita"), "Risoluzione fallita"],
    ["a non-error value", { reason: "x" }, "Impossibile risolvere il ricorso"],
  ])("resolve failure with %s shows the message and keeps the dialog open", async (_label, failure, message) => {
    api.resolveRiordinoAppeal.mockRejectedValue(failure);
    const { onUpdated } = renderPanel([appeal({ id: "a-1" })]);

    fireEvent.click(screen.getByRole("button", { name: "Risolvi" }));
    fireEvent.click(screen.getByRole("button", { name: "Risolvi ricorso" }));

    expect(await screen.findByText(message)).toBeTruthy();
    expect(onUpdated).not.toHaveBeenCalled();
    expect(screen.getByText("Risolvere il ricorso selezionato?")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Risolvi ricorso" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("an onUpdated failure after resolve is reported and keeps the dialog open", async () => {
    const onUpdated = vi.fn(async () => {
      throw new Error("Refresh fallito");
    });
    renderPanel([appeal({ id: "a-1" })], onUpdated);

    fireEvent.click(screen.getByRole("button", { name: "Risolvi" }));
    fireEvent.click(screen.getByRole("button", { name: "Risolvi ricorso" }));

    expect(await screen.findByText("Refresh fallito")).toBeTruthy();
    expect(screen.getByText("Risolvere il ricorso selezionato?")).toBeTruthy();
  });

  test("a resolve failure is shown in the new appeal card and a create attempt clears it (R1074)", async () => {
    api.resolveRiordinoAppeal.mockRejectedValue(new Error("Risoluzione fallita"));
    const pending = deferred<RiordinoAppeal>();
    api.createRiordinoAppeal.mockReturnValue(pending.promise);
    renderPanel([appeal({ id: "a-1" })]);

    fireEvent.click(screen.getByRole("button", { name: "Risolvi" }));
    fireEvent.click(screen.getByRole("button", { name: "Risolvi ricorso" }));

    const message = await screen.findByText("Risoluzione fallita");
    expect(message.closest("article")).toBe(document.querySelector("article:nth-of-type(2)"));
    expect(message.className).toBe("text-sm text-red-600");
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    fillCreateForm({ appellant: "Mario", filedAt: "2026-05-01" });
    fireEvent.click(createButton());
    expect(screen.queryByText("Risoluzione fallita")).toBeNull();
    expect((screen.getByRole("button", { name: "Risolvi" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      pending.resolve(appeal({}));
      await pending.promise;
    });
    expect(createButton().disabled).toBe(true);
    expect(formInputs().appellant.value).toBe("");
  });
});
