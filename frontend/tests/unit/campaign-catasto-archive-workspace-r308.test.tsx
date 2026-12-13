import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { CatastoArchiveWorkspace, CatastoArchiveWorkspaceContent } from "@/components/catasto/archive-workspace";
import type { CatastoComune, CatastoDocument, ElaborazioneBatch } from "@/types/api";

const apiMocks = vi.hoisted(() => ({
  cancelElaborazioneBatch: vi.fn(),
  downloadCatastoDocumentBlob: vi.fn(),
  downloadSelectedCatastoDocumentsZipBlob: vi.fn(),
  getElaborazioneBatches: vi.fn(),
  getCatastoComuni: vi.fn(),
  retryFailedElaborazioneBatch: vi.fn(),
  searchCatastoDocuments: vi.fn(),
}));
const authMocks = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));
const navigation = vi.hoisted(() => ({ pathname: "/catasto/archive" }));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/lib/auth", () => authMocks);
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    title,
    description,
    breadcrumb,
  }: {
    children: ReactNode;
    title: string;
    description: string;
    breadcrumb: string;
  }) => (
    <main data-testid="protected-page" data-breadcrumb={breadcrumb} data-description={description}>
      <h1>{title}</h1>
      {children}
    </main>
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
    total_items: 3,
    completed_items: 3,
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

const COMUNI: CatastoComune[] = [{ id: 1, nome: "Oristano", codice_sister: "G113", ufficio: "Oristano" }];
const DOCUMENTS = [
  documentItem(),
  documentItem({ id: "d2", filename: "visura-d2.pdf", comune: "Oristano", subalterno: "4" }),
];

const createObjectURL = vi.fn(() => "blob:archive");
const revokeObjectURL = vi.fn();

function heroTexts(): { title: string; description: string; stats: string[] } {
  const heading = screen.getAllByRole("heading", { level: 3 })[0];
  const hero = heading.closest("section") as HTMLElement;
  return {
    title: heading.textContent ?? "",
    description: hero.querySelector("h3 + p")?.textContent ?? "",
    stats: Array.from(hero.querySelectorAll("p.uppercase")).map((node) => node.textContent ?? ""),
  };
}

function zipStatCard(): HTMLElement {
  return screen.getByText("Selezione ZIP", { selector: "p" }).parentElement as HTMLElement;
}

async function settleInitialLoads({ batches }: { batches: boolean }): Promise<void> {
  await waitFor(() => expect(apiMocks.getCatastoComuni).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(apiMocks.searchCatastoDocuments).toHaveBeenCalledTimes(1));
  if (batches) {
    await waitFor(() => expect(apiMocks.getElaborazioneBatches).toHaveBeenCalledTimes(1));
  }
  await act(async () => {
    await Promise.allSettled([
      apiMocks.getCatastoComuni.mock.results[0]?.value,
      apiMocks.searchCatastoDocuments.mock.results[0]?.value,
      apiMocks.getElaborazioneBatches.mock.results[0]?.value,
    ]);
  });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Ricerca..." })).not.toBeInTheDocument());
}

beforeEach(() => {
  navigation.pathname = "/catasto/archive";
  authMocks.getStoredAccessToken.mockReturnValue("token");
  apiMocks.getCatastoComuni.mockResolvedValue(COMUNI);
  apiMocks.searchCatastoDocuments.mockResolvedValue(DOCUMENTS);
  apiMocks.getElaborazioneBatches.mockResolvedValue([]);
  apiMocks.cancelElaborazioneBatch.mockResolvedValue(undefined);
  apiMocks.retryFailedElaborazioneBatch.mockResolvedValue(undefined);
  apiMocks.downloadCatastoDocumentBlob.mockResolvedValue(new Blob(["pdf"]));
  apiMocks.downloadSelectedCatastoDocumentsZipBlob.mockResolvedValue(new Blob(["zip"]));
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CatastoArchiveWorkspaceContent hero modes", () => {
  test("catasto pathname forces documents-only mode inside ProtectedPage", async () => {
    render(<CatastoArchiveWorkspace initialView="batches" />);
    await settleInitialLoads({ batches: false });

    expect(apiMocks.getElaborazioneBatches).not.toHaveBeenCalled();
    expect(apiMocks.searchCatastoDocuments).toHaveBeenCalledWith("token", {
      q: "",
      comune: "",
      foglio: "",
      particella: "",
      created_from: undefined,
      created_to: undefined,
    });
    const page = screen.getByTestId("protected-page");
    expect(page).toHaveAttribute("data-breadcrumb", "Catasto / Archivio documenti");
    expect(page).toHaveAttribute("data-description", "Consultazione documentale del modulo Catasto.");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Archivio documenti");
    expect(heroTexts()).toEqual({
      title: "Archivio documenti catastali",
      description:
        "Ricerca documentale dedicata: filtri, selezione multipla, ZIP e viewer PDF senza elementi legati ai batch.",
      stats: ["Documenti", "Selezione ZIP", "Ricerca"],
    });
    expect(screen.getByText("Archivio documenti", { selector: "p" })).toBeInTheDocument();
    expect(
      screen.getByText("Questa vista e focalizzata solo sui documenti prodotti, con apertura viewer e download inline."),
    ).toBeInTheDocument();
    expect(screen.getByText("Pronta")).toBeInTheDocument();
    expect(screen.queryByText("Scegli la vista di consultazione")).not.toBeInTheDocument();
    expect(screen.getByText("Tabella documentale con apertura viewer e download inline")).toBeInTheDocument();
  });

  test("elaborazioni pathname shows batch summary, view switcher and batches table", async () => {
    navigation.pathname = "/elaborazioni/batches";
    apiMocks.getElaborazioneBatches.mockResolvedValue([
      batch(),
      batch({ id: "b2", name: null, status: "processing", failed_items: 1, current_operation: null }),
      batch({ id: "b3", name: "Lotto 3", status: "failed", failed_items: 0 }),
      batch({ id: "b4", name: "Lotto 4", status: "cancelled", failed_items: 2 }),
    ]);
    render(<CatastoArchiveWorkspace initialView="batches" />);
    await settleInitialLoads({ batches: true });

    const page = screen.getByTestId("protected-page");
    expect(page).toHaveAttribute("data-breadcrumb", "Elaborazioni / Batch");
    expect(page).toHaveAttribute("data-description", "Monitoraggio dei batch e accesso ai documenti prodotti dal runtime.");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Elaborazioni");
    expect(heroTexts()).toEqual({
      title: "Monitor operativo delle elaborazioni e accesso ai documenti prodotti.",
      description:
        "La vista batch è il punto d'accesso canonico al runtime. I documenti restano consultabili nel dominio Catasto.",
      stats: ["Documenti", "Selezione ZIP", "Batch", "Completati"],
    });
    expect(screen.getByText("Vista batch + documenti")).toBeInTheDocument();
    expect(
      screen.getByText("Usa Batch per monitorare lotti e retry; usa Documenti per ricerca, ZIP e apertura viewer."),
    ).toBeInTheDocument();
    expect(screen.getByText("1 in lavorazione · 3 con errori")).toBeInTheDocument();
    expect(screen.getByText("Scegli la vista di consultazione")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Batch Monitoraggio lotti/ })).toHaveClass("border-[#1D4E35]");
    expect(screen.getByRole("link", { name: /Documenti Ricerca PDF/ })).toHaveClass("border-gray-200");

    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[0].textContent)).toEqual(["Lotto 1", "b2", "Lotto 3", "Lotto 4"]);
    expect(within(rows[1]).getByText("—")).toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: "Riprova fallite" })).toBeDisabled();
    expect(within(rows[1]).getByRole("button", { name: "Riprova fallite" })).toBeDisabled();
    expect(within(rows[3]).getByRole("button", { name: "Riprova fallite" })).toBeEnabled();
    expect(within(rows[0]).getByRole("button", { name: "Annulla" })).toBeDisabled();
    expect(within(rows[3]).getByRole("button", { name: "Annulla" })).toBeDisabled();
    expect(within(rows[1]).getByRole("button", { name: "Annulla" })).toBeEnabled();
    expect(within(rows[0]).getByRole("link", { name: "Apri" })).toHaveAttribute("href", "/elaborazioni/batches/b1");
    expect(screen.queryByText("Ricerca per comune, riferimento e periodo")).not.toBeInTheDocument();
  });

  test("elaborazioni documents view keeps batch summary and highlights documents link", async () => {
    navigation.pathname = "/elaborazioni/archive";
    render(<CatastoArchiveWorkspaceContent initialView="documents" embedded />);
    await settleInitialLoads({ batches: true });

    expect(screen.queryByTestId("protected-page")).not.toBeInTheDocument();
    expect(heroTexts().title).toBe("Monitor operativo delle elaborazioni e accesso ai documenti prodotti.");
    expect(heroTexts().stats).toEqual(["Documenti", "Selezione ZIP", "Batch", "Completati"]);
    expect(screen.getByText("0 in lavorazione · 0 con errori")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Documenti Ricerca PDF/ })).toHaveClass("border-[#1D4E35]");
    expect(screen.getByRole("link", { name: /Batch Monitoraggio lotti/ })).toHaveClass("border-gray-200");
    expect(screen.getByText("Ricerca per comune, riferimento e periodo")).toBeInTheDocument();
    expect(zipStatCard()).toHaveClass("bg-white/75");
    fireEvent.click(screen.getByLabelText("Seleziona documento visura-d2.pdf"));
    expect(zipStatCard()).toHaveClass("bg-emerald-50/80");
    expect(within(zipStatCard()).getByText("1")).toBeInTheDocument();
  });

  test("elaborazioni isolated documents view is documents-only without switcher", async () => {
    navigation.pathname = "/elaborazioni/batches";
    render(<CatastoArchiveWorkspaceContent initialView="documents" embedded isolatedView />);
    await settleInitialLoads({ batches: true });

    expect(heroTexts()).toEqual({
      title: "Archivio documenti catastali",
      description:
        "Ricerca documentale dedicata: filtri, selezione multipla, ZIP e viewer PDF senza elementi legati ai batch.",
      stats: ["Documenti", "Selezione ZIP", "Ricerca"],
    });
    expect(screen.getByText("Archivio documenti", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText("Scegli la vista di consultazione")).not.toBeInTheDocument();
  });

  test("elaborazioni isolated batches view hides switcher but keeps batch summary", async () => {
    navigation.pathname = "/elaborazioni/batches";
    render(<CatastoArchiveWorkspaceContent initialView="batches" embedded isolatedView />);
    await settleInitialLoads({ batches: true });

    expect(heroTexts().title).toBe("Monitor operativo delle elaborazioni e accesso ai documenti prodotti.");
    expect(screen.queryByText("Scegli la vista di consultazione")).not.toBeInTheDocument();
    expect(screen.getByText("Nessun batch presente")).toBeInTheDocument();
  });

  test("other pathname falls back to catasto archive copy for documents and batches", async () => {
    navigation.pathname = "/";
    render(<CatastoArchiveWorkspaceContent initialView="documents" />);
    await settleInitialLoads({ batches: false });

    expect(heroTexts()).toEqual({
      title: "Archivio documenti catastali",
      description: "Consultazione documentale del modulo Catasto: filtri, download ZIP e viewer PDF.",
      stats: ["Documenti", "Selezione ZIP", "Ricerca"],
    });
    expect(screen.getByText("Archivio documenti", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Ricerca documentale con selezione multipla, ZIP e apertura viewer.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Archivio documenti");
    expect(zipStatCard()).toHaveClass("bg-white/75");
    fireEvent.click(screen.getByLabelText("Seleziona tutti i documenti"));
    expect(zipStatCard()).toHaveClass("bg-emerald-50/80");
    expect(within(zipStatCard()).getByText("2")).toBeInTheDocument();
    cleanup();

    render(<CatastoArchiveWorkspaceContent initialView="batches" />);
    await waitFor(() => expect(apiMocks.searchCatastoDocuments).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(apiMocks.getCatastoComuni).toHaveBeenCalledTimes(2));
    await act(async () => {
      await Promise.allSettled([
        apiMocks.getCatastoComuni.mock.results[1]?.value,
        apiMocks.searchCatastoDocuments.mock.results[1]?.value,
      ]);
    });
    expect(heroTexts().title).toBe("Archivio documenti catastali");
    expect(screen.getByText("Nessun batch presente")).toBeInTheDocument();
    expect(apiMocks.getElaborazioneBatches).not.toHaveBeenCalled();
  });

  test("batch load error shows the shared error card only in batches view", async () => {
    navigation.pathname = "/elaborazioni/batches";
    apiMocks.getElaborazioneBatches.mockRejectedValueOnce(new Error("Batch down"));
    apiMocks.searchCatastoDocuments.mockRejectedValueOnce("boom");
    render(<CatastoArchiveWorkspaceContent initialView="batches" />);
    await waitFor(() => expect(screen.getByText("Batch down")).toBeInTheDocument());
    await waitFor(() => expect(apiMocks.getCatastoComuni).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.allSettled([apiMocks.getCatastoComuni.mock.results[0]?.value]);
    });
    expect(screen.getByText("Errore archivio")).toBeInTheDocument();
    cleanup();

    apiMocks.getElaborazioneBatches.mockRejectedValueOnce("x");
    apiMocks.searchCatastoDocuments.mockRejectedValueOnce(new Error("Docs down"));
    render(<CatastoArchiveWorkspaceContent initialView="batches" />);
    await waitFor(() => expect(screen.getByText("Errore caricamento batch")).toBeInTheDocument());
    await waitFor(() => expect(apiMocks.getCatastoComuni).toHaveBeenCalledTimes(2));
    await act(async () => {
      await Promise.allSettled([apiMocks.getCatastoComuni.mock.results[1]?.value]);
    });
    expect(screen.queryByText("Docs down")).not.toBeInTheDocument();
  });
});

