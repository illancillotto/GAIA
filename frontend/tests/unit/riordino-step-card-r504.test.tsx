import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { RiordinoStepCard } from "@/components/riordino/workflow/step-card";
import { ApiError } from "@/lib/api";
import type { RiordinoStep } from "@/types/riordino";

const api = vi.hoisted(() => ({
  advanceRiordinoStep: vi.fn<typeof import("@/lib/riordino-api").advanceRiordinoStep>(),
  skipRiordinoStep: vi.fn<typeof import("@/lib/riordino-api").skipRiordinoStep>(),
  reopenRiordinoStep: vi.fn<typeof import("@/lib/riordino-api").reopenRiordinoStep>(),
}));

vi.mock("@/lib/riordino-api", () => ({
  advanceRiordinoStep: api.advanceRiordinoStep,
  skipRiordinoStep: api.skipRiordinoStep,
  reopenRiordinoStep: api.reopenRiordinoStep,
}));

const token = "r504-token";
const practiceId = "practice-r504";
const conflictMessage = "Dati modificati da un altro utente. Ricarica la pratica e riprova.";

function makeStep(overrides: Partial<RiordinoStep> = {}): RiordinoStep {
  return {
    id: "step-r504",
    practice_id: practiceId,
    phase_id: "phase-1",
    template_id: null,
    code: "F1_RILIEVO",
    title: "Rilievo in campo",
    sequence_no: 1,
    status: "todo",
    is_required: false,
    branch: null,
    is_decision: false,
    outcome_code: null,
    outcome_notes: null,
    skip_reason: null,
    requires_document: false,
    owner_user_id: null,
    due_at: null,
    started_at: null,
    completed_at: null,
    version: 1,
    updated_at: "2026-10-01T08:00:00Z",
    created_at: "2026-10-01T08:00:00Z",
    checklist_items: [],
    documents: [],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function renderCard(step: RiordinoStep, onUpdated = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)) {
  const view = render(<RiordinoStepCard token={token} practiceId={practiceId} step={step} onUpdated={onUpdated} />);
  return { ...view, onUpdated };
}

function dialogConfirm(label: string) {
  const heading = screen.getByRole("heading", { level: 3 });
  const dialog = heading.parentElement as HTMLElement;
  return Array.from(dialog.querySelectorAll("button")).find((button) => button.textContent === label) as HTMLButtonElement;
}

beforeEach(() => {
  api.advanceRiordinoStep.mockReset();
  api.skipRiordinoStep.mockReset();
  api.reopenRiordinoStep.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("RiordinoStepCard R504", () => {
  test("renders the header, summary and checklist markers for a closed step without action panel", () => {
    const { container } = renderCard(
      makeStep({
        status: "skipped",
        branch: "ramo_ricorsi",
        is_required: true,
        requires_document: true,
        outcome_code: "non_conforme",
        outcome_notes: "Mancano firme",
        skip_reason: "Non applicabile",
        due_at: "not-a-date",
        documents: [{ id: "doc-1" } as RiordinoStep["documents"][number]],
        checklist_items: [
          { id: "c1", label: "Verbale firmato", is_checked: true, is_blocking: true },
          { id: "c2", label: "Planimetria", is_checked: false, is_blocking: true },
          { id: "c3", label: "Foto", is_checked: false, is_blocking: false },
        ] as RiordinoStep["checklist_items"],
      }),
    );

    expect(screen.getByText("F1_RILIEVO")).toBeTruthy();
    expect(screen.getByText("ramo Ramo Ricorsi")).toBeTruthy();
    expect(screen.getByText("obbligatorio")).toBeTruthy();
    expect(screen.getByText("doc richiesto")).toBeTruthy();
    expect(screen.getByText("Rilievo in campo")).toBeTruthy();
    expect(screen.getByText("Scadenza not-a-date • Avvio — • Chiusura —")).toBeTruthy();
    expect(screen.getByText("1 doc • 1/3 checklist")).toBeTruthy();
    expect(screen.getByText("Non Conforme")).toBeTruthy();
    expect(screen.getByText("Note esito: Mancano firme")).toBeTruthy();
    expect(screen.getByText("Motivo skip: Non applicabile")).toBeTruthy();
    expect(screen.getByText("Checklist")).toBeTruthy();
    const markers = Array.from(container.querySelectorAll("span.rounded-full.h-2\\.5")).map((node) => node.className);
    expect(markers).toEqual([
      "mt-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500",
      "mt-0.5 h-2.5 w-2.5 rounded-full bg-red-400",
      "mt-0.5 h-2.5 w-2.5 rounded-full bg-gray-300",
    ]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("hides optional header, summary and checklist sections when the data is empty", () => {
    const { container } = renderCard(makeStep({ status: "skipped" }));

    expect(screen.queryByText(/^ramo /)).toBeNull();
    expect(screen.queryByText("obbligatorio")).toBeNull();
    expect(screen.queryByText("doc richiesto")).toBeNull();
    expect(screen.queryByText(/Esito:/)).toBeNull();
    expect(screen.queryByText("Checklist")).toBeNull();
    expect(screen.getByText("0 doc • 0/0 checklist")).toBeTruthy();
    expect(container.querySelector("article")?.children).toHaveLength(2);
  });

  test("shows the summary when only notes or only a skip reason exist", () => {
    renderCard(makeStep({ status: "skipped", outcome_notes: "Solo note" }));
    expect(screen.getByText("Note esito: Solo note")).toBeTruthy();
    expect(screen.queryByText(/Esito:/)).toBeNull();
    cleanup();

    renderCard(makeStep({ status: "skipped", skip_reason: "Solo motivo" }));
    expect(screen.getByText("Motivo skip: Solo motivo")).toBeTruthy();
    expect(screen.queryByText(/Note esito:/)).toBeNull();
  });

  test("advances a decision step with the selected outcome, notes and fallback options", async () => {
    const pending = deferred<RiordinoStep>();
    const calls: string[] = [];
    const onUpdated = vi.fn(async () => {
      calls.push("onUpdated");
    });
    api.advanceRiordinoStep.mockImplementation(() => {
      calls.push("advance");
      return pending.promise;
    });
    renderCard(makeStep({ is_decision: true, code: "F1_OSSERVAZIONI", status: "in_progress" }), onUpdated);

    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => [option.value, option.textContent])).toEqual([
      ["", "Seleziona esito"],
      ["ricorsi_presenti", "Ricorsi Presenti"],
      ["nessun_ricorso", "Nessun Ricorso"],
    ]);
    fireEvent.change(select, { target: { value: "nessun_ricorso" } });
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "Nessuna osservazione" } });

    fireEvent.click(screen.getByRole("button", { name: "Completa step" }));
    expect(screen.getByText("Completare lo step F1_OSSERVAZIONI?")).toBeTruthy();
    expect(screen.getByText("L'azione registra l'esito operativo dello step e aggiorna il workflow della pratica.")).toBeTruthy();
    fireEvent.click(dialogConfirm("Completa step"));

    expect(api.advanceRiordinoStep).toHaveBeenCalledWith(token, practiceId, "step-r504", {
      outcome_code: "nessun_ricorso",
      outcome_notes: "Nessuna osservazione",
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Completamento..." })).toBeTruthy());
    expect((screen.getByRole("button", { name: "Completamento..." }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Attendere...")).toBeTruthy();

    pending.resolve(makeStep());
    await waitFor(() => expect(screen.queryByText("Completare lo step F1_OSSERVAZIONI?")).toBeNull());
    expect(calls).toEqual(["advance", "onUpdated"]);
    expect(screen.getByRole("button", { name: "Completa step" })).toBeTruthy();
  });

  test("uses default decision outcomes and preloaded values for unknown decision codes", () => {
    renderCard(makeStep({ is_decision: true, code: "X_CUSTOM", outcome_code: "conforme", outcome_notes: "Ok" }));
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.value)).toEqual(["", "conforme", "non_conforme"]);
    expect(select.value).toBe("conforme");
    expect((screen.getAllByRole("textbox")[0] as HTMLTextAreaElement).value).toBe("Ok");
  });

  test("advances a non-decision step without outcome payload and reports a 409 conflict", async () => {
    api.advanceRiordinoStep.mockRejectedValue(new ApiError("conflict", undefined, 409));
    const { onUpdated } = renderCard(makeStep());

    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Completa step" }));
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Completare lo step F1_RILIEVO?")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Completa step" }));
    fireEvent.click(dialogConfirm("Completa step"));

    expect(await screen.findByText(conflictMessage)).toBeTruthy();
    expect(api.advanceRiordinoStep).toHaveBeenCalledWith(token, practiceId, "step-r504", {
      outcome_code: undefined,
      outcome_notes: undefined,
    });
    expect(onUpdated).not.toHaveBeenCalled();
    expect(screen.getByText("Completare lo step F1_RILIEVO?")).toBeTruthy();
    expect((dialogConfirm("Completa step") as HTMLButtonElement).disabled).toBe(false);
  });

  test("reports non-409 api errors, plain errors and unknown failures with their messages or fallback", async () => {
    api.advanceRiordinoStep.mockRejectedValueOnce(new ApiError("Server giu", undefined, 500));
    renderCard(makeStep());
    fireEvent.click(screen.getByRole("button", { name: "Completa step" }));
    fireEvent.click(dialogConfirm("Completa step"));
    expect(await screen.findByText("Server giu")).toBeTruthy();

    api.advanceRiordinoStep.mockRejectedValueOnce("boom");
    fireEvent.click(dialogConfirm("Completa step"));
    expect(await screen.findByText("Impossibile completare lo step")).toBeTruthy();
  });

  test("skips a step only with a reason and handles cancel, failure and success", async () => {
    const order: string[] = [];
    const onUpdated = vi.fn(async () => {
      order.push("onUpdated");
    });
    renderCard(makeStep({ status: "in_progress" }), onUpdated);

    const skipButton = screen.getByRole("button", { name: "Salta step" }) as HTMLButtonElement;
    expect(skipButton.disabled).toBe(true);
    const reason = screen.getByPlaceholderText("Motivo skip manuale");
    fireEvent.change(reason, { target: { value: "   " } });
    expect(skipButton.disabled).toBe(true);
    fireEvent.change(reason, { target: { value: "Pratica duplicata" } });
    expect(skipButton.disabled).toBe(false);

    fireEvent.click(skipButton);
    expect(screen.getByText("Saltare lo step F1_RILIEVO?")).toBeTruthy();
    expect(
      screen.getByText("Lo step verrà marcato come saltato. Assicurati che il motivo inserito sia corretto e auditabile."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Saltare lo step F1_RILIEVO?")).toBeNull();

    api.skipRiordinoStep.mockRejectedValueOnce(new Error("Skip negato"));
    fireEvent.click(skipButton);
    fireEvent.click(dialogConfirm("Conferma skip"));
    expect(await screen.findByText("Skip negato")).toBeTruthy();

    api.skipRiordinoStep.mockRejectedValueOnce(42);
    fireEvent.click(dialogConfirm("Conferma skip"));
    expect(await screen.findByText("Impossibile saltare lo step")).toBeTruthy();

    const pending = deferred<RiordinoStep>();
    api.skipRiordinoStep.mockImplementationOnce(() => {
      order.push("skip");
      return pending.promise;
    });
    fireEvent.click(dialogConfirm("Conferma skip"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Skip..." })).toBeTruthy());
    expect(screen.queryByText("Impossibile saltare lo step")).toBeNull();
    pending.resolve(makeStep());
    await waitFor(() => expect(screen.queryByText("Saltare lo step F1_RILIEVO?")).toBeNull());

    expect(api.skipRiordinoStep).toHaveBeenLastCalledWith(token, practiceId, "step-r504", { skip_reason: "Pratica duplicata" });
    expect(order).toEqual(["skip", "onUpdated"]);
    expect(screen.getByRole("button", { name: "Salta step" })).toBeTruthy();
  });

  test("reopens a done step and surfaces reopen failures", async () => {
    const order: string[] = [];
    const onUpdated = vi.fn(async () => {
      order.push("onUpdated");
    });
    renderCard(makeStep({ status: "done", is_decision: true }), onUpdated);

    expect(screen.queryByRole("button", { name: "Completa step" })).toBeNull();
    expect(screen.queryByPlaceholderText("Motivo skip manuale")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Riapri step" }));
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Riaprire lo step F1_RILIEVO?")).toBeNull();

    api.reopenRiordinoStep.mockRejectedValueOnce(new ApiError("conflict", undefined, 409));
    fireEvent.click(screen.getByRole("button", { name: "Riapri step" }));
    expect(screen.getByText("Riaprire lo step F1_RILIEVO?")).toBeTruthy();
    expect(screen.getByText("Lo step tornerà in lavorazione e l'esito corrente verrà annullato.")).toBeTruthy();
    fireEvent.click(dialogConfirm("Riapri step"));
    expect(await screen.findByText(conflictMessage)).toBeTruthy();

    api.reopenRiordinoStep.mockRejectedValueOnce(null);
    fireEvent.click(dialogConfirm("Riapri step"));
    expect(await screen.findByText("Impossibile riaprire lo step")).toBeTruthy();

    const pending = deferred<RiordinoStep>();
    api.reopenRiordinoStep.mockImplementationOnce(() => {
      order.push("reopen");
      return pending.promise;
    });
    fireEvent.click(dialogConfirm("Riapri step"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Riapertura..." })).toBeTruthy());
    pending.resolve(makeStep());
    await waitFor(() => expect(screen.queryByText("Riaprire lo step F1_RILIEVO?")).toBeNull());

    expect(api.reopenRiordinoStep).toHaveBeenLastCalledWith(token, practiceId, "step-r504");
    expect(order).toEqual(["reopen", "onUpdated"]);
  });
});
