import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";

import {
  ElaborazioneArchiveWorkspace,
  ElaborazioneArchiveWorkspaceContent,
} from "@/components/elaborazioni/archive-workspace";
import type { CatastoDocument, ElaborazioneBatch, ElaborazioneBatchDetail } from "@/types/api";

type VisuraRequest = ElaborazioneBatchDetail["requests"][number];

const apiMocks = vi.hoisted(() => ({
  cancelElaborazioneBatch: vi.fn(),
  downloadCatastoDocumentBlob: vi.fn(),
  downloadElaborazioneRequestArtifactsBlob: vi.fn(),
  downloadSelectedCatastoDocumentsZipBlob: vi.fn(),
  fetchElaborazioneRequestArtifactPreviewBlob: vi.fn(),
  getElaborazioneBatch: vi.fn(),
  getElaborazioneBatches: vi.fn(),
  getCatastoComuni: vi.fn(),
  retryFailedElaborazioneBatch: vi.fn(),
  searchCatastoDocuments: vi.fn(),
}));
const authMocks = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/lib/auth", () => authMocks);
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title, breadcrumb }: { children: ReactNode; title: string; breadcrumb: string }) => (
    <main data-testid="protected-page" data-breadcrumb={breadcrumb}>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({
  ElaborazioneWorkspaceModal: ({
    open,
    href,
    title,
    description,
    onClose,
  }: {
    open: boolean;
    href: string | null;
    title: string;
    description?: string | null;
    onClose: () => void;
  }) =>
    open ? (
      <div data-testid="workspace-modal" data-href={href ?? ""}>
        <p>{title}</p>
        <p>{description}</p>
        <button onClick={onClose} type="button">
          Chiudi workspace
        </button>
      </div>
    ) : (
      <div data-testid="workspace-modal-closed" data-href={href ?? ""} data-title={title} />
    ),
}));

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void };

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function batch(overrides: Partial<ElaborazioneBatch> = {}): ElaborazioneBatch {
  return {
    id: "b1",
    user_id: 1,
    name: "Lotto 1",
    status: "completed",
    total_items: 1,
    completed_items: 1,
    failed_items: 0,
    skipped_items: 0,
    not_found_items: 0,
    source_filename: null,
    current_operation: "Elaborazione",
    report_json_path: null,
    report_md_path: null,
    created_at: "2026-01-02T10:00:00Z",
    started_at: null,
    completed_at: null,
    ...overrides,
  };
}

function visuraRequest(overrides: Partial<VisuraRequest> = {}): VisuraRequest {
  return {
    id: "r1",
    batch_id: "b1",
    user_id: 1,
    row_index: 0,
    search_mode: "immobile",
    comune: "Oristano",
    comune_codice: null,
    catasto: "Terreni",
    sezione: null,
    foglio: "5",
    particella: "120",
    subalterno: null,
    tipo_visura: "Sintetica",
    subject_kind: null,
    subject_id: null,
    request_type: null,
    intestazione: null,
    status: "pending",
    current_operation: null,
    error_message: null,
    attempts: 0,
    sister_credential_id: null,
    sister_remote_request_id: null,
    sister_remote_state: null,
    retry_not_before: null,
    last_error_code: null,
    captcha_image_path: null,
    captcha_requested_at: null,
    captcha_expires_at: null,
    captcha_skip_requested: false,
    artifact_dir: null,
    document_id: null,
    created_at: "2026-01-02T10:00:00Z",
    processed_at: null,
    ...overrides,
  } as VisuraRequest;
}

function detail(base: ElaborazioneBatch, requests: VisuraRequest[]): ElaborazioneBatchDetail {
  return { ...base, requests };
}

function documentItem(overrides: Partial<CatastoDocument> = {}): CatastoDocument {
  return {
    id: "d1",
    user_id: 1,
    request_id: null,
    batch_id: null,
    search_mode: "immobile",
    comune: "Cabras",
    foglio: "7",
    particella: "33",
    subalterno: null,
    catasto: "Fabbricati",
    tipo_visura: "Storica",
    subject_kind: null,
    subject_id: null,
    request_type: null,
    intestazione: null,
    filename: "visura-d1.pdf",
    file_size: null,
    codice_fiscale: null,
    created_at: "2026-01-03T10:00:00Z",
    ...overrides,
  };
}

const createObjectURL = vi.fn();
const revokeObjectURL = vi.fn();

function setDetails(map: Record<string, ElaborazioneBatchDetail | Error>): void {
  apiMocks.getElaborazioneBatch.mockImplementation((_token: string, batchId: string) => {
    const value = map[batchId] ?? new Error(`missing detail ${batchId}`);
    return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  });
}

// triggerDownload revokes its object URL with a real 1s window.setTimeout. Left pending, that callback
// fires during a later test and hits the shared revokeObjectURL mock (e.g. a spurious "blob:size-3"),
// so every 1s timer started by the test is cancelled when the test finishes.
function spyOnDownloadRevokeTimers() {
  const originalSetTimeout = window.setTimeout;
  const revokeTimerIds: number[] = [];
  const spy = vi.spyOn(window, "setTimeout").mockImplementation(((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
    const id = originalSetTimeout.call(window, handler, timeout, ...args);
    if (timeout === 1000) revokeTimerIds.push(id);
    return id;
  }) as typeof window.setTimeout);
  onTestFinished(() => revokeTimerIds.forEach((id) => window.clearTimeout(id)));
  return spy;
}

function rowFor(name: string): HTMLElement {
  return screen.getByText(name, { selector: "td" }).closest("tr") as HTMLElement;
}

function heroNotice(): HTMLElement {
  return screen.getByText(/Errore archivio|Vista unificata|Archivio batch/, { selector: "p" }).parentElement as HTMLElement;
}

