import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { RiordinoBlockDetailView } from "@/components/riordino/blocks/block-detail-view";
import type { CatAnagraficaMatch, GeoJSONFeature } from "@/types/catasto";
import type {
  RiordinoBlockCoordinatorSummary,
  RiordinoBlockDetail,
  RiordinoBlockParcelSnapshot,
  RiordinoBlockWizard,
} from "@/types/riordino";

const api = vi.hoisted(() => ({
  completeRiordinoBlockSisterVisura: vi.fn(),
  createRiordinoBlockPhase2Practice: vi.fn(),
  exportRiordinoBlockSummary: vi.fn(),
  getRiordinoBlock: vi.fn(),
  getRiordinoBlockCoordinatorSummary: vi.fn(),
  getRiordinoBlockWizard: vi.fn(),
  requestRiordinoBlockSisterVisura: vi.fn(),
  reviewRiordinoBlockParcel: vi.fn(),
  syncRiordinoBlockSisterVisura: vi.fn(),
  syncRiordinoBlockSisterVisure: vi.fn(),
  catastoGetParticellaGeojson: vi.fn(),
}));

vi.mock("@/lib/riordino-api", () => ({
  completeRiordinoBlockSisterVisura: api.completeRiordinoBlockSisterVisura,
  createRiordinoBlockPhase2Practice: api.createRiordinoBlockPhase2Practice,
  exportRiordinoBlockSummary: api.exportRiordinoBlockSummary,
  getRiordinoBlock: api.getRiordinoBlock,
  getRiordinoBlockCoordinatorSummary: api.getRiordinoBlockCoordinatorSummary,
  getRiordinoBlockWizard: api.getRiordinoBlockWizard,
  requestRiordinoBlockSisterVisura: api.requestRiordinoBlockSisterVisura,
  reviewRiordinoBlockParcel: api.reviewRiordinoBlockParcel,
  syncRiordinoBlockSisterVisura: api.syncRiordinoBlockSisterVisura,
  syncRiordinoBlockSisterVisure: api.syncRiordinoBlockSisterVisure,
}));
vi.mock("@/lib/api/catasto", () => ({ catastoGetParticellaGeojson: api.catastoGetParticellaGeojson }));
vi.mock("@/components/catasto/gis/ParticellaGisDialog", () => ({
  ParticellaGisDialog: (props: {
    open: boolean;
    match: CatAnagraficaMatch | null;
    geojson: GeoJSONFeature | null;
    centroid: { lon: number; lat: number } | null;
    onClose: () => void;
  }) =>
    props.open ? (
      <div data-testid="gis-dialog">
        <span>{`match:${props.match?.particella_id}:${props.match?.foglio}:${props.match?.particella}:${props.match?.note}`}</span>
        <span>{`centroid:${props.centroid ? `${props.centroid.lon},${props.centroid.lat}` : "none"}`}</span>
        <button type="button" onClick={props.onClose}>
          Chiudi GIS
        </button>
      </div>
    ) : null,
}));

const token = "r316-token";
const blockId = "block-r316";
const timestamp = "2026-10-22T08:00:00Z";

function snapshotFixture(overrides: Partial<RiordinoBlockParcelSnapshot> = {}): RiordinoBlockParcelSnapshot {
  return {
    id: "snap-1",
    block_id: blockId,
    ade_particella_id: "ade-1",
    national_cadastral_reference: "NCR-001",
    administrative_unit: null,
    codice_catastale: "A001",
    sezione_catastale: null,
    foglio: "12",
    particella: "34",
    label: null,
    cat_particella_id: "cat-1",
    cat_particella_match_status: "matched",
    cat_particella_match_reason: "exact",
    capacitas_payload_json: { match_status: "matched" },
    operator_review_status: "pending",
    operator_review_notes: null,
    reviewed_by: null,
    reviewed_at: null,
    sister_visura_status: "requested",
    sister_visura_request_id: null,
    sister_visura_document_ref: "DOC-1",
    sister_visura_error: "Errore precedente",
    sister_visura_requested_by: null,
    sister_visura_requested_at: null,
    sister_visura_completed_by: null,
    sister_visura_completed_at: null,
    created_at: timestamp,
    ...overrides,
  };
}