describe("CatastoArchiveWorkspaceContent data flows", () => {
  test("missing token skips every request", async () => {
    navigation.pathname = "/elaborazioni/batches";
    authMocks.getStoredAccessToken.mockReturnValue(null);
    render(<CatastoArchiveWorkspaceContent initialView="batches" />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(apiMocks.getCatastoComuni).not.toHaveBeenCalled();
    expect(apiMocks.getElaborazioneBatches).not.toHaveBeenCalled();
    expect(apiMocks.searchCatastoDocuments).not.toHaveBeenCalled();
    expect(screen.getByText("Nessun batch presente")).toBeInTheDocument();
  });

  test("comuni failure empties the select and documents error is shown in documents view", async () => {
    apiMocks.getCatastoComuni.mockRejectedValueOnce(new Error("no comuni"));
    apiMocks.searchCatastoDocuments.mockRejectedValueOnce(new Error("Docs down"));
    render(<CatastoArchiveWorkspaceContent initialView="documents" />);
    await waitFor(() => expect(screen.getByText("Docs down")).toBeInTheDocument());
    await act(async () => {
      await Promise.allSettled([apiMocks.getCatastoComuni.mock.results[0]?.value]);
    });
    expect(screen.getByText("Errore archivio")).toBeInTheDocument();
    const select = screen.getByRole("combobox");
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual(["Tutti i comuni"]);
    cleanup();

    apiMocks.searchCatastoDocuments.mockRejectedValueOnce(42);
    render(<CatastoArchiveWorkspaceContent initialView="documents" />);
    await waitFor(() => expect(screen.getByText("Errore caricamento archivio documenti")).toBeInTheDocument());
    await act(async () => {
      await Promise.allSettled([apiMocks.getCatastoComuni.mock.results[1]?.value]);
    });
  });

  test("filters, apply and reset drive the document search", async () => {
    render(<CatastoArchiveWorkspaceContent initialView="documents" />);
    await settleInitialLoads({ batches: false });

    expect(within(screen.getByRole("combobox")).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Tutti i comuni",
      "Oristano",
    ]);
    fireEvent.change(screen.getByPlaceholderText("Comune, file, foglio o particella"), { target: { value: "visura" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Oristano" } });
    fireEvent.change(screen.getByPlaceholderText("Es. 5"), { target: { value: "5" } });
    fireEvent.change(screen.getByPlaceholderText("Es. 120"), { target: { value: "120" } });
    fireEvent.change(screen.getByLabelText("Data da"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("Data a"), { target: { value: "2026-01-31" } });

    const pending = deferred<CatastoDocument[]>();
    apiMocks.searchCatastoDocuments.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
    expect(apiMocks.searchCatastoDocuments).toHaveBeenLastCalledWith("token", {
      q: "visura",
      comune: "Oristano",
      foglio: "5",
      particella: "120",
      created_from: "2026-01-01T00:00:00",
      created_to: "2026-01-31T23:59:59",
    });
    expect(screen.getByRole("button", { name: "Ricerca..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();
    expect(screen.getByText("In corso")).toBeInTheDocument();
    await act(async () => {
      pending.resolve([DOCUMENTS[0]]);
      await pending.promise;
    });
    expect(screen.getByText("Pronta")).toBeInTheDocument();
    expect(screen.queryByText("visura-d2.pdf")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(apiMocks.searchCatastoDocuments).toHaveBeenCalledTimes(3));
    await act(async () => {
      await apiMocks.searchCatastoDocuments.mock.results[2]?.value;
    });
    expect(apiMocks.searchCatastoDocuments).toHaveBeenLastCalledWith("token", {
      q: "",
      comune: "",
      foglio: "",
      particella: "",
      created_from: undefined,
      created_to: undefined,
    });
    expect(screen.getByPlaceholderText("Es. 5")).toHaveValue("");
  });

  test("table renders references, selection toggles and zip download", async () => {
    render(<CatastoArchiveWorkspaceContent initialView="documents" />);
    await settleInitialLoads({ batches: false });

    expect(screen.getByText("Fg.7 Part.33")).toBeInTheDocument();
    expect(screen.getByText("Fg.7 Part.33 Sub.4")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Apri viewer" })[0]).toHaveAttribute("href", "/catasto/documents/d1");
    const zipButton = screen.getByRole("button", { name: "Scarica selezione (0)" });
    expect(zipButton).toBeDisabled();

    const all = screen.getByLabelText("Seleziona tutti i documenti");
    expect(all).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("Seleziona documento visura-d1.pdf"));
    expect(screen.getByLabelText("Seleziona documento visura-d1.pdf")).toBeChecked();
    expect(screen.getByRole("button", { name: "Scarica selezione (1)" })).toBeEnabled();
    fireEvent.click(screen.getByLabelText("Seleziona documento visura-d1.pdf"));
    expect(screen.getByLabelText("Seleziona documento visura-d1.pdf")).not.toBeChecked();

    fireEvent.click(screen.getByLabelText("Seleziona tutti i documenti"));
    expect(screen.getByLabelText("Seleziona tutti i documenti")).toBeChecked();
    expect(screen.getByRole("button", { name: "Scarica selezione (2)" })).toBeEnabled();

    const zip = deferred<Blob>();
    apiMocks.downloadSelectedCatastoDocumentsZipBlob.mockReturnValueOnce(zip.promise);
    fireEvent.click(screen.getByRole("button", { name: "Scarica selezione (2)" }));
    expect(apiMocks.downloadSelectedCatastoDocumentsZipBlob).toHaveBeenCalledWith("token", ["d1", "d2"]);
    expect(screen.getByRole("button", { name: "Preparazione ZIP..." })).toBeDisabled();
    await act(async () => {
      zip.resolve(new Blob(["zip"]));
      await zip.promise;
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:archive"), { timeout: 2000 });

    apiMocks.downloadSelectedCatastoDocumentsZipBlob.mockRejectedValueOnce(new Error("Zip down"));
    fireEvent.click(screen.getByRole("button", { name: "Scarica selezione (2)" }));
    await waitFor(() => expect(screen.getByText("Zip down")).toBeInTheDocument());
    apiMocks.downloadSelectedCatastoDocumentsZipBlob.mockRejectedValueOnce("zip");
    fireEvent.click(screen.getByRole("button", { name: "Scarica selezione (2)" }));
    await waitFor(() => expect(screen.getByText("Errore download ZIP selezione")).toBeInTheDocument());

    authMocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Scarica selezione (2)" }));
    expect(apiMocks.downloadSelectedCatastoDocumentsZipBlob).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByLabelText("Seleziona tutti i documenti"));
    expect(screen.getByRole("button", { name: "Scarica selezione (0)" })).toBeDisabled();
  });

  test("single document download handles busy, success, errors and missing token", async () => {
    render(<CatastoArchiveWorkspaceContent initialView="documents" />);
    await settleInitialLoads({ batches: false });

    const pending = deferred<Blob>();
    apiMocks.downloadCatastoDocumentBlob.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getAllByRole("button", { name: "Scarica" })[0]);
    expect(apiMocks.downloadCatastoDocumentBlob).toHaveBeenCalledWith("token", "d1");
    expect(screen.getByRole("button", { name: "Download..." })).toBeDisabled();
    await act(async () => {
      pending.resolve(new Blob(["pdf"]));
      await pending.promise;
    });
    expect(screen.getAllByRole("button", { name: "Scarica" })).toHaveLength(2);
    expect(createObjectURL).toHaveBeenCalledTimes(1);

    apiMocks.downloadCatastoDocumentBlob.mockRejectedValueOnce(new Error("Pdf down"));
    fireEvent.click(screen.getAllByRole("button", { name: "Scarica" })[1]);
    await waitFor(() => expect(screen.getByText("Pdf down")).toBeInTheDocument());
    apiMocks.downloadCatastoDocumentBlob.mockRejectedValueOnce("pdf");
    fireEvent.click(screen.getAllByRole("button", { name: "Scarica" })[1]);
    await waitFor(() => expect(screen.getByText("Errore download PDF")).toBeInTheDocument());

    authMocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getAllByRole("button", { name: "Scarica" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
    expect(apiMocks.downloadCatastoDocumentBlob).toHaveBeenCalledTimes(3);
    expect(apiMocks.searchCatastoDocuments).toHaveBeenCalledTimes(1);
  });

  test("batch retry and cancel refresh the list and surface errors", async () => {
    navigation.pathname = "/elaborazioni/batches";
    const retryable = batch({ id: "b9", name: "Lotto 9", status: "failed", failed_items: 2 });
    apiMocks.getElaborazioneBatches.mockResolvedValue([retryable]);
    render(<CatastoArchiveWorkspaceContent initialView="batches" />);
    await settleInitialLoads({ batches: true });

    const retry = deferred<void>();
    apiMocks.retryFailedElaborazioneBatch.mockReturnValueOnce(retry.promise);
    fireEvent.click(screen.getByRole("button", { name: "Riprova fallite" }));
    expect(apiMocks.retryFailedElaborazioneBatch).toHaveBeenCalledWith("token", "b9");
    expect(screen.getByRole("button", { name: "Retry..." })).toBeDisabled();
    await act(async () => {
      retry.resolve();
      await retry.promise;
    });
    await waitFor(() => expect(apiMocks.getElaborazioneBatches).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Riprova fallite" })).toBeEnabled());

    const cancel = deferred<void>();
    apiMocks.cancelElaborazioneBatch.mockReturnValueOnce(cancel.promise);
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(apiMocks.cancelElaborazioneBatch).toHaveBeenCalledWith("token", "b9");
    expect(screen.getByRole("button", { name: "Annullamento..." })).toBeDisabled();
    await act(async () => {
      cancel.resolve();
      await cancel.promise;
    });
    await waitFor(() => expect(apiMocks.getElaborazioneBatches).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole("button", { name: "Annulla" })).toBeEnabled());

    apiMocks.retryFailedElaborazioneBatch.mockRejectedValueOnce(new Error("Retry down"));
    fireEvent.click(screen.getByRole("button", { name: "Riprova fallite" }));
    await waitFor(() => expect(screen.getByText("Retry down")).toBeInTheDocument());
    apiMocks.retryFailedElaborazioneBatch.mockRejectedValueOnce("retry");
    fireEvent.click(screen.getByRole("button", { name: "Riprova fallite" }));
    await waitFor(() => expect(screen.getByText("Errore retry batch")).toBeInTheDocument());

    apiMocks.cancelElaborazioneBatch.mockRejectedValueOnce(new Error("Cancel down"));
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(screen.getByText("Cancel down")).toBeInTheDocument());
    apiMocks.cancelElaborazioneBatch.mockRejectedValueOnce("cancel");
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(screen.getByText("Errore annullamento batch")).toBeInTheDocument());

    authMocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Riprova fallite" }));
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(apiMocks.retryFailedElaborazioneBatch).toHaveBeenCalledTimes(3);
    expect(apiMocks.cancelElaborazioneBatch).toHaveBeenCalledTimes(3);
  });
});