beforeEach(() => {
  createObjectURL.mockImplementation((blob: Blob) => `blob:size-${blob.size}`);
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  authMocks.getStoredAccessToken.mockReturnValue("token");
  apiMocks.getElaborazioneBatches.mockResolvedValue([]);
  apiMocks.searchCatastoDocuments.mockResolvedValue([]);
  apiMocks.getCatastoComuni.mockResolvedValue([]);
  setDetails({});
  apiMocks.fetchElaborazioneRequestArtifactPreviewBlob.mockReturnValue(new Promise(() => undefined));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.values(apiMocks).forEach((mock) => mock.mockReset());
  authMocks.getStoredAccessToken.mockReset();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
});

describe("ElaborazioneArchiveWorkspace hero and view selector", () => {
  test("standalone documents view renders inside the protected page with the unified notice", async () => {
    render(<ElaborazioneArchiveWorkspace initialView="documents" />);

    const page = screen.getByTestId("protected-page");
    expect(page).toHaveAttribute("data-breadcrumb", "Elaborazioni / Batch");
    expect(within(page).getByRole("heading", { name: "Elaborazioni" })).toBeInTheDocument();
    expect(screen.getByText("Monitor operativo delle elaborazioni e accesso ai documenti prodotti.")).toBeInTheDocument();
    expect(
      screen.getByText("La vista batch è il punto d'accesso canonico al runtime. I documenti restano consultabili nel dominio catasto."),
    ).toBeInTheDocument();
    expect(screen.getByText("Vista unificata")).toBeInTheDocument();
    expect(screen.getByText("Usa Batch per monitorare lotti e retry; usa Documenti per ricerca, ZIP e apertura viewer.")).toBeInTheDocument();
    expect(screen.getByText("Selezione ZIP")).toBeInTheDocument();
    expect(screen.getByText("Scegli la vista di consultazione")).toBeInTheDocument();
    await waitFor(() => expect(apiMocks.searchCatastoDocuments).toHaveBeenCalledTimes(1));
    expect(apiMocks.getElaborazioneBatches).toHaveBeenCalledWith("token");
    expect(apiMocks.getCatastoComuni).toHaveBeenCalledWith("token");
    expect(screen.getByTestId("workspace-modal-closed")).toHaveAttribute("data-title", "Workspace");

    fireEvent.click(screen.getByRole("button", { name: /^Documenti/ }));
    expect(screen.queryByTestId("workspace-modal")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Batch/ }));
    const modal = screen.getByTestId("workspace-modal");
    expect(modal).toHaveAttribute("data-href", "/elaborazioni/batches");
    expect(within(modal).getByText("Archivio batch")).toBeInTheDocument();
    expect(within(modal).getByText("Vista batch aperta in modale per evitare navigazioni fuori dal workspace corrente.")).toBeInTheDocument();

    fireEvent.click(within(modal).getByRole("button", { name: "Chiudi workspace" }));
    expect(screen.queryByTestId("workspace-modal")).not.toBeInTheDocument();
  });

  test("embedded batches view keeps the selector and opens the documents archive in the modal", async () => {
    const { container } = render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);

    expect(screen.queryByTestId("protected-page")).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass("space-y-6");
    expect(screen.getByText("Batch e documenti in un'unica vista.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Nessun batch presente")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^Batch/ }));
    expect(screen.queryByTestId("workspace-modal")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Documenti/ }));
    const modal = screen.getByTestId("workspace-modal");
    expect(modal).toHaveAttribute("data-href", "/catasto/archive?view=documents");
    expect(within(modal).getByText("Archivio documenti")).toBeInTheDocument();
    expect(
      within(modal).getByText("Vista documentale aperta in modale per mantenere il contesto dell'archivio elaborazioni."),
    ).toBeInTheDocument();
  });

  test.each([
    { view: "documents" as const, active: /^Documenti/, inactive: /^Batch/ },
    { view: "batches" as const, active: /^Batch/, inactive: /^Documenti/ },
  ])("view selector highlights the active $view option card and its icon", async ({ view, active, inactive }) => {
    render(<ElaborazioneArchiveWorkspaceContent initialView={view} embedded />);
    await waitFor(() => expect(apiMocks.getElaborazioneBatches).toHaveBeenCalledTimes(1));

    const activeButton = screen.getByRole("button", { name: active });
    const inactiveButton = screen.getByRole("button", { name: inactive });
    expect(activeButton).toHaveAttribute("type", "button");
    expect(activeButton).toHaveClass("rounded-[24px]", "border-[#1D4E35]", "bg-[#eef6f0]", "shadow-sm");
    expect(activeButton).not.toHaveClass("border-gray-200");
    expect(inactiveButton).toHaveClass("rounded-[24px]", "border-gray-200", "bg-white", "hover:border-gray-300");
    expect(inactiveButton).not.toHaveClass("border-[#1D4E35]");
    expect(activeButton.querySelector(".rounded-2xl")).toHaveClass("bg-[#1D4E35]", "text-white");
    expect(inactiveButton.querySelector(".rounded-2xl")).toHaveClass("bg-gray-100", "text-gray-700");
    expect(activeButton.querySelector(".rounded-2xl svg")).toHaveClass("h-5", "w-5");
    expect(inactiveButton.querySelector(".rounded-2xl svg")).toHaveClass("h-5", "w-5");
    expect(screen.getByText("Ricerca PDF, selezione multipla, ZIP e viewer inline.")).toHaveClass("mt-1", "text-sm", "leading-6", "text-gray-600");
    expect(screen.getByText("Monitoraggio lotti, retry, annullamento e accesso al dettaglio.")).toBeInTheDocument();
  });

  test("isolated batch view shows batch-only copy and stats tones for embedded and standalone layouts", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([
      batch({ id: "b-ok", name: "Ok", status: "completed" }),
      batch({ id: "b-run", name: "Run", status: "processing" }),
      batch({ id: "b-ko", name: "Ko", status: "failed", failed_items: 2 }),
    ]);
    setDetails({});
    const { unmount } = render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded isolatedView />);

    expect(screen.getAllByText("Archivio")).toHaveLength(2);
    expect(screen.getByText("Monitor batch, retry e dettaglio.")).toBeInTheDocument();
    expect(screen.getByText("Archivio batch")).toBeInTheDocument();
    expect(screen.getByText("Questa vista e concentrata solo sui batch del runtime, senza elementi documentali.")).toBeInTheDocument();
    expect(screen.queryByText("Scegli la vista di consultazione")).not.toBeInTheDocument();
    expect(screen.queryByText("Selezione ZIP")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("1 in lavorazione · 1 con errori")).toBeInTheDocument());
    expect(screen.getByText("Falliti")).toBeInTheDocument();
    unmount();

    apiMocks.getElaborazioneBatches.mockResolvedValue([]);
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" isolatedView />);
    expect(
      screen.getByText(
        "Archivio operativo dedicato ai lotti del runtime elaborazioni: monitoraggio, retry, annullamento e accesso al dettaglio.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("protected-page")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("0 in lavorazione · 0 con errori")).toBeInTheDocument());
  });

  test("without a stored token nothing is fetched and actions stay inert", async () => {
    authMocks.getStoredAccessToken.mockReturnValue(null);
    render(<ElaborazioneArchiveWorkspaceContent initialView="documents" embedded />);

    fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
    await act(async () => undefined);

    expect(apiMocks.getElaborazioneBatches).not.toHaveBeenCalled();
    expect(apiMocks.searchCatastoDocuments).not.toHaveBeenCalled();
    expect(apiMocks.getCatastoComuni).not.toHaveBeenCalled();
    expect(screen.getByText("Nessun documento trovato")).toBeInTheDocument();
  });
});