function blockFixture(overrides: Partial<RiordinoBlockDetail> = {}): RiordinoBlockDetail {
  return {
    id: blockId,
    code: "BLK-R316",
    title: "Blocco R316",
    description: "Descrizione R316",
    municipality: null,
    selection_type: "municipality",
    selection_json: {},
    status: "in_progress",
    coordinator_user_id: 7,
    created_by: 7,
    parcel_count: 2,
    mismatch_count: 1,
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    assignments: [
      { id: "a1", block_id: blockId, user_id: 11, assignment_role: "operator", is_active: true, assigned_by: 7, assigned_at: timestamp },
      { id: "a2", block_id: blockId, user_id: 12, assignment_role: "operator", is_active: false, assigned_by: 7, assigned_at: timestamp },
      { id: "a3", block_id: blockId, user_id: 7, assignment_role: "coordinator", is_active: true, assigned_by: 7, assigned_at: timestamp },
    ],
    parcel_snapshots: [
      snapshotFixture(),
      snapshotFixture({
        id: "snap-2",
        national_cadastral_reference: "NCR-002",
        foglio: null,
        particella: null,
        cat_particella_id: null,
        cat_particella_match_status: "unmatched",
        capacitas_payload_json: null,
        sister_visura_status: "not_requested",
        sister_visura_document_ref: null,
        sister_visura_error: null,
      }),
    ],
    events: [
      {
        id: "ev-1",
        practice_id: null,
        block_id: blockId,
        phase_id: null,
        step_id: null,
        event_type: "block_created",
        payload_json: null,
        created_by: 7,
        created_at: timestamp,
      },
    ],
    ...overrides,
  };
}

function wizardFixture(tasks: RiordinoBlockWizard["tasks"] | null = null): RiordinoBlockWizard {
  return {
    block_id: blockId,
    block_code: "BLK-R316",
    tasks: tasks ?? [
      { code: "t1", title: "Confronto AdE", status: "done", snapshot_id: null, phase: "phase_1", assignee_hint: "operatore", blocking_reason: null },
      { code: "t2", title: "Richiesta visura", status: "blocked", snapshot_id: null, phase: "phase_1", assignee_hint: "coordinatore", blocking_reason: "Manca foglio" },
    ],
  };
}

function summaryFixture(): RiordinoBlockCoordinatorSummary {
  return {
    block_id: blockId,
    block_code: "BLK-R316",
    coordinator_user_id: 7,
    parcel_count: 2,
    mismatch_count: 1,
    review_status_counts: { resolved: 3 },
    sister_status_counts: {},
    task_status_counts: { done: 5, blocked: 2 },
    operators: [
      { user_id: 11, assignment_role: "operator", is_active: true, reviewed_count: 4, sister_requested_count: 6, sister_completed_count: 2, last_activity_at: timestamp },
      { user_id: 13, assignment_role: "viewer", is_active: true, reviewed_count: 0, sister_requested_count: 0, sister_completed_count: 0, last_activity_at: null },
    ],
  };
}

function primeLoaders(): void {
  api.getRiordinoBlock.mockResolvedValue(blockFixture());
  api.getRiordinoBlockWizard.mockResolvedValue(wizardFixture());
  api.getRiordinoBlockCoordinatorSummary.mockResolvedValue(summaryFixture());
}

async function renderLoaded(): Promise<void> {
  render(<RiordinoBlockDetailView token={token} blockId={blockId} />);
  // Wait for all three independent loaders (block, wizard, coordinator summary).
  await screen.findByRole("heading", { name: "Blocco R316" });
  await screen.findByText("Richiesta visura");
  await screen.findByText("Task completati");
}

