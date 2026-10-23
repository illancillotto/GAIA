import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { RiordinoIssuePanel } from "@/components/riordino/issues/issue-panel";
import { ApiError } from "@/lib/api";
import type { RiordinoIssue, RiordinoIssueTypeConfig, RiordinoPhase, RiordinoStep } from "@/types/riordino";

const api = vi.hoisted(() => ({
  listRiordinoIssueTypes: vi.fn<typeof import("@/lib/riordino-api").listRiordinoIssueTypes>(),
  createRiordinoIssue: vi.fn<typeof import("@/lib/riordino-api").createRiordinoIssue>(),
  closeRiordinoIssue: vi.fn<typeof import("@/lib/riordino-api").closeRiordinoIssue>(),
}));

vi.mock("@/lib/riordino-api", () => ({
  listRiordinoIssueTypes: api.listRiordinoIssueTypes,
  createRiordinoIssue: api.createRiordinoIssue,
  closeRiordinoIssue: api.closeRiordinoIssue,
}));

const token = "r434-token";
const practiceId = "practice-r434";
const conflictMessage = "Dati modificati da un altro utente. Ricarica la pratica e riprova.";

function issueType(overrides: Partial<RiordinoIssueTypeConfig>): RiordinoIssueTypeConfig {
  return {
    id: "type-id",
    code: "code",
    label: "Label",
    category: "technical",
    default_severity: "low",
    description: null,
    is_active: true,
    sort_order: 1,
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T08:00:00Z",
    ...overrides,
  };
}

const issueTypes: RiordinoIssueTypeConfig[] = [
  issueType({ id: "t-off", code: "off", label: "Disattiva", category: "legal", default_severity: "high", is_active: false }),
  issueType({ id: "t-cat", code: "catastale", label: "Catastale", category: "cadastral_data", default_severity: "high" }),
  issueType({ id: "t-doc", code: "documentale", label: "Documentale", category: "document_gap", default_severity: "blocking" }),
];

function step(id: string, code: string, title: string): RiordinoStep {
  return { id, code, title } as RiordinoStep;
}

const phases: RiordinoPhase[] = [
  { id: "phase-1", phase_code: "fase_1", steps: [step("step-1", "S1", "Rilievo"), step("step-2", "S2", "Verifica")] } as RiordinoPhase,
  { id: "phase-2", phase_code: "fase_2", steps: [step("step-3", "S3", "Decreto")] } as RiordinoPhase,
];