describe("ElaborazioneArchiveWorkspace batch table", () => {
  test("renders rows, fallbacks and opens the batch detail modal", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([
      batch({ id: "b-anon", name: null, current_operation: null, status: "processing", failed_items: 1 }),
      batch({ id: "b-multi", name: "Multi" }),
      batch({ id: "b-err", name: "Senza dettaglio" }),
    ]);
    setDetails({
      "b-anon": detail(batch({ id: "b-anon", name: null }), [visuraRequest({ id: "r-anon", status: "processing" })]),
      "b-multi": detail(batch({ id: "b-multi" }), [visuraRequest({ id: "m1" }), visuraRequest({ id: "m2" })]),
      "b-err": new Error("detail unavailable"),
    });
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);

    await waitFor(() => expect(apiMocks.getElaborazioneBatch).toHaveBeenCalledTimes(3));
    const anonRow = rowFor("b-anon");
    expect(within(anonRow).getByText("—")).toBeInTheDocument();
    expect(within(anonRow).getByRole("button", { name: "Riprova fallite" })).toBeDisabled();
    expect(within(anonRow).queryByRole("button", { name: "Scarica PDF" })).not.toBeInTheDocument();
    expect(within(rowFor("Multi")).queryByRole("button", { name: /artifact|PDF/ })).not.toBeInTheDocument();
    expect(within(rowFor("Senza dettaglio")).getByRole("button", { name: "Annulla" })).toBeDisabled();

    fireEvent.click(within(anonRow).getByRole("button", { name: "Apri" }));
    const modal = screen.getByTestId("workspace-modal");
    expect(modal).toHaveAttribute("data-href", "/elaborazioni/batches/b-anon");
    expect(within(modal).getByText("b-anon")).toBeInTheDocument();
    expect(within(modal).getByText("Dettaglio batch aperto in modale per restare nell'archivio.")).toBeInTheDocument();
  });

  test("retry and cancel refresh the batches and expose busy labels", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto", status: "failed", failed_items: 1 })]);
    setDetails({ b1: detail(batch(), [visuraRequest({ id: "r1" }), visuraRequest({ id: "r2" })]) });
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(apiMocks.getElaborazioneBatch).toHaveBeenCalledTimes(1));

    const retry = deferred<void>();
    apiMocks.retryFailedElaborazioneBatch.mockReturnValue(retry.promise);
    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Riprova fallite" }));
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Retry..." })).toBeDisabled();
    await act(async () => retry.resolve());
    await waitFor(() => expect(apiMocks.getElaborazioneBatches).toHaveBeenCalledTimes(2));
    expect(apiMocks.retryFailedElaborazioneBatch).toHaveBeenCalledWith("token", "b1");
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Riprova fallite" })).toBeEnabled();

    const cancel = deferred<void>();
    apiMocks.cancelElaborazioneBatch.mockReturnValue(cancel.promise);
    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Annulla" }));
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Annullamento..." })).toBeDisabled();
    await act(async () => cancel.resolve());
    await waitFor(() => expect(apiMocks.getElaborazioneBatches).toHaveBeenCalledTimes(3));
    expect(apiMocks.cancelElaborazioneBatch).toHaveBeenCalledWith("token", "b1");
    expect(apiMocks.getElaborazioneBatch).toHaveBeenCalledTimes(1);
  });

  test("batch handlers do nothing when the token disappears", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto", status: "failed", failed_items: 1 })]);
    setDetails({ b1: detail(batch(), [visuraRequest({ id: "r1", artifact_dir: "/a", document_id: "doc-1", status: "completed" })]) });
    apiMocks.fetchElaborazioneRequestArtifactPreviewBlob.mockRejectedValue(new Error("no preview"));
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Preview PDF" })).toBeEnabled());

    authMocks.getStoredAccessToken.mockReturnValue(null);
    for (const name of ["Riprova fallite", "Scarica artifact", "Preview PDF", "Scarica PDF"]) {
      fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name }));
    }
    await act(async () => undefined);

    expect(apiMocks.retryFailedElaborazioneBatch).not.toHaveBeenCalled();
    expect(apiMocks.downloadElaborazioneRequestArtifactsBlob).not.toHaveBeenCalled();
    expect(apiMocks.downloadCatastoDocumentBlob).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Preview (PDF|screen)$/, { selector: "p" })).not.toBeInTheDocument();
  });

  test("cancel handler does nothing when the token disappears", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto", status: "processing" })]);
    setDetails({ b1: detail(batch(), []) });
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Annulla" })).toBeEnabled());

    authMocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Annulla" }));
    await act(async () => undefined);

    expect(apiMocks.cancelElaborazioneBatch).not.toHaveBeenCalled();
    expect(apiMocks.getElaborazioneBatches).toHaveBeenCalledTimes(1);
  });

  test("single request row downloads artifacts and the PDF with batch-derived filenames", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([
      batch({ id: "b1", name: "Lotto" }),
      batch({ id: "b2", name: null }),
    ]);
    setDetails({
      b1: detail(batch({ id: "b1", name: "Lotto" }), [visuraRequest({ id: "r1", artifact_dir: "/a", status: "processing" })]),
      b2: detail(batch({ id: "b2", name: null }), [visuraRequest({ id: "r2", document_id: "doc-2", status: "pending" })]),
    });
    const timeoutSpy = spyOnDownloadRevokeTimers();
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Scarica artifact" })).toBeEnabled());
    expect(within(rowFor("Lotto")).queryByRole("button", { name: /PDF/ })).not.toBeInTheDocument();
    expect(within(rowFor("b2")).queryByRole("button", { name: "Scarica artifact" })).not.toBeInTheDocument();
    expect(within(rowFor("b2")).queryByRole("button", { name: "Preview PDF" })).not.toBeInTheDocument();

    const artifacts = deferred<Blob>();
    apiMocks.downloadElaborazioneRequestArtifactsBlob.mockReturnValue(artifacts.promise);
    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Scarica artifact" }));
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Download artifact..." })).toBeDisabled();
    await act(async () => artifacts.resolve(new Blob(["zip"])));
    expect(apiMocks.downloadElaborazioneRequestArtifactsBlob).toHaveBeenCalledWith("token", "r1");
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Scarica artifact" })).toBeEnabled();
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);

    const revokeCall = timeoutSpy.mock.calls.filter((call) => call[1] === 1000).at(-1);
    expect(revokeCall).toBeDefined();
    (revokeCall?.[0] as () => void)();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:size-3");

    const pdf = deferred<Blob>();
    apiMocks.downloadCatastoDocumentBlob.mockReturnValue(pdf.promise);
    const anchors: HTMLAnchorElement[] = [];
    const originalCreate = window.document.createElement.bind(window.document);
    vi.spyOn(window.document, "createElement").mockImplementation((tag: string, options?: ElementCreationOptions) => {
      const element = originalCreate(tag, options);
      if (tag === "a") anchors.push(element as HTMLAnchorElement);
      return element;
    });
    fireEvent.click(within(rowFor("b2")).getByRole("button", { name: "Scarica PDF" }));
    expect(within(rowFor("b2")).getByRole("button", { name: "Download PDF..." })).toBeDisabled();
    await act(async () => pdf.resolve(new Blob(["pdf"])));
    expect(apiMocks.downloadCatastoDocumentBlob).toHaveBeenCalledWith("token", "doc-2");
    expect(anchors.at(-1)?.download).toBe("b2.pdf");
    expect(within(rowFor("b2")).getByRole("button", { name: "Scarica PDF" })).toBeEnabled();
  });

  test.each([
    ["Error instance", new Error("Retry rifiutato"), "Retry rifiutato"],
    ["non-Error rejection", "boom", "Errore retry batch"],
  ])("retry failure with %s shows the batch error", async (_label, failure, expected) => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto", status: "failed", failed_items: 1 })]);
    setDetails({ b1: detail(batch(), []) });
    apiMocks.retryFailedElaborazioneBatch.mockRejectedValue(failure);
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Riprova fallite" })).toBeEnabled());

    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Riprova fallite" }));

    await waitFor(() => expect(within(heroNotice()).getByText(expected)).toBeInTheDocument());
    expect(screen.getByText("Errore archivio")).toBeInTheDocument();
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Riprova fallite" })).toBeEnabled();
  });

  test.each([
    ["Error instance", new Error("Annullamento negato"), "Annullamento negato"],
    ["non-Error rejection", { code: 1 }, "Errore annullamento batch"],
  ])("cancel failure with %s shows the batch error", async (_label, failure, expected) => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto", status: "processing" })]);
    setDetails({ b1: detail(batch(), []) });
    apiMocks.cancelElaborazioneBatch.mockRejectedValue(failure);
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Annulla" })).toBeEnabled());

    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Annulla" }));

    await waitFor(() => expect(within(heroNotice()).getByText(expected)).toBeInTheDocument());
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Annulla" })).toBeEnabled();
  });

  test.each([
    ["Error instance", new Error("Artifact mancante"), "Artifact mancante"],
    ["non-Error rejection", null, "Errore download artifact richiesta"],
  ])("artifact download failure with %s shows the batch error", async (_label, failure, expected) => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto" })]);
    setDetails({ b1: detail(batch(), [visuraRequest({ id: "r1", artifact_dir: "/a", status: "processing" })]) });
    apiMocks.downloadElaborazioneRequestArtifactsBlob.mockRejectedValue(failure);
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Scarica artifact" })).toBeEnabled());

    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Scarica artifact" }));

    await waitFor(() => expect(within(heroNotice()).getByText(expected)).toBeInTheDocument());
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Scarica artifact" })).toBeEnabled();
  });

  test.each([
    ["Error instance", new Error("Backend giù"), "Backend giù"],
    ["non-Error rejection", 42, "Errore caricamento batch"],
  ])("initial batch load failure with %s shows the batch error", async (_label, failure, expected) => {
    apiMocks.getElaborazioneBatches.mockRejectedValue(failure);
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);

    await waitFor(() => expect(within(heroNotice()).getByText(expected)).toBeInTheDocument());
    expect(screen.getByText("Nessun batch presente")).toBeInTheDocument();
  });

  test("batch errors are cleared by a later successful refresh and hidden in the documents view", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto", status: "failed", failed_items: 1 })]);
    setDetails({ b1: detail(batch(), []) });
    apiMocks.retryFailedElaborazioneBatch.mockRejectedValueOnce(new Error("primo tentativo")).mockResolvedValueOnce(undefined);
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Riprova fallite" })).toBeEnabled());

    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Riprova fallite" }));
    await waitFor(() => expect(screen.getByText("primo tentativo")).toBeInTheDocument());
    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Riprova fallite" }));
    await waitFor(() => expect(screen.queryByText("primo tentativo")).not.toBeInTheDocument());
    expect(screen.getByText("Vista unificata")).toBeInTheDocument();
  });
});