function parcelRow(reference: string): HTMLElement {
  return screen.getByText(reference).closest("div.grid") as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  primeLoaders();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("RiordinoBlockDetailView R316 characterization", () => {
  test("shows loading text and then Error load failures", async () => {
    api.getRiordinoBlock.mockRejectedValue(new Error("Blocco R316 non trovato"));
    render(<RiordinoBlockDetailView token={token} blockId={blockId} />);
    expect(screen.getByText("Caricamento blocco...")).toBeInTheDocument();
    expect(await screen.findByText("Blocco R316 non trovato")).toBeInTheDocument();
    expect(api.getRiordinoBlock).toHaveBeenCalledWith(token, blockId);
    expect(api.getRiordinoBlockWizard).toHaveBeenCalledWith(token, blockId);
    expect(api.getRiordinoBlockCoordinatorSummary).toHaveBeenCalledWith(token, blockId);
  });

  test("uses the load fallback for non-Error failures", async () => {
    api.getRiordinoBlockWizard.mockRejectedValue("boom");
    render(<RiordinoBlockDetailView token={token} blockId={blockId} />);
    expect(await screen.findByText("Errore nel caricamento blocco")).toBeInTheDocument();
  });

  test("renders header, coordination, wizard, parcels and audit", async () => {
    await renderLoaded();
    expect(screen.getByText("BLK-R316")).toBeInTheDocument();
    expect(screen.getByText("Descrizione R316")).toBeInTheDocument();
    expect(screen.getByText("#7")).toBeInTheDocument();
    const operatorsCard = screen.getByText("Operatori").parentElement as HTMLElement;
    expect(within(operatorsCard).getByText("1")).toBeInTheDocument();

    const doneCard = screen.getByText("Task completati").parentElement as HTMLElement;
    expect(within(doneCard).getByText("5")).toBeInTheDocument();
    const downloadedCard = screen.getByText("Visure scaricate").parentElement as HTMLElement;
    expect(within(downloadedCard).getByText("0")).toBeInTheDocument();
    const resolvedCard = screen.getByText("Revisioni risolte").parentElement as HTMLElement;
    expect(within(resolvedCard).getByText("3")).toBeInTheDocument();
    expect(screen.getByText("#11")).toBeInTheDocument();
    expect(screen.getByText("2/6")).toBeInTheDocument();
    expect(screen.getByText(new Date(timestamp).toLocaleString("it-IT"), { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();

    expect(screen.getByText("phase_1 · coordinatore")).toBeInTheDocument();
    expect(screen.getByText("Manca foglio")).toBeInTheDocument();
    expect(screen.queryByText("Nessun task disponibile.")).not.toBeInTheDocument();

    expect(screen.getByText("Fg.12 Part.34")).toBeInTheDocument();
    expect(screen.getByText("Fg.— Part.—")).toBeInTheDocument();
    const second = parcelRow("NCR-002");
    expect(within(second).getByRole("button", { name: "Mappa" })).toBeDisabled();
    expect(within(second).getByRole("button", { name: "Richiedi" })).toBeDisabled();
    expect(within(second).getByRole("button", { name: "Sync" })).toBeDisabled();
    expect(within(second).getByRole("button", { name: "Disall." })).toBeEnabled();
    const first = parcelRow("NCR-001");
    expect(within(first).getByRole("button", { name: "Risolvi" })).toBeEnabled();
    expect(within(first).getByRole("button", { name: "Mappa" })).toBeEnabled();

    expect(screen.getByText("block_created")).toBeInTheDocument();
    expect(screen.queryByTestId("gis-dialog")).not.toBeInTheDocument();
  });

  test("renders fallbacks for missing description, summary, tasks and events", async () => {
    api.getRiordinoBlock.mockResolvedValue(blockFixture({ description: null, events: [] }));
    api.getRiordinoBlockWizard.mockResolvedValue(wizardFixture([]));
    api.getRiordinoBlockCoordinatorSummary.mockRejectedValue(new Error("forbidden"));
    render(<RiordinoBlockDetailView token={token} blockId={blockId} />);
    expect(await screen.findByText("Nessun task disponibile.")).toBeInTheDocument();
    expect(screen.getByText("Blocco operativo per riordino fondiario catastale, generato da snapshot AdE.")).toBeInTheDocument();
    expect(screen.getByText("Vista coordinatore disponibile solo per admin e coordinatore assegnato.")).toBeInTheDocument();
    expect(screen.getByText("Nessun evento disponibile.")).toBeInTheDocument();
  });

  test("defaults missing coordinator counters to zero", async () => {
    api.getRiordinoBlockCoordinatorSummary.mockResolvedValue({
      ...summaryFixture(),
      review_status_counts: {},
      sister_status_counts: { downloaded: 9 },
      task_status_counts: {},
      operators: [],
    });
    await renderLoaded();
    for (const [label, value] of [
      ["Task completati", "0"],
      ["Task bloccati", "0"],
      ["Visure scaricate", "9"],
      ["Revisioni risolte", "0"],
    ]) {
      const card = screen.getByText(label).parentElement as HTMLElement;
      expect(within(card).getByText(value)).toBeInTheDocument();
    }
  });

  test("keeps defensive fallbacks for null wizard, coordinator and code payloads", async () => {
    // Out-of-contract payloads: fix the existing defensive fallbacks of the view.
    api.getRiordinoBlock.mockResolvedValue(blockFixture({ code: null, coordinator_user_id: null } as unknown as Partial<RiordinoBlockDetail>));
    api.getRiordinoBlockWizard.mockResolvedValue(null);
    const prompt = vi.spyOn(window, "prompt").mockReturnValueOnce("5").mockReturnValueOnce(null);
    api.createRiordinoBlockPhase2Practice.mockResolvedValueOnce({ code: "PR-NULL" });
    render(<RiordinoBlockDetailView token={token} blockId={blockId} />);
    await screen.findByRole("heading", { name: "Blocco R316" });
    await screen.findByText("Task completati");
    expect(screen.queryByText("Nessun task disponibile.")).not.toBeInTheDocument();
    expect(screen.queryByText("Confronto AdE")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crea Fase 2" }));
    expect(await screen.findByText("Pratica Fase 2 creata: PR-NULL")).toBeInTheDocument();
    expect(prompt).toHaveBeenNthCalledWith(1, "ID owner pratica Fase 2", "");
    expect(prompt).toHaveBeenNthCalledWith(2, "Titolo pratica Fase 2", "Fase 2 - blocco");
  });

  test("exports the CSV summary and reports Error and fallback failures", async () => {
    const createObjectURL = vi.fn(() => "blob:r316");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(window.URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(window.URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const blob = new Blob(["a;b"]);
    let resolveExport: (value: Blob) => void = () => undefined;
    api.exportRiordinoBlockSummary.mockReturnValueOnce(new Promise<Blob>((resolve) => (resolveExport = resolve)));
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    expect(await screen.findByRole("button", { name: "Export..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sync SISTER blocco" })).toBeDisabled();
    resolveExport(blob);
    expect(await screen.findByText("Export CSV generato.")).toBeInTheDocument();
    expect(api.exportRiordinoBlockSummary).toHaveBeenCalledWith(token, blockId);
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledTimes(1);
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe("blk-r316-particelle.csv");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:r316");

    api.exportRiordinoBlockSummary.mockRejectedValueOnce(new Error("Export KO"));
    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    expect(await screen.findByText("Export KO")).toBeInTheDocument();
    expect(screen.getByText("Export CSV generato.")).toBeInTheDocument();

    api.exportRiordinoBlockSummary.mockRejectedValueOnce(42);
    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    expect(await screen.findByText("Export blocco non riuscito")).toBeInTheDocument();
  });

  test("syncs SISTER for the block and reports failures", async () => {
    api.syncRiordinoBlockSisterVisure.mockResolvedValueOnce({ downloaded_count: 1, failed_count: 2, requested_count: 3, skipped_count: 4 });
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Sync SISTER blocco" }));
    expect(await screen.findByText("Sync SISTER: 1 scaricate, 2 fallite, 3 in corso, 4 saltate.")).toBeInTheDocument();
    expect(api.syncRiordinoBlockSisterVisure).toHaveBeenCalledWith(token, blockId);
    expect(api.getRiordinoBlock).toHaveBeenCalledTimes(2);

    api.syncRiordinoBlockSisterVisure.mockRejectedValueOnce(new Error("SISTER KO"));
    fireEvent.click(screen.getByRole("button", { name: "Sync SISTER blocco" }));
    expect(await screen.findByText("SISTER KO")).toBeInTheDocument();

    api.syncRiordinoBlockSisterVisure.mockRejectedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Sync SISTER blocco" }));
    expect(await screen.findByText("Sync SISTER blocco non riuscita")).toBeInTheDocument();
  });

  test("creates the phase 2 practice through prompts", async () => {
    const prompt = vi.spyOn(window, "prompt");
    await renderLoaded();

    prompt.mockReturnValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Crea Fase 2" }));
    expect(prompt).toHaveBeenCalledWith("ID owner pratica Fase 2", "7");
    expect(api.createRiordinoBlockPhase2Practice).not.toHaveBeenCalled();

    prompt.mockReturnValueOnce("abc");
    fireEvent.click(screen.getByRole("button", { name: "Crea Fase 2" }));
    expect(await screen.findByText("ID owner non valido.")).toBeInTheDocument();
    expect(api.createRiordinoBlockPhase2Practice).not.toHaveBeenCalled();

    prompt.mockReturnValueOnce("21").mockReturnValueOnce("");
    api.createRiordinoBlockPhase2Practice.mockResolvedValueOnce({ code: "PR-R316" });
    fireEvent.click(screen.getByRole("button", { name: "Crea Fase 2" }));
    expect(await screen.findByText("Pratica Fase 2 creata: PR-R316")).toBeInTheDocument();
    expect(prompt).toHaveBeenCalledWith("Titolo pratica Fase 2", "Fase 2 - BLK-R316");
    expect(api.createRiordinoBlockPhase2Practice).toHaveBeenCalledWith(token, blockId, { owner_user_id: 21, title: null });
    expect(screen.queryByText("ID owner non valido.")).not.toBeInTheDocument();

    prompt.mockReturnValueOnce("22").mockReturnValueOnce("Titolo R316");
    api.createRiordinoBlockPhase2Practice.mockRejectedValueOnce(new Error("Pratica KO"));
    fireEvent.click(screen.getByRole("button", { name: "Crea Fase 2" }));
    expect(await screen.findByText("Pratica KO")).toBeInTheDocument();
    expect(api.createRiordinoBlockPhase2Practice).toHaveBeenLastCalledWith(token, blockId, { owner_user_id: 22, title: "Titolo R316" });

    prompt.mockReturnValueOnce("23").mockReturnValueOnce(null);
    api.createRiordinoBlockPhase2Practice.mockRejectedValueOnce(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Crea Fase 2" }));
    expect(await screen.findByText("Creazione pratica Fase 2 non riuscita")).toBeInTheDocument();
  });

  test("reviews snapshots with the expected status and default notes", async () => {
    let resolveReview: () => void = () => undefined;
    api.reviewRiordinoBlockParcel.mockReturnValueOnce(new Promise<void>((resolve) => (resolveReview = resolve)));
    await renderLoaded();
    const first = parcelRow("NCR-001");
    fireEvent.click(within(first).getByRole("button", { name: "Allinea" }));
    await waitFor(() => expect(within(first).getByRole("button", { name: "Allinea" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Esporta CSV" })).toBeDisabled();
    resolveReview();
    await waitFor(() => expect(api.getRiordinoBlock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(parcelRow("NCR-001")).getByRole("button", { name: "Allinea" })).toBeEnabled());
    expect(api.reviewRiordinoBlockParcel).toHaveBeenCalledWith(token, blockId, "snap-1", {
      status: "aligned",
      notes: "Confronto AdE/Capacitas allineato",
    });

    api.reviewRiordinoBlockParcel.mockResolvedValueOnce(undefined);
    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Risolvi" }));
    await waitFor(() =>
      expect(api.reviewRiordinoBlockParcel).toHaveBeenLastCalledWith(token, blockId, "snap-1", {
        status: "resolved",
        notes: "Disallineamento risolto",
      }),
    );
    await waitFor(() => expect(api.getRiordinoBlock).toHaveBeenCalledTimes(3));

    api.reviewRiordinoBlockParcel.mockRejectedValueOnce("nope");
    await waitFor(() => expect(within(parcelRow("NCR-002")).getByRole("button", { name: "Disall." })).toBeEnabled());
    fireEvent.click(within(parcelRow("NCR-002")).getByRole("button", { name: "Disall." }));
    expect(await screen.findByText("Operazione non riuscita")).toBeInTheDocument();
    expect(api.reviewRiordinoBlockParcel).toHaveBeenLastCalledWith(token, blockId, "snap-2", {
      status: "mismatch",
      notes: "Disallineamento da verificare",
    });

    api.reviewRiordinoBlockParcel.mockRejectedValueOnce(new Error("Revisione KO"));
    fireEvent.click(within(parcelRow("NCR-002")).getByRole("button", { name: "Disall." }));
    expect(await screen.findByText("Revisione KO")).toBeInTheDocument();
  });

  test("runs SISTER visura actions and clears messages on success", async () => {
    const prompt = vi.spyOn(window, "prompt");
    api.syncRiordinoBlockSisterVisure.mockResolvedValueOnce({ downloaded_count: 0, failed_count: 0, requested_count: 0, skipped_count: 0 });
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Sync SISTER blocco" }));
    expect(await screen.findByText("Sync SISTER: 0 scaricate, 0 fallite, 0 in corso, 0 saltate.")).toBeInTheDocument();

    api.requestRiordinoBlockSisterVisura.mockResolvedValueOnce(undefined);
    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Richiedi" }));
    await waitFor(() => expect(screen.queryByText(/Sync SISTER: 0/)).not.toBeInTheDocument());
    expect(api.requestRiordinoBlockSisterVisura).toHaveBeenCalledWith(token, blockId, "snap-1", {
      notes: "Richiesta da workspace blocco riordino",
    });

    api.syncRiordinoBlockSisterVisura.mockResolvedValueOnce(undefined);
    await waitFor(() => expect(within(parcelRow("NCR-001")).getByRole("button", { name: "Sync" })).toBeEnabled());
    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Sync" }));
    await waitFor(() => expect(api.syncRiordinoBlockSisterVisura).toHaveBeenCalledWith(token, blockId, "snap-1"));
    await waitFor(() => expect(within(parcelRow("NCR-001")).getByRole("button", { name: "Scaricata" })).toBeEnabled());

    prompt.mockReturnValueOnce(null);
    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Scaricata" }));
    expect(prompt).toHaveBeenLastCalledWith("Riferimento documento visura scaricata", "DOC-1");
    prompt.mockReturnValueOnce("");
    fireEvent.click(within(parcelRow("NCR-002")).getByRole("button", { name: "Scaricata" }));
    expect(prompt).toHaveBeenLastCalledWith("Riferimento documento visura scaricata", "");
    expect(api.completeRiordinoBlockSisterVisura).not.toHaveBeenCalled();

    api.completeRiordinoBlockSisterVisura.mockResolvedValueOnce(undefined);
    prompt.mockReturnValueOnce("DOC-NEW");
    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Scaricata" }));
    await waitFor(() =>
      expect(api.completeRiordinoBlockSisterVisura).toHaveBeenLastCalledWith(token, blockId, "snap-1", {
        status: "downloaded",
        document_ref: "DOC-NEW",
      }),
    );
    await waitFor(() => expect(within(parcelRow("NCR-001")).getByRole("button", { name: "Fallita" })).toBeEnabled());

    prompt.mockReturnValueOnce(null);
    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Fallita" }));
    expect(prompt).toHaveBeenLastCalledWith("Motivo fallimento visura Sister", "Errore precedente");
    expect(api.completeRiordinoBlockSisterVisura).toHaveBeenCalledTimes(1);

    api.completeRiordinoBlockSisterVisura.mockResolvedValueOnce(undefined);
    prompt.mockReturnValueOnce("Timeout");
    fireEvent.click(within(parcelRow("NCR-002")).getByRole("button", { name: "Fallita" }));
    expect(prompt).toHaveBeenLastCalledWith("Motivo fallimento visura Sister", "Errore SISTER");
    await waitFor(() =>
      expect(api.completeRiordinoBlockSisterVisura).toHaveBeenLastCalledWith(token, blockId, "snap-2", {
        status: "failed",
        error_message: "Timeout",
      }),
    );
    await waitFor(() => expect(api.getRiordinoBlock).toHaveBeenCalledTimes(6));
  });

  test("opens the GIS dialog, closes it and reports geometry failures", async () => {
    api.getRiordinoBlock.mockResolvedValue(
      blockFixture({
        parcel_snapshots: [
          snapshotFixture(),
          snapshotFixture({ id: "snap-3", national_cadastral_reference: "NCR-003", foglio: null, cat_particella_id: "cat-3" }),
        ],
      }),
    );
    api.catastoGetParticellaGeojson
      .mockResolvedValueOnce({ type: "Feature", geometry: null, properties: { centroid_lon: 9.1, centroid_lat: 39.2 } })
      .mockResolvedValueOnce({ type: "Feature", geometry: null, properties: { centroid_lon: "9.1", centroid_lat: 39.2 } })
      .mockRejectedValueOnce(new Error("GIS KO"))
      .mockRejectedValueOnce({});
    await renderLoaded();

    fireEvent.click(within(parcelRow("NCR-003")).getByRole("button", { name: "Mappa" }));
    expect(api.catastoGetParticellaGeojson).not.toHaveBeenCalled();

    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Mappa" }));
    expect(await screen.findByText("match:cat-1:12:34:exact")).toBeInTheDocument();
    expect(screen.getByText("centroid:9.1,39.2")).toBeInTheDocument();
    expect(api.catastoGetParticellaGeojson).toHaveBeenCalledWith(token, "cat-1");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi GIS" }));
    expect(screen.queryByTestId("gis-dialog")).not.toBeInTheDocument();

    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Mappa" }));
    expect(await screen.findByText("centroid:none")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi GIS" }));

    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Mappa" }));
    expect(await screen.findByText("GIS KO")).toBeInTheDocument();
    fireEvent.click(within(parcelRow("NCR-001")).getByRole("button", { name: "Mappa" }));
    expect(await screen.findByText("Geometria GIS non caricabile")).toBeInTheDocument();
    expect(screen.queryByTestId("gis-dialog")).not.toBeInTheDocument();
  });

  test("reloads when the block id changes", async () => {
    const view = render(<RiordinoBlockDetailView token={token} blockId={blockId} />);
    await screen.findByRole("heading", { name: "Blocco R316" });
    await screen.findByText("Richiesta visura");
    await screen.findByText("Task completati");
    view.rerender(<RiordinoBlockDetailView token={token} blockId="block-r316-b" />);
    await waitFor(() => expect(api.getRiordinoBlock).toHaveBeenLastCalledWith(token, "block-r316-b"));
    await waitFor(() => expect(api.getRiordinoBlockWizard).toHaveBeenLastCalledWith(token, "block-r316-b"));
    await waitFor(() => expect(api.getRiordinoBlockCoordinatorSummary).toHaveBeenLastCalledWith(token, "block-r316-b"));
  });
});
