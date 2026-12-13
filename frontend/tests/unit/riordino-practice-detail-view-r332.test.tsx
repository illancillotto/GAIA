import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { RiordinoPracticeDetailView } from "@/components/riordino/practice-detail/practice-detail-view";
import { ApiError } from "@/lib/api";
import type { RiordinoPhase, RiordinoPracticeDetail, RiordinoStep } from "@/types/riordino";

const api = vi.hoisted(() => ({
  completeRiordinoPhase: vi.fn(),
  downloadRiordinoPracticeDossier: vi.fn(),
  downloadRiordinoPracticeSummary: vi.fn(),
  getRiordinoPractice: vi.fn(),
  listRiordinoAppeals: vi.fn(),
  listRiordinoDocuments: vi.fn(),
  listRiordinoEvents: vi.fn(),
  listRiordinoGisLinks: vi.fn(),
  listRiordinoIssues: vi.fn(),
  listRiordinoParcels: vi.fn(),
  startRiordinoPhase: vi.fn(),
}));

vi.mock("@/lib/riordino-api", () => ({
  completeRiordinoPhase: api.completeRiordinoPhase,
  downloadRiordinoPracticeDossier: api.downloadRiordinoPracticeDossier,
  downloadRiordinoPracticeSummary: api.downloadRiordinoPracticeSummary,
  getRiordinoPractice: api.getRiordinoPractice,
  listRiordinoAppeals: api.listRiordinoAppeals,
  listRiordinoDocuments: api.listRiordinoDocuments,
  listRiordinoEvents: api.listRiordinoEvents,
  listRiordinoGisLinks: api.listRiordinoGisLinks,
  listRiordinoIssues: api.listRiordinoIssues,
  listRiordinoParcels: api.listRiordinoParcels,
  startRiordinoPhase: api.startRiordinoPhase,
}));

type UpdatableProps = { onUpdated: () => void | Promise<void> };

vi.mock("@/components/riordino/documents/document-panel", () => ({
  RiordinoDocumentPanel: (props: { documents: unknown[] }) => <div>{`documents-panel:${props.documents.length}`}</div>,
}));
vi.mock("@/components/riordino/issues/issue-panel", () => ({
  RiordinoIssuePanel: (props: { issues: unknown[] }) => <div>{`issues-panel:${props.issues.length}`}</div>,
}));
vi.mock("@/components/riordino/appeals/appeal-panel", () => ({
  RiordinoAppealPanel: (props: { appeals: unknown[] }) => <div>{`appeals-panel:${props.appeals.length}`}</div>,
}));
vi.mock("@/components/riordino/gis/gis-panel", () => ({
  RiordinoGisPanel: (props: { links: unknown[]; parcels: unknown[] }) => (
    <div>{`gis-panel:${props.links.length}:${props.parcels.length}`}</div>
  ),
}));
vi.mock("@/components/riordino/timeline/timeline-panel", () => ({
  RiordinoTimelinePanel: (props: { events: unknown[] }) => <div>{`timeline-panel:${props.events.length}`}</div>,
}));
vi.mock("@/components/riordino/workflow/workflow-stepper", () => ({
  RiordinoWorkflowStepper: (props: { phase: RiordinoPhase }) => <div>{`stepper:${props.phase.id}`}</div>,
}));
vi.mock("@/components/riordino/workflow/step-card", () => ({
  RiordinoStepCard: (props: UpdatableProps & { step: RiordinoStep }) => (
    <button type="button" onClick={() => void props.onUpdated()}>
      {`step:${props.step.id}`}
    </button>
  ),
}));

const token = "r332-token";
const practiceId = "practice-r332";
const timestamp = "2026-10-22T08:00:00Z";
const day = 24 * 60 * 60 * 1000;

function stepFixture(overrides: Partial<RiordinoStep> = {}): RiordinoStep {
  return {
    id: "step-1",
    practice_id: practiceId,
    phase_id: "phase-1",
    template_id: null,
    code: "S1",
    title: "Step",
    sequence_no: 1,
    status: "todo",
    is_required: true,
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
    updated_at: timestamp,
    created_at: timestamp,
    checklist_items: [],
    documents: [],
    ...overrides,
  };
}