describe("ElaborazioneArchiveWorkspace artifact previews", () => {
  test("loads screenshot and PDF previews, opens the preview modal and closes it", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([
      batch({ id: "b1", name: "Screen" }),
      batch({ id: "b2", name: "Pdf" }),
    ]);
    setDetails({
      b1: detail(batch({ id: "b1" }), [
        visuraRequest({
          id: "r-screen",
          status: "not_found",
          artifact_dir: "/a",
          search_mode: "soggetto",
          subject_kind: null,
          subject_id: null,
          request_type: null,
          intestazione: null,
        }),
      ]),
      b2: detail(batch({ id: "b2" }), [
        visuraRequest({
          id: "r-pdf",
          status: "completed",
          document_id: "doc-9",
          search_mode: "soggetto",
          subject_kind: "PF",
          subject_id: "RSSMRA",
          request_type: "STORICA",
          intestazione: "Rossi Mario",
        }),
      ]),
    });
    const screenBlob = deferred<Blob>();
    apiMocks.fetchElaborazioneRequestArtifactPreviewBlob.mockImplementation((_token: string, requestId: string) =>
      requestId === "r-screen" ? screenBlob.promise : Promise.resolve(new Blob(["%PDF"], { type: "application/pdf" })),
    );
    const { unmount } = render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);

    await waitFor(() => expect(within(rowFor("Screen")).getByText("Caricamento preview...")).toBeInTheDocument());
    await act(async () => screenBlob.resolve(new Blob(["png"])));
    await waitFor(() => expect(within(rowFor("Screen")).getByRole("button", { name: "Preview screenshot" })).toBeInTheDocument());
    await waitFor(() => expect(within(rowFor("Pdf")).getByRole("button", { name: "Preview PDF" })).toBeEnabled());
    expect(within(rowFor("Screen")).queryByText("Caricamento preview...")).not.toBeInTheDocument();

    fireEvent.click(within(rowFor("Screen")).getByRole("button", { name: "Preview screenshot" }));
    await waitFor(() => expect(screen.getByText("Preview screen")).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "SOGGETTO" })).toBeInTheDocument();
    expect(screen.getByText("Ricerca soggetto")).toBeInTheDocument();
    expect(screen.getByAltText("Preview artifact richiesta r-screen")).toHaveAttribute("src", "blob:size-3");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Preview screen")).not.toBeInTheDocument();

    fireEvent.click(within(rowFor("Pdf")).getByRole("button", { name: "Preview PDF" }));
    await waitFor(() => expect(screen.getByText("Preview PDF", { selector: "p" })).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "PF RSSMRA · STORICA" })).toBeInTheDocument();
    expect(screen.getByText("Rossi Mario")).toBeInTheDocument();
    expect(screen.getByTitle("PDF visura richiesta r-pdf")).toHaveAttribute("src", "blob:size-4");
    expect(apiMocks.downloadCatastoDocumentBlob).not.toHaveBeenCalled();

    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:size-3");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:size-4");
  });

  test("failed PDF preview can be loaded on demand through the document download", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto" })]);
    setDetails({
      b1: detail(batch(), [
        visuraRequest({ id: "r1", status: "completed", document_id: "doc-1", comune: null, foglio: null, particella: null }),
      ]),
    });
    apiMocks.fetchElaborazioneRequestArtifactPreviewBlob.mockRejectedValue(new Error("no preview"));
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Preview PDF" })).toBeEnabled());
    expect(apiMocks.fetchElaborazioneRequestArtifactPreviewBlob).toHaveBeenCalledTimes(1);

    const download = deferred<Blob>();
    apiMocks.downloadCatastoDocumentBlob.mockReturnValue(download.promise);
    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Preview PDF" }));
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Caricamento PDF..." })).toBeDisabled();
    await act(async () => download.resolve(new Blob(["pdf"])));

    await waitFor(() => expect(screen.getByText("Preview PDF", { selector: "p" })).toBeInTheDocument());
    expect(apiMocks.downloadCatastoDocumentBlob).toHaveBeenCalledWith("token", "doc-1");
    expect(screen.getByRole("heading", { name: "—" })).toBeInTheDocument();
    expect(screen.getByText("Fg.- Part.-")).toBeInTheDocument();
    expect(screen.getByTitle("PDF visura richiesta r1")).toBeInTheDocument();
    expect(apiMocks.fetchElaborazioneRequestArtifactPreviewBlob).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["Error instance", new Error("PDF non disponibile"), "PDF non disponibile"],
    ["non-Error rejection", undefined, "Errore caricamento preview PDF"],
  ])("on-demand PDF preview failure with %s shows the batch error", async (_label, failure, expected) => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Lotto" })]);
    setDetails({ b1: detail(batch(), [visuraRequest({ id: "r1", status: "completed", document_id: "doc-1" })]) });
    apiMocks.fetchElaborazioneRequestArtifactPreviewBlob.mockRejectedValue(new Error("no preview"));
    apiMocks.downloadCatastoDocumentBlob.mockRejectedValue(failure);
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(within(rowFor("Lotto")).getByRole("button", { name: "Preview PDF" })).toBeEnabled());

    fireEvent.click(within(rowFor("Lotto")).getByRole("button", { name: "Preview PDF" }));

    await waitFor(() => expect(within(heroNotice()).getByText(expected)).toBeInTheDocument());
    expect(within(rowFor("Lotto")).getByRole("button", { name: "Preview PDF" })).toBeEnabled();
    expect(screen.queryByText("Preview PDF", { selector: "p" })).not.toBeInTheDocument();
  });

  test("duplicate request ids keep the first preview URL and revoke the late duplicate", async () => {
    const shared = visuraRequest({ id: "dup", status: "failed", artifact_dir: "/a" });
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Uno" }), batch({ id: "b2", name: "Due" })]);
    setDetails({ b1: detail(batch({ id: "b1" }), [shared]), b2: detail(batch({ id: "b2" }), [shared]) });
    const first = deferred<Blob>();
    const second = deferred<Blob>();
    const third = deferred<Blob>();
    apiMocks.fetchElaborazioneRequestArtifactPreviewBlob
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(apiMocks.getElaborazioneBatch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(rowFor("Due")).getByText("Caricamento preview...")).toBeInTheDocument());
    const started = apiMocks.fetchElaborazioneRequestArtifactPreviewBlob.mock.calls.length;
    expect(started).toBeGreaterThanOrEqual(2);

    await act(async () => first.resolve(new Blob(["one"], { type: "image/jpeg" })));
    await act(async () => second.resolve(new Blob(["second"])));
    await act(async () => third.resolve(new Blob(["third-x"])));

    await waitFor(() => expect(within(rowFor("Uno")).getByRole("button", { name: "Preview screenshot" })).toBeInTheDocument());
    expect(createObjectURL).toHaveBeenCalledTimes(started);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:size-6");
    expect(revokeObjectURL).not.toHaveBeenCalledWith("blob:size-3");
    fireEvent.click(within(rowFor("Uno")).getByRole("button", { name: "Preview screenshot" }));
    expect(screen.getByAltText("Preview artifact richiesta dup")).toHaveAttribute("src", "blob:size-3");
  });

  test("on-demand PDF download racing a late artifact preview keeps the artifact URL", async () => {
    const shared = visuraRequest({ id: "dup", status: "completed", document_id: "doc-1", subalterno: "3" });
    apiMocks.getElaborazioneBatches.mockResolvedValue([batch({ id: "b1", name: "Uno" }), batch({ id: "b2", name: "Due" })]);
    setDetails({ b1: detail(batch({ id: "b1" }), [shared]), b2: detail(batch({ id: "b2" }), [shared]) });
    const first = deferred<Blob>();
    const second = deferred<Blob>();
    apiMocks.fetchElaborazioneRequestArtifactPreviewBlob
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValue(new Promise(() => undefined));
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(apiMocks.fetchElaborazioneRequestArtifactPreviewBlob).toHaveBeenCalledTimes(2));
    expect(within(rowFor("Uno")).getByRole("button", { name: "Caricamento PDF..." })).toBeDisabled();

    await act(async () => first.reject(new Error("first failed")));
    await waitFor(() => expect(within(rowFor("Uno")).getByRole("button", { name: "Preview PDF" })).toBeEnabled());

    const download = deferred<Blob>();
    apiMocks.downloadCatastoDocumentBlob.mockReturnValue(download.promise);
    fireEvent.click(within(rowFor("Uno")).getByRole("button", { name: "Preview PDF" }));
    expect(within(rowFor("Uno")).getByRole("button", { name: "Caricamento PDF..." })).toBeDisabled();

    await act(async () => second.resolve(new Blob(["late-artifact"], { type: "application/pdf" })));
    await act(async () => download.resolve(new Blob(["doc"])));

    await waitFor(() => expect(screen.getByTitle("PDF visura richiesta dup")).toHaveAttribute("src", "blob:size-13"));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:size-3");
    expect(screen.getByRole("heading", { name: "Oristano" })).toBeInTheDocument();
    expect(screen.getByText("Fg.5 Part.120 Sub.3")).toBeInTheDocument();
    expect(within(rowFor("Uno")).queryByText("Caricamento preview...")).not.toBeInTheDocument();
  });

  test("refresh prunes previews of batches that disappeared and hides an open preview modal", async () => {
    apiMocks.getElaborazioneBatches.mockResolvedValue([
      batch({ id: "b-ok", name: "Ok", status: "failed", failed_items: 1 }),
      batch({ id: "b-fail", name: "Fail" }),
      batch({ id: "b-wait", name: "Wait" }),
    ]);
    setDetails({
      "b-ok": detail(batch({ id: "b-ok" }), [visuraRequest({ id: "r-ok", status: "failed", artifact_dir: "/a" })]),
      "b-fail": detail(batch({ id: "b-fail" }), [visuraRequest({ id: "r-fail", status: "failed", artifact_dir: "/a" })]),
      "b-wait": detail(batch({ id: "b-wait" }), [visuraRequest({ id: "r-wait", status: "not_found", artifact_dir: "/a" })]),
    });
    const previews: Record<string, Deferred<Blob>> = { "r-ok": deferred(), "r-fail": deferred(), "r-wait": deferred() };
    apiMocks.fetchElaborazioneRequestArtifactPreviewBlob.mockImplementation(
      (_token: string, requestId: string) => previews[requestId].promise,
    );
    render(<ElaborazioneArchiveWorkspaceContent initialView="batches" embedded />);
    await waitFor(() => expect(apiMocks.fetchElaborazioneRequestArtifactPreviewBlob).toHaveBeenCalledTimes(3));
    await act(async () => previews["r-ok"].resolve(new Blob(["ok"], { type: "image/webp" })));
    await act(async () => previews["r-fail"].reject(new Error("broken")));
    await waitFor(() => expect(within(rowFor("Ok")).getByRole("button", { name: "Preview screenshot" })).toBeInTheDocument());
    expect(apiMocks.fetchElaborazioneRequestArtifactPreviewBlob).toHaveBeenCalledTimes(3);
    expect(within(rowFor("Wait")).getByText("Caricamento preview...")).toBeInTheDocument();
    fireEvent.click(within(rowFor("Ok")).getByRole("button", { name: "Preview screenshot" }));
    expect(screen.getByAltText("Preview artifact richiesta r-ok")).toBeInTheDocument();

    apiMocks.getElaborazioneBatches.mockResolvedValue([]);
    apiMocks.retryFailedElaborazioneBatch.mockResolvedValue(undefined);
    fireEvent.click(within(rowFor("Ok")).getByRole("button", { name: "Riprova fallite" }));

    await waitFor(() => expect(screen.getByText("Nessun batch presente")).toBeInTheDocument());
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:size-2");
    expect(screen.queryByAltText("Preview artifact richiesta r-ok")).not.toBeInTheDocument();
    expect(screen.queryByText("Preview screen")).not.toBeInTheDocument();
  });
});