function issue(overrides: Partial<RiordinoIssue>): RiordinoIssue {
  return {
    id: "issue-id",
    practice_id: practiceId,
    phase_id: null,
    step_id: null,
    type: "catastale",
    category: "cadastral_data",
    severity: "high",
    status: "open",
    title: "Issue",
    description: null,
    opened_by: 1,
    assigned_to: null,
    opened_at: "invalid-date",
    closed_at: null,
    resolution_notes: null,
    version: 1,
    ...overrides,
  } as RiordinoIssue;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function renderPanel(issues: RiordinoIssue[] = [], onUpdated = vi.fn(async () => undefined)) {
  render(<RiordinoIssuePanel token={token} practiceId={practiceId} phases={phases} issues={issues} onUpdated={onUpdated} />);
  return onUpdated;
}

function selects() {
  return screen.getAllByRole("combobox") as HTMLSelectElement[];
}

function categoryInput() {
  return document.querySelector("input[readonly]") as HTMLInputElement;
}

beforeEach(() => {
  api.listRiordinoIssueTypes.mockResolvedValue(issueTypes);
  api.createRiordinoIssue.mockResolvedValue(issue({}));
  api.closeRiordinoIssue.mockResolvedValue(issue({ status: "closed" }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RiordinoIssuePanel characterization (R434)", () => {
  test("renders the empty state and syncs the default type with the first active issue type", async () => {
    renderPanel();

    expect(screen.getByText("Issue e anomalie")).toBeInTheDocument();
    expect(screen.getByText("Nessuna issue")).toBeInTheDocument();
    expect(screen.getByText("Le anomalie aperte o chiuse compariranno qui.")).toBeInTheDocument();
    expect(api.listRiordinoIssueTypes).toHaveBeenCalledTimes(1);
    expect(api.listRiordinoIssueTypes).toHaveBeenCalledWith(token);

    await waitFor(() => expect(selects()[0].value).toBe("catastale"));
    const [typeSelect, severitySelect, phaseSelect, stepSelect] = selects();
    expect(Array.from(typeSelect.options).map((option) => [option.value, option.textContent])).toEqual([
      ["catastale", "Catastale"],
      ["documentale", "Documentale"],
    ]);
    expect(categoryInput().value).toBe("Cadastral Data");
    expect(categoryInput()).toHaveClass("form-control", "bg-gray-50", "text-gray-500");
    expect(severitySelect.value).toBe("high");
    expect(Array.from(severitySelect.options).map((option) => option.textContent)).toEqual(["Low", "Medium", "High", "Blocking"]);
    expect(Array.from(phaseSelect.options).map((option) => option.textContent)).toEqual(["Fase opzionale", "fase_1", "fase_2"]);
    expect(stepSelect).toBeDisabled();
    expect(Array.from(stepSelect.options).map((option) => option.textContent)).toEqual(["Step opzionale"]);
    expect(screen.getByRole("button", { name: "Crea issue" })).toBeDisabled();
  });

  test("keeps the initial defaults when no active issue type exists", async () => {
    api.listRiordinoIssueTypes.mockResolvedValue([issueTypes[0]]);
    renderPanel();

    await waitFor(() => expect(api.listRiordinoIssueTypes).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(selects()[0].options).toHaveLength(0);
    expect(categoryInput().value).toBe("Administrative");
    expect(selects()[1].value).toBe("medium");
  });

  test("keeps an already selected active type when the type list reloads", async () => {
    api.listRiordinoIssueTypes.mockResolvedValue([
      issueType({ id: "t-anom", code: "anomalia", label: "Anomalia", category: "operational", default_severity: "low" }),
      issueTypes[1],
    ]);
    renderPanel();

    await waitFor(() => expect(categoryInput().value).toBe("Operational"));
    expect(selects()[0].value).toBe("anomalia");
    expect(selects()[1].value).toBe("low");
  });

  test.each([
    ["409 conflict", new ApiError("conflict", undefined, 409), conflictMessage],
    ["api error", new ApiError("Tipologie non disponibili", undefined, 500), "Tipologie non disponibili"],
    ["non error", "boom", "Impossibile caricare le tipologie issue"],
  ])("shows the issue type loading error (%s)", async (_label, failure, message) => {
    api.listRiordinoIssueTypes.mockRejectedValue(failure);
    renderPanel();

    expect(await screen.findByText(message)).toHaveClass("text-sm", "text-red-600");
  });

  test("changing the type applies its category and default severity, overriding a manual severity", async () => {
    renderPanel();
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));

    fireEvent.change(selects()[1], { target: { value: "low" } });
    expect(selects()[1].value).toBe("low");

    fireEvent.change(selects()[0], { target: { value: "documentale" } });
    expect(selects()[0].value).toBe("documentale");
    expect(categoryInput().value).toBe("Document Gap");
    expect(selects()[1].value).toBe("blocking");

    fireEvent.change(selects()[1], { target: { value: "medium" } });
    expect(selects()[1].value).toBe("medium");
    expect(categoryInput().value).toBe("Document Gap");

    fireEvent.change(selects()[0], { target: { value: "catastale" } });
    expect(categoryInput().value).toBe("Cadastral Data");
    expect(selects()[1].value).toBe("high");
  });

  test("an unknown type value falls back to the first active type", async () => {
    renderPanel();
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));
    fireEvent.change(selects()[0], { target: { value: "documentale" } });
    fireEvent.change(selects()[1], { target: { value: "low" } });

    fireEvent.change(selects()[0], { target: { value: "missing" } });

    expect(selects()[0].value).toBe("catastale");
    expect(categoryInput().value).toBe("Cadastral Data");
    expect(selects()[1].value).toBe("high");
  });

  test("creates an issue with the full payload, resets the form and refreshes", async () => {
    const pending = deferred<undefined>();
    const onUpdated = renderPanel([], vi.fn(() => pending.promise));
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));

    fireEvent.change(screen.getByPlaceholderText("Titolo issue"), { target: { value: "Particella errata" } });
    fireEvent.change(selects()[0], { target: { value: "documentale" } });
    fireEvent.change(selects()[2], { target: { value: "phase-1" } });
    expect(selects()[3]).not.toBeDisabled();
    expect(Array.from(selects()[3].options).map((option) => option.textContent)).toEqual([
      "Step opzionale",
      "S1 · Rilievo",
      "S2 · Verifica",
    ]);
    fireEvent.change(selects()[3], { target: { value: "step-2" } });
    fireEvent.change(selects()[2], { target: { value: "phase-2" } });
    expect(selects()[3].value).toBe("");
    fireEvent.change(selects()[3], { target: { value: "step-3" } });
    fireEvent.change(screen.getByPlaceholderText("Descrizione"), { target: { value: "Dettaglio" } });

    fireEvent.click(screen.getByRole("button", { name: "Crea issue" }));

    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(api.createRiordinoIssue).toHaveBeenCalledWith(token, practiceId, {
      title: "Particella errata",
      type: "documentale",
      category: "document_gap",
      severity: "blocking",
      description: "Dettaglio",
      phase_id: "phase-2",
      step_id: "step-3",
    });
    expect(api.createRiordinoIssue.mock.invocationCallOrder[0]).toBeLessThan(onUpdated.mock.invocationCallOrder[0]);
    expect((screen.getByPlaceholderText("Titolo issue") as HTMLInputElement).value).toBe("");
    expect((screen.getByPlaceholderText("Descrizione") as HTMLTextAreaElement).value).toBe("");
    expect(selects()[2].value).toBe("");
    expect(selects()[3].value).toBe("");
    expect(selects()[0].value).toBe("documentale");
    expect(screen.getByRole("button", { name: "Crea issue" })).toBeDisabled();

    await act(async () => pending.resolve(undefined));
  });

  test("creates an issue with null optional fields and disables the action while busy", async () => {
    const pending = deferred<RiordinoIssue>();
    api.createRiordinoIssue.mockReturnValue(pending.promise);
    const onUpdated = renderPanel();
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));

    fireEvent.change(screen.getByPlaceholderText("Titolo issue"), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Crea issue" })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Titolo issue"), { target: { value: "Solo titolo" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea issue" }));

    expect(screen.getByRole("button", { name: "Crea issue" })).toBeDisabled();
    expect(api.createRiordinoIssue).toHaveBeenCalledWith(token, practiceId, {
      title: "Solo titolo",
      type: "catastale",
      category: "cadastral_data",
      severity: "high",
      description: null,
      phase_id: null,
      step_id: null,
    });
    await act(async () => pending.resolve(issue({})));
    expect(onUpdated).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Crea issue" })).toBeDisabled();
  });

  test.each([
    ["409 conflict", new ApiError("conflict", undefined, 409), conflictMessage],
    ["error", new Error("Titolo duplicato"), "Titolo duplicato"],
    ["non error", 42, "Impossibile creare l'issue"],
  ])("keeps the form and shows the create error (%s)", async (_label, failure, message) => {
    api.createRiordinoIssue.mockRejectedValue(failure);
    const onUpdated = renderPanel();
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));

    fireEvent.change(screen.getByPlaceholderText("Titolo issue"), { target: { value: "Da tenere" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea issue" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(onUpdated).not.toHaveBeenCalled();
    expect((screen.getByPlaceholderText("Titolo issue") as HTMLInputElement).value).toBe("Da tenere");
    expect(screen.getByRole("button", { name: "Crea issue" })).not.toBeDisabled();
  });

  test("renders open and closed issues with their details", async () => {
    renderPanel([
      issue({ id: "i-open", title: "Titolo aperta", description: "Confine incerto", status: "open", severity: "blocking" }),
      issue({ id: "i-closed", title: "Chiusa", status: "closed", resolution_notes: "Rettificata", type: "documentale", category: "document_gap" }),
      issue({ id: "i-bare", title: "Senza note", status: "closed" }),
    ]);
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));

    expect(screen.queryByText("Nessuna issue")).not.toBeInTheDocument();
    expect(screen.getByText("Titolo aperta")).toHaveClass("text-sm", "font-semibold", "text-gray-900");
    expect(screen.getByText("Confine incerto")).toBeInTheDocument();
    expect(screen.getAllByText("Cadastral Data • Catastale • aperta il invalid-date")).toHaveLength(2);
    expect(screen.getByText("Document Gap • Documentale • aperta il invalid-date")).toBeInTheDocument();
    expect(screen.getByText("Risoluzione: Rettificata")).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText("Note risoluzione")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Chiudi issue" })).toHaveLength(1);
    expect(screen.queryByText(/Risoluzione: $/)).not.toBeInTheDocument();
  });

  test("confirms closure with notes, keeps the dialog busy until refresh, then hides it", async () => {
    const pending = deferred<undefined>();
    const onUpdated = renderPanel([issue({ id: "i-1", title: "Da chiudere" })], vi.fn(() => pending.promise));
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));

    fireEvent.change(screen.getByPlaceholderText("Note risoluzione"), { target: { value: "Risolta in loco" } });
    expect((screen.getByPlaceholderText("Note risoluzione") as HTMLInputElement).value).toBe("Risolta in loco");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi issue" }));

    expect(screen.getByText("Chiudere l'issue selezionata?")).toBeInTheDocument();
    expect(screen.getByText("L'issue Da chiudere verrà chiusa con le note di risoluzione correnti.")).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "Chiudi issue" });
    fireEvent.click(buttons[buttons.length - 1]);

    expect(api.closeRiordinoIssue).toHaveBeenCalledWith(token, practiceId, "i-1", { resolution_notes: "Risolta in loco" });
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Attendere..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Annulla" })).toBeDisabled();
    expect(screen.getByText("Chiudere l'issue selezionata?")).toBeInTheDocument();

    await act(async () => pending.resolve(undefined));
    expect(screen.queryByText("Chiudere l'issue selezionata?")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chiudi issue" })).not.toBeDisabled();
  });

  test("closes with the default notes and cancel hides the dialog without calls", async () => {
    const onUpdated = renderPanel([issue({ id: "i-2", title: "Default" })]);
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));

    fireEvent.click(screen.getByRole("button", { name: "Chiudi issue" }));
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Chiudere l'issue selezionata?")).not.toBeInTheDocument();
    expect(api.closeRiordinoIssue).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi issue" }));
    const buttons = screen.getAllByRole("button", { name: "Chiudi issue" });
    fireEvent.click(buttons[buttons.length - 1]);

    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(api.closeRiordinoIssue).toHaveBeenCalledWith(token, practiceId, "i-2", { resolution_notes: "Chiusura issue da workspace" });
    expect(screen.queryByText("Chiudere l'issue selezionata?")).not.toBeInTheDocument();
  });

  test.each([
    ["409 conflict", new ApiError("conflict", undefined, 409), conflictMessage],
    ["error", new Error("Chiusura negata"), "Chiusura negata"],
    ["non error", null, "Impossibile chiudere l'issue"],
  ])("keeps the dialog open and shows the close error (%s)", async (_label, failure, message) => {
    api.closeRiordinoIssue.mockRejectedValue(failure);
    const onUpdated = renderPanel([issue({ id: "i-3", title: "Errore" })]);
    await waitFor(() => expect(selects()[0].value).toBe("catastale"));

    fireEvent.click(screen.getByRole("button", { name: "Chiudi issue" }));
    const buttons = screen.getAllByRole("button", { name: "Chiudi issue" });
    fireEvent.click(buttons[buttons.length - 1]);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(onUpdated).not.toHaveBeenCalled();
    expect(screen.getByText("Chiudere l'issue selezionata?")).toBeInTheDocument();
  });
});