function phaseFixture(overrides: Partial<RiordinoPhase> = {}): RiordinoPhase {
  return {
    id: "phase-1",
    practice_id: practiceId,
    phase_code: "phase_1",
    status: "in_progress",
    started_at: timestamp,
    completed_at: null,
    approved_by: null,
    notes: null,
    updated_at: timestamp,
    created_at: timestamp,
    steps: [stepFixture()],
    ...overrides,
  };
}

function practiceFixture(overrides: Partial<RiordinoPracticeDetail> = {}): RiordinoPracticeDetail {
  return {
    id: practiceId,
    block_id: null,
    code: "RIO-R332",
    title: "Pratica R332",
    description: "Descrizione pratica",
    municipality: "Oristano",
    grid_code: "G1",
    lot_code: "L2",
    current_phase: "phase_1",
    status: "open",
    owner_user_id: 7,
    opened_at: timestamp,
    completed_at: null,
    archived_at: null,
    deleted_at: null,
    version: 1,
    created_by: 1,
    created_at: timestamp,
    updated_at: timestamp,
    phases: [phaseFixture()],
    issues_count: 2,
    appeals_count: 3,
    documents_count: 4,
    ...overrides,
  } as RiordinoPracticeDetail;
}

function mockWorkspace(practice: RiordinoPracticeDetail = practiceFixture()) {
  api.getRiordinoPractice.mockResolvedValue(practice);
  api.listRiordinoAppeals.mockResolvedValue([{ id: "a1" }]);
  api.listRiordinoIssues.mockResolvedValue([{ id: "i1" }, { id: "i2" }]);
  api.listRiordinoDocuments.mockResolvedValue({ items: [{ id: "d1" }, { id: "d2" }, { id: "d3" }] });
  api.listRiordinoEvents.mockResolvedValue([{ id: "e1" }]);
  api.listRiordinoGisLinks.mockResolvedValue([{ id: "g1" }, { id: "g2" }]);
  api.listRiordinoParcels.mockResolvedValue([{ id: "p1" }]);
}

function expectWorkspaceLoads(times: number) {
  for (const fn of [
    api.getRiordinoPractice,
    api.listRiordinoAppeals,
    api.listRiordinoIssues,
    api.listRiordinoDocuments,
    api.listRiordinoEvents,
    api.listRiordinoGisLinks,
    api.listRiordinoParcels,
  ]) {
    expect(fn).toHaveBeenCalledTimes(times);
    expect(fn).toHaveBeenLastCalledWith(token, practiceId);
  }
}