describe("ElaborazioneArchiveWorkspace documents view", () => {
  test("filters, selection, viewer modal and downloads", async () => {
    apiMocks.getCatastoComuni.mockResolvedValue([{ id: 1, nome: "Cabras", codice_sister: "B314", ufficio: "OR" }]);
    apiMocks.searchCatastoDocuments.mockResolvedValue([
      documentItem({ id: "d1", filename: "uno.pdf", subalterno: "4" }),
      documentItem({ id: "d2", filename: "due.pdf" }),
    ]);
    const timeoutSpy = spyOnDownloadRevokeTimers();
    render(<ElaborazioneArchiveWorkspaceContent initialView="documents" embedded />);

    await waitFor(() => expect(screen.getByLabelText("Seleziona documento uno.pdf")).toBeInTheDocument());
    expect(screen.getByRole("option", { name: "Cabras" })).toHaveValue("Cabras");
    expect(screen.getByText(/Fg\.7 Part\.33\s*Sub\.4/)).toBeInTheDocument();
    expect(apiMocks.searchCatastoDocuments).toHaveBeenLastCalledWith("token", {
      q: "",
      comune: "",
      foglio: "",
      particella: "",
      created_from: undefined,
      created_to: undefined,
    });

    fireEvent.change(screen.getByPlaceholderText("Comune, file, foglio o particella"), { target: { value: "visura" } });
    fireEvent.change(screen.getByLabelText("Comune"), { target: { value: "Cabras" } });
    fireEvent.change(screen.getByPlaceholderText("Es. 5"), { target: { value: "7" } });
    fireEvent.change(screen.getByPlaceholderText("Es. 120"), { target: { value: "33" } });
    fireEvent.change(screen.getByLabelText("Data da"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("Data a"), { target: { value: "2026-01-31" } });

    const search = deferred<CatastoDocument[]>();
    apiMocks.searchCatastoDocuments.mockReturnValueOnce(search.promise);
    fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
    expect(screen.getByRole("button", { name: "Ricerca..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();
    expect(apiMocks.searchCatastoDocuments).toHaveBeenLastCalledWith("token", {
      q: "visura",
      comune: "Cabras",
      foglio: "7",
      particella: "33",
      created_from: "2026-01-01T00:00:00",
      created_to: "2026-01-31T23:59:59",
    });
    await act(async () =>
      search.resolve([documentItem({ id: "d1", filename: "uno.pdf" }), documentItem({ id: "d2", filename: "due.pdf" })]),
    );
    expect(screen.getByRole("button", { name: "Applica filtri" })).toBeEnabled();

    expect(screen.getByRole("button", { name: "Scarica selezione (0)" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Seleziona documento uno.pdf"));
    expect(screen.getByLabelText("Seleziona documento uno.pdf")).toBeChecked();
    expect(screen.getByLabelText("Seleziona tutti i documenti")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("Seleziona tutti i documenti"));
    expect(screen.getByLabelText("Seleziona tutti i documenti")).toBeChecked();
    expect(screen.getByRole("button", { name: "Scarica selezione (2)" })).toBeEnabled();
    fireEvent.click(screen.getByLabelText("Seleziona tutti i documenti"));
    expect(screen.getByRole("button", { name: "Scarica selezione (0)" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Seleziona documento due.pdf"));
    fireEvent.click(screen.getByLabelText("Seleziona documento uno.pdf"));
    fireEvent.click(screen.getByLabelText("Seleziona documento uno.pdf"));
    expect(screen.getByRole("button", { name: "Scarica selezione (1)" })).toBeEnabled();

    const zip = deferred<Blob>();
    apiMocks.downloadSelectedCatastoDocumentsZipBlob.mockReturnValue(zip.promise);
    fireEvent.click(screen.getByRole("button", { name: "Scarica selezione (1)" }));
    expect(screen.getByRole("button", { name: "Preparazione ZIP..." })).toBeDisabled();
    await act(async () => zip.resolve(new Blob(["zip"])));
    expect(apiMocks.downloadSelectedCatastoDocumentsZipBlob).toHaveBeenCalledWith("token", ["d2"]);
    expect(timeoutSpy.mock.calls.some((call) => call[1] === 1000)).toBe(true);

    const pdf = deferred<Blob>();
    apiMocks.downloadCatastoDocumentBlob.mockReturnValue(pdf.promise);
    const firstRow = screen.getByLabelText("Seleziona documento uno.pdf").closest("tr") as HTMLElement;
    fireEvent.click(within(firstRow).getByRole("button", { name: "Scarica" }));
    expect(within(firstRow).getByRole("button", { name: "Download..." })).toBeDisabled();
    await act(async () => pdf.resolve(new Blob(["pdf"])));
    expect(apiMocks.downloadCatastoDocumentBlob).toHaveBeenCalledWith("token", "d1");
    expect(within(firstRow).getByRole("button", { name: "Scarica" })).toBeEnabled();

    fireEvent.click(within(firstRow).getByRole("button", { name: "Apri viewer" }));
    const modal = screen.getByTestId("workspace-modal");
    expect(modal).toHaveAttribute("data-href", "/catasto/documents/d1");
    expect(within(modal).getByText("uno.pdf")).toBeInTheDocument();
    expect(
      within(modal).getByText("Viewer documento aperto in modale per non interrompere la consultazione dell'archivio."),
    ).toBeInTheDocument();

    apiMocks.searchCatastoDocuments.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(screen.getByText("Nessun documento trovato")).toBeInTheDocument());
    expect(screen.getByPlaceholderText("Comune, file, foglio o particella")).toHaveValue("");
    expect(screen.queryByLabelText("Seleziona tutti i documenti")).not.toBeInTheDocument();
    expect(apiMocks.searchCatastoDocuments).toHaveBeenLastCalledWith("token", {
      q: "",
      comune: "",
      foglio: "",
      particella: "",
      created_from: undefined,
      created_to: undefined,
    });
  });

  test("comuni failure falls back to an empty list", async () => {
    apiMocks.getCatastoComuni.mockRejectedValue(new Error("comuni down"));
    render(<ElaborazioneArchiveWorkspaceContent initialView="documents" embedded />);

    await waitFor(() => expect(apiMocks.getCatastoComuni).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByText("Vista unificata")).toBeInTheDocument();
  });

  test("document handlers do nothing when the token disappears", async () => {
    apiMocks.searchCatastoDocuments.mockResolvedValue([documentItem({ id: "d1", filename: "uno.pdf" })]);
    render(<ElaborazioneArchiveWorkspaceContent initialView="documents" embedded />);
    await waitFor(() => expect(screen.getByLabelText("Seleziona documento uno.pdf")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText("Seleziona documento uno.pdf"));

    authMocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Scarica" }));
    fireEvent.click(screen.getByRole("button", { name: "Scarica selezione (1)" }));
    await act(async () => undefined);

    expect(apiMocks.downloadCatastoDocumentBlob).not.toHaveBeenCalled();
    expect(apiMocks.downloadSelectedCatastoDocumentsZipBlob).not.toHaveBeenCalled();
  });

  test.each([
    ["Error instance", new Error("Ricerca fallita"), "Ricerca fallita"],
    ["non-Error rejection", "x", "Errore caricamento archivio documenti"],
  ])("documents load failure with %s shows the documents error", async (_label, failure, expected) => {
    apiMocks.searchCatastoDocuments.mockRejectedValue(failure);
    render(<ElaborazioneArchiveWorkspaceContent initialView="documents" embedded />);

    await waitFor(() => expect(within(heroNotice()).getByText(expected)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Applica filtri" })).toBeEnabled();
  });

  test.each([
    ["Error instance", new Error("PDF assente"), "PDF assente"],
    ["non-Error rejection", false, "Errore download PDF"],
  ])("document download failure with %s shows the documents error", async (_label, failure, expected) => {
    apiMocks.searchCatastoDocuments.mockResolvedValue([documentItem({ id: "d1", filename: "uno.pdf" })]);
    apiMocks.downloadCatastoDocumentBlob.mockRejectedValue(failure);
    render(<ElaborazioneArchiveWorkspaceContent initialView="documents" embedded />);
    await waitFor(() => expect(screen.getByLabelText("Seleziona documento uno.pdf")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Scarica" }));

    await waitFor(() => expect(within(heroNotice()).getByText(expected)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Scarica" })).toBeEnabled();
  });

  test.each([
    ["Error instance", new Error("ZIP troppo grande"), "ZIP troppo grande"],
    ["non-Error rejection", 0, "Errore download ZIP selezione"],
  ])("ZIP download failure with %s shows the documents error and clears it after a new search", async (_label, failure, expected) => {
    apiMocks.searchCatastoDocuments.mockResolvedValue([documentItem({ id: "d1", filename: "uno.pdf" })]);
    apiMocks.downloadSelectedCatastoDocumentsZipBlob.mockRejectedValue(failure);
    render(<ElaborazioneArchiveWorkspaceContent initialView="documents" embedded />);
    await waitFor(() => expect(screen.getByLabelText("Seleziona documento uno.pdf")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText("Seleziona documento uno.pdf"));

    fireEvent.click(screen.getByRole("button", { name: "Scarica selezione (1)" }));

    await waitFor(() => expect(within(heroNotice()).getByText(expected)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Scarica selezione (1)" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
    await waitFor(() => expect(screen.queryByText(expected)).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Scarica selezione (0)" })).toBeDisabled();
  });
});