async function renderLoaded() {
  render(<RiordinoPracticeDetailView token={token} practiceId={practiceId} />);
  await screen.findByRole("heading", { name: "RIO-R332" });
  await waitFor(() => expectWorkspaceLoads(1));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const createObjectURL = vi.fn(() => "blob:r332");
const revokeObjectURL = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mockWorkspace();
  Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
  Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("RiordinoPracticeDetailView loading states", () => {
  test("shows the loading message, then the load error from an Error", async () => {
    api.getRiordinoPractice.mockRejectedValue(new Error("Pratica non trovata"));
    render(<RiordinoPracticeDetailView token={token} practiceId={practiceId} />);
    expect(screen.getByText("Caricamento pratica...")).toBeTruthy();
    expect(await screen.findByText("Pratica non trovata")).toBeTruthy();
    await waitFor(() => expectWorkspaceLoads(1));
  });

  test("falls back to the generic load error for non-Error rejections", async () => {
    api.listRiordinoParcels.mockRejectedValue("boom");
    render(<RiordinoPracticeDetailView token={token} practiceId={practiceId} />);
    expect(await screen.findByText("Errore nel caricamento pratica")).toBeTruthy();
    await waitFor(() => expectWorkspaceLoads(1));
  });

  test("keeps the loading message when the practice has no phases", async () => {
    mockWorkspace(practiceFixture({ phases: [] }));
    render(<RiordinoPracticeDetailView token={token} practiceId={practiceId} />);
    await waitFor(() => expectWorkspaceLoads(1));
    await waitFor(() => expect(api.getRiordinoPractice.mock.results[0]?.type).toBe("return"));
    expect(screen.getByText("Caricamento pratica...")).toBeTruthy();
    expect(screen.queryByRole("heading")).toBeNull();
  });
});

describe("RiordinoPracticeDetailView header and phase", () => {
  test("renders the practice summary, the matching phase and the default documents tab", async () => {
    await renderLoaded();
    expect(screen.getByText("Pratica R332")).toBeTruthy();
    expect(screen.getByText("Descrizione pratica")).toBeTruthy();
    expect(screen.getByText("Oristano • G1/L2")).toBeTruthy();
    expect(screen.getByText("4 doc • 2 issue • 3 ricorsi")).toBeTruthy();
    expect(screen.getByText("Utente #7")).toBeTruthy();
    expect(screen.getByText("Fase corrente: Phase 1")).toBeTruthy();
    expect(screen.getByText("stepper:phase-1")).toBeTruthy();
    expect(screen.getByText("step:step-1")).toBeTruthy();
    expect(screen.getByText("documents-panel:3")).toBeTruthy();
    expect(screen.queryByText("Scadenza imminente")).toBeNull();
    expect(screen.queryByText("Avvia fase")).toBeNull();
    expect(screen.getByRole("button", { name: "Completa fase" })).toBeTruthy();
    expect(screen.queryByText("Ultimo errore di refresh")).toBeNull();
  });

  test("falls back to the first phase, hides the description and shows no phase actions when completed", async () => {
    mockWorkspace(
      practiceFixture({
        description: null,
        current_phase: "missing",
        phases: [phaseFixture({ id: "phase-x", phase_code: "phase_2", status: "completed", steps: [] })],
      }),
    );
    await renderLoaded();
    expect(screen.queryByText("Descrizione pratica")).toBeNull();
    expect(screen.getByText("Fase corrente: Phase 2")).toBeTruthy();
    expect(screen.getByText("stepper:phase-x")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Avvia fase" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Completa fase" })).toBeNull();
  });

  test("flags an imminent deadline only for open steps due within seven days", async () => {
    const soon = new Date(Date.now() + day).toISOString();
    const far = new Date(Date.now() + 30 * day).toISOString();
    mockWorkspace(
      practiceFixture({
        phases: [
          phaseFixture({
            steps: [
              stepFixture({ id: "s-null" }),
              stepFixture({ id: "s-done", status: "done", due_at: soon }),
              stepFixture({ id: "s-skipped", status: "skipped", due_at: soon }),
              stepFixture({ id: "s-nan", due_at: "not-a-date" }),
              stepFixture({ id: "s-far", due_at: far }),
            ],
          }),
        ],
      }),
    );
    await renderLoaded();
    expect(screen.queryByText("Scadenza imminente")).toBeNull();
    cleanup();

    vi.clearAllMocks();
    mockWorkspace(practiceFixture({ phases: [phaseFixture({ steps: [stepFixture({ due_at: soon })] })] }));
    await renderLoaded();
    expect(screen.getByText("Scadenza imminente")).toBeTruthy();
  });

  test("shows the refresh error panel when a later refresh fails", async () => {
    await renderLoaded();
    api.listRiordinoEvents.mockRejectedValueOnce(new Error("Refresh KO"));
    fireEvent.click(screen.getByRole("button", { name: "step:step-1" }));
    expect(await screen.findByText("Ultimo errore di refresh")).toBeTruthy();
    expect(screen.getByText("Refresh KO")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "RIO-R332" })).toBeTruthy();
    await waitFor(() => expectWorkspaceLoads(2));
  });
});

describe("RiordinoPracticeDetailView tabs", () => {
  test("switches between the workspace panels", async () => {
    await renderLoaded();
    const documentsTab = screen.getByRole("button", { name: "Documenti" });
    expect(documentsTab.className).toBe("btn-primary");
    fireEvent.click(screen.getByRole("button", { name: "Issue" }));
    expect(screen.getByText("issues-panel:2")).toBeTruthy();
    expect(screen.queryByText("documents-panel:3")).toBeNull();
    expect(documentsTab.className).toBe("btn-secondary");
    fireEvent.click(screen.getByRole("button", { name: "Ricorsi" }));
    expect(screen.getByText("appeals-panel:1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "GIS" }));
    expect(screen.getByText("gis-panel:2:1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
    expect(screen.getByText("timeline-panel:1")).toBeTruthy();
    fireEvent.click(documentsTab);
    expect(screen.getByText("documents-panel:3")).toBeTruthy();
  });
});

describe("RiordinoPracticeDetailView phase actions", () => {
  test("starts a not started phase after confirmation and refreshes the workspace", async () => {
    mockWorkspace(practiceFixture({ phases: [phaseFixture({ status: "not_started" })] }));
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Avvia fase" }));
    expect(screen.getByText("Avviare Phase 1?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Avviare Phase 1?")).toBeNull();

    const pending = deferred<void>();
    api.startRiordinoPhase.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Avvia fase" }));
    const dialogButtons = screen.getAllByRole("button", { name: "Avvia fase" });
    fireEvent.click(dialogButtons[dialogButtons.length - 1]);
    expect(await screen.findByRole("button", { name: "Avvio..." })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Attendere..." })).toBeTruthy();
    expect(api.startRiordinoPhase).toHaveBeenCalledWith(token, practiceId, "phase-1");
    pending.resolve();
    await waitFor(() => expect(screen.queryByText("Avviare Phase 1?")).toBeNull());
    await waitFor(() => expectWorkspaceLoads(2));
    expect(screen.getByRole("button", { name: "Avvia fase" })).toBeTruthy();
  });

  test("completes the phase after confirmation", async () => {
    api.completeRiordinoPhase.mockResolvedValueOnce(undefined);
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Completa fase" }));
    expect(screen.getByText("Completare Phase 1?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Completare Phase 1?")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Completa fase" }));
    const dialogButtons = screen.getAllByRole("button", { name: "Completa fase" });
    fireEvent.click(dialogButtons[dialogButtons.length - 1]);
    await waitFor(() => expect(screen.queryByText("Completare Phase 1?")).toBeNull());
    expect(api.completeRiordinoPhase).toHaveBeenCalledWith(token, practiceId, "phase-1", {});
    await waitFor(() => expectWorkspaceLoads(2));
  });

  test("shows the concurrency notice on 409 and reloads the workspace on demand", async () => {
    await renderLoaded();
    const pending = deferred<void>();
    api.completeRiordinoPhase.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Completa fase" }));
    const dialogButtons = screen.getAllByRole("button", { name: "Completa fase" });
    fireEvent.click(dialogButtons[dialogButtons.length - 1]);
    expect(await screen.findByRole("button", { name: "Chiusura..." })).toBeTruthy();
    pending.reject(new ApiError("Conflict", undefined, 409));
    expect(await screen.findByText("Dati modificati da un altro utente. Ricarica la pratica e riprova.")).toBeTruthy();
    expect(screen.getByText("Dati modificati da un altro utente. Ricarica la pratica per riallineare il workspace.")).toBeTruthy();
    expect(screen.getByText("Completare Phase 1?")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Completa fase" })).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Ricarica pratica" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Ricarica pratica" })).toBeNull());
    await waitFor(() => expectWorkspaceLoads(2));
  });

  test("shows Error messages and fallbacks for failed phase actions", async () => {
    mockWorkspace(practiceFixture({ phases: [phaseFixture({ status: "not_started" })] }));
    await renderLoaded();
    api.startRiordinoPhase.mockRejectedValueOnce(new ApiError("Vincolo violato", undefined, 422));
    fireEvent.click(screen.getByRole("button", { name: "Avvia fase" }));
    let dialogButtons = screen.getAllByRole("button", { name: "Avvia fase" });
    fireEvent.click(dialogButtons[dialogButtons.length - 1]);
    expect(await screen.findByText("Vincolo violato")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ricarica pratica" })).toBeNull();

    api.startRiordinoPhase.mockRejectedValueOnce("boom");
    dialogButtons = screen.getAllByRole("button", { name: "Avvia fase" });
    fireEvent.click(dialogButtons[dialogButtons.length - 1]);
    expect(await screen.findByText("Impossibile avviare la fase")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));

    api.completeRiordinoPhase.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Completa fase" }));
    dialogButtons = screen.getAllByRole("button", { name: "Completa fase" });
    fireEvent.click(dialogButtons[dialogButtons.length - 1]);
    expect(await screen.findByText("Impossibile completare la fase")).toBeTruthy();
    expect(api.startRiordinoPhase).toHaveBeenCalledTimes(2);
    expect(api.completeRiordinoPhase).toHaveBeenCalledTimes(1);
    expectWorkspaceLoads(1);
  });
});

describe("RiordinoPracticeDetailView exports", () => {
  test.each([
    {
      label: "Esporta riepilogo CSV",
      busyLabel: "Export CSV...",
      download: api.downloadRiordinoPracticeSummary,
      other: api.downloadRiordinoPracticeDossier,
      filename: "rio-r332-summary.csv",
    },
    {
      label: "Esporta dossier ZIP",
      busyLabel: "Export ZIP...",
      download: api.downloadRiordinoPracticeDossier,
      other: api.downloadRiordinoPracticeSummary,
      filename: "rio-r332-dossier.zip",
    },
  ])("downloads $filename and revokes the object URL", async ({ label, busyLabel, download, other, filename }) => {
    const blob = new Blob(["x"]);
    const pending = deferred<Blob>();
    download.mockReturnValueOnce(pending.promise);
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(`${this.href}|${this.download}`);
    });
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: label }));
    const busyButton = await screen.findByRole("button", { name: busyLabel });
    expect((busyButton as HTMLButtonElement).disabled).toBe(true);
    const exportButtons = screen
      .getAllByRole("button")
      .filter((button) => button.textContent?.startsWith("Esporta") || button.textContent?.startsWith("Export"));
    expect(exportButtons.every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
    expect(download).toHaveBeenCalledWith(token, practiceId);
    expect(other).not.toHaveBeenCalled();

    pending.resolve(blob);
    await waitFor(() => expect(screen.getByRole("button", { name: label })).toBeTruthy());
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([`blob:r332|${filename}`]);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:r332"), { timeout: 2500 });
    expect(screen.queryByText(/Impossibile esportare/)).toBeNull();
  });

  test("shows export Error messages and fallbacks", async () => {
    await renderLoaded();
    api.downloadRiordinoPracticeSummary.mockRejectedValueOnce(new Error("CSV KO"));
    fireEvent.click(screen.getByRole("button", { name: "Esporta riepilogo CSV" }));
    expect(await screen.findByText("CSV KO")).toBeTruthy();

    api.downloadRiordinoPracticeSummary.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Esporta riepilogo CSV" }));
    expect(await screen.findByText("Impossibile esportare il riepilogo CSV")).toBeTruthy();
    expect(screen.queryByText("CSV KO")).toBeNull();

    api.downloadRiordinoPracticeDossier.mockRejectedValueOnce(new Error("ZIP KO"));
    fireEvent.click(screen.getByRole("button", { name: "Esporta dossier ZIP" }));
    expect(await screen.findByText("ZIP KO")).toBeTruthy();

    api.downloadRiordinoPracticeDossier.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Esporta dossier ZIP" }));
    expect(await screen.findByText("Impossibile esportare il dossier ZIP")).toBeTruthy();
    expect(createObjectURL).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Esporta dossier ZIP" })).toBeTruthy());
    expectWorkspaceLoads(1);
  });
});
