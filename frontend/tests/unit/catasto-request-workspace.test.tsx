import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { CatastoRequestWorkspace } from "@/components/catasto/request-workspace";
import { ApiError } from "@/lib/api";
import type { CatastoVisuraRequest, ElaborazioneBatchDetail } from "@/types/api";

const api = vi.hoisted(() => ({
  token: "token" as string | null,
  pathname: "/catasto/new-request",
  push: vi.fn(),
  getComuni: vi.fn(),
  createRichiesta: vi.fn(),
  createBatch: vi.fn(),
  startBatch: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => api.pathname,
  useRouter: () => ({ push: api.push }),
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => api.token }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getCatastoComuni: (...args: unknown[]) => api.getComuni(...args),
  createElaborazioneRichiesta: (...args: unknown[]) => api.createRichiesta(...args),
  createElaborazioneBatch: (...args: unknown[]) => api.createBatch(...args),
  startElaborazioneBatch: (...args: unknown[]) => api.startBatch(...args),
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    breadcrumb,
    children,
    description,
    title,
  }: {
    breadcrumb: string;
    children: ReactNode;
    description: string;
    title: string;
  }) => (
    <main data-breadcrumb={breadcrumb} data-description={description} data-testid="protected-page" data-title={title}>
      {children}
    </main>
  ),
}));
vi.mock("@/components/elaborazioni/batch-credential-selector", () => ({
  BatchCredentialSelector: ({ disabled }: { disabled: boolean }) => (
    <div data-disabled={String(disabled)} data-testid="credential-selector">
      Credential selector
    </div>
  ),
}));

function visuraRequest(overrides: Partial<CatastoVisuraRequest> = {}): CatastoVisuraRequest {
  return {
    id: "req-1",
    batch_id: "draft-1",
    user_id: 1,
    row_index: 1,
    search_mode: "immobile",
    comune: "Oristano",
    comune_codice: "F205",
    catasto: "Terreni",
    sezione: null,
    foglio: "12",
    particella: "3",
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
    created_at: "2026-09-01T10:00:00Z",
    processed_at: null,
    ...overrides,
  };
}

function draftBatch(overrides: Partial<ElaborazioneBatchDetail> = {}): ElaborazioneBatchDetail {
  return {
    id: "draft-1",
    user_id: 1,
    name: "Bozza",
    status: "pending",
    total_items: 3,
    completed_items: 0,
    failed_items: 0,
    skipped_items: 0,
    not_found_items: 0,
    source_filename: "file.csv",
    current_operation: null,
    report_json_path: null,
    report_md_path: null,
    created_at: "2026-09-01T10:00:00Z",
    started_at: null,
    completed_at: null,
    requests: [
      visuraRequest(),
      visuraRequest({ id: "req-2", row_index: 2, subalterno: "7", current_operation: "In coda" }),
      visuraRequest({ id: "req-3", row_index: 3, error_message: "Comune non valido", current_operation: "Ignorata" }),
    ],
    ...overrides,
  };
}

async function renderLoaded(ui = <CatastoRequestWorkspace />) {
  const view = render(ui);
  await waitFor(() => expect(api.getComuni).toHaveBeenCalledTimes(1));
  expect(await screen.findByText("2")).toBeInTheDocument();
  return view;
}

async function openBatchMode(): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: /Import batch/ }));
  expect(await screen.findByText("Caricamento file e validazione preliminare")).toBeInTheDocument();
}

function chooseFile(file: File | null): void {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: file ? [file] : [] } });
}

function fieldInput(label: string): HTMLInputElement {
  return screen.getByText(label).closest("label")?.querySelector("input, select") as HTMLInputElement;
}

function fieldErrorNodes(label: string): HTMLParagraphElement[] {
  return Array.from(screen.getByText(label).closest("label")?.querySelectorAll("p") ?? []);
}

describe("CatastoRequestWorkspace", () => {
  beforeEach(() => {
    api.token = "token";
    api.pathname = "/catasto/new-request";
    api.push.mockReset();
    api.getComuni.mockReset().mockResolvedValue([
      { id: 1, nome: "Oristano", codice_sister: "G113", ufficio: "OR" },
      { id: 2, nome: "Cabras", codice_sister: "B314", ufficio: "OR" },
    ]);
    api.createRichiesta.mockReset().mockResolvedValue({ id: "single-1" });
    api.createBatch.mockReset().mockResolvedValue(draftBatch());
    api.startBatch.mockReset().mockResolvedValue({ id: "draft-1" });
  });

  test("uses Catasto copy outside elaborazioni and lists the loaded comuni", async () => {
    await renderLoaded();
    const page = screen.getByTestId("protected-page");
    expect(page).toHaveAttribute("data-title", "Nuova richiesta Catasto");
    expect(page).toHaveAttribute("data-description", "Un unico punto di ingresso per visura puntuale e import massivo.");
    expect(page).toHaveAttribute("data-breadcrumb", "Catasto / Nuova richiesta");
    expect(api.getComuni).toHaveBeenCalledWith("token");
    expect(screen.getAllByRole("option").slice(0, 3).map((option) => option.textContent)).toEqual([
      "Seleziona comune",
      "Oristano",
      "Cabras",
    ]);
    expect(screen.getByText("Flusso rapido")).toBeInTheDocument();
    expect(screen.getByText("Singola")).toBeInTheDocument();
    expect(screen.getByText("Nessun file")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avvia visura singola" })).toBeEnabled();
  });

  test("uses elaborazioni copy under the elaborazioni path and follows initialMode changes", async () => {
    api.pathname = "/elaborazioni/new";
    const { rerender } = await renderLoaded(<CatastoRequestWorkspace initialMode="batch" />);
    const page = screen.getByTestId("protected-page");
    expect(page).toHaveAttribute("data-title", "Nuova elaborazione");
    expect(page).toHaveAttribute("data-description", "Punto di ingresso operativo per batch e richieste singole.");
    expect(page).toHaveAttribute("data-breadcrumb", "Elaborazioni / Nuova richiesta");
    expect(screen.getByText("Caricamento file e validazione preliminare")).toBeInTheDocument();
    expect(screen.getByText("Import guidato")).toBeInTheDocument();
    expect(screen.getByText("Batch")).toBeInTheDocument();

    rerender(<CatastoRequestWorkspace initialMode="single" />);
    expect(await screen.findByText("Parametri catastali della visura singola")).toBeInTheDocument();
  });

  test("styles the active mode card and switches between modes", async () => {
    await renderLoaded();
    const active = "rounded-[24px] border p-5 text-left transition border-[#1D4E35] bg-[#eef6f0] shadow-sm";
    const inactive = "rounded-[24px] border p-5 text-left transition border-gray-200 bg-white hover:border-gray-300";
    const singleButton = screen.getByRole("button", { name: /Visura singola/ });
    const batchButton = screen.getByRole("button", { name: /Import batch/ });
    expect(singleButton.getAttribute("class")).toBe(active);
    expect(batchButton.getAttribute("class")).toBe(inactive);
    expect(singleButton.querySelector("div.flex > div")?.getAttribute("class")).toBe("rounded-2xl p-3 bg-[#1D4E35] text-white");
    expect(batchButton.querySelector("div.flex > div")?.getAttribute("class")).toBe("rounded-2xl p-3 bg-gray-100 text-gray-700");

    await openBatchMode();
    expect(singleButton.getAttribute("class")).toBe(inactive);
    expect(batchButton.getAttribute("class")).toBe(active);
    expect(singleButton.querySelector("div.flex > div")?.getAttribute("class")).toBe("rounded-2xl p-3 bg-gray-100 text-gray-700");
    expect(batchButton.querySelector("div.flex > div")?.getAttribute("class")).toBe("rounded-2xl p-3 bg-[#1D4E35] text-white");

    fireEvent.click(singleButton);
    expect(await screen.findByText("Parametri catastali della visura singola")).toBeInTheDocument();
  });

  test("keeps the default comune when the archive is empty and reports load errors", async () => {
    api.getComuni.mockResolvedValueOnce([]);
    const first = render(<CatastoRequestWorkspace />);
    await waitFor(() => expect(api.getComuni).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Avvia visura singola" })).toBeDisabled());
    expect(fieldInput("Comune").value).toBe("");
    first.unmount();

    api.getComuni.mockRejectedValueOnce(new Error("comuni down"));
    const second = render(<CatastoRequestWorkspace />);
    expect(await screen.findByText("comuni down")).toBeInTheDocument();
    expect(screen.getByText("Errore visura singola")).toBeInTheDocument();
    second.unmount();

    api.getComuni.mockRejectedValueOnce("raw");
    const third = render(<CatastoRequestWorkspace />);
    expect(await screen.findByText("Errore caricamento comuni")).toBeInTheDocument();
    third.unmount();

    api.token = null;
    render(<CatastoRequestWorkspace />);
    expect(api.getComuni).toHaveBeenCalledTimes(3);
  });

  test("shows the field validation messages with their styling", async () => {
    api.getComuni.mockResolvedValueOnce([]);
    render(<CatastoRequestWorkspace />);
    await waitFor(() => expect(api.getComuni).toHaveBeenCalledTimes(1));
    expect(fieldErrorNodes("Comune")).toHaveLength(0);
    fireEvent.change(fieldInput("Subalterno"), { target: { value: "x" } });

    await act(async () => {
      fireEvent.submit(document.querySelector("form") as HTMLFormElement);
    });

    for (const [label, message] of [
      ["Comune", "Seleziona un comune"],
      ["Foglio", "Foglio obbligatorio"],
      ["Particella", "Particella obbligatoria"],
      ["Subalterno", "Solo valori numerici"],
    ]) {
      const nodes = fieldErrorNodes(label);
      expect(nodes).toHaveLength(1);
      expect(nodes[0].textContent).toBe(message);
      expect(nodes[0].getAttribute("class")).toBe("text-xs text-red-600");
    }
    expect(fieldErrorNodes("Sezione")).toHaveLength(0);

    fireEvent.change(fieldInput("Foglio"), { target: { value: "a" } });
    fireEvent.change(fieldInput("Particella"), { target: { value: "b" } });
    await act(async () => {
      fireEvent.submit(document.querySelector("form") as HTMLFormElement);
    });
    expect(fieldErrorNodes("Foglio")[0].textContent).toBe("Inserisci un valore numerico");
    expect(fieldErrorNodes("Particella")[0].textContent).toBe("Inserisci un valore numerico");
    expect(api.createRichiesta).not.toHaveBeenCalled();
  });

  test("submits a single request with trimmed optional fields and navigates", async () => {
    await renderLoaded();
    fireEvent.change(fieldInput("Comune"), { target: { value: "Oristano" } });
    fireEvent.change(fieldInput("Foglio"), { target: { value: "5" } });
    fireEvent.change(fieldInput("Particella"), { target: { value: "120" } });
    fireEvent.change(fieldInput("Sezione"), { target: { value: "  A " } });
    fireEvent.change(fieldInput("Subalterno"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Avvia visura singola" }));

    await waitFor(() => expect(api.push).toHaveBeenCalledWith("/elaborazioni/batches/single-1"));
    expect(api.createRichiesta).toHaveBeenCalledWith("token", {
      comune: "Oristano",
      catasto: "Terreni e Fabbricati",
      sezione: "A",
      foglio: "5",
      particella: "120",
      subalterno: "3",
      tipo_visura: "Sintetica",
    });
    expect(screen.getByRole("button", { name: "Avvio in corso..." })).toBeDisabled();
  });

  test("reports single submit failures and drops blank optional fields", async () => {
    api.createRichiesta.mockRejectedValueOnce(new Error("sister down")).mockRejectedValueOnce("raw");
    await renderLoaded();
    fireEvent.change(fieldInput("Comune"), { target: { value: "Oristano" } });
    fireEvent.change(fieldInput("Foglio"), { target: { value: "5" } });
    fireEvent.change(fieldInput("Particella"), { target: { value: "120" } });
    fireEvent.change(fieldInput("Sezione"), { target: { value: "   " } });

    fireEvent.click(screen.getByRole("button", { name: "Avvia visura singola" }));
    expect(await screen.findByText("sister down")).toBeInTheDocument();
    expect(api.createRichiesta).toHaveBeenCalledWith(
      "token",
      expect.objectContaining({ sezione: undefined, subalterno: undefined }),
    );
    expect(screen.getByRole("button", { name: "Avvia visura singola" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Avvia visura singola" }));
    expect(await screen.findByText("Errore avvio visura singola")).toBeInTheDocument();
    expect(api.push).not.toHaveBeenCalled();
  });

  test("skips the single submit when the token disappears", async () => {
    await renderLoaded();
    fireEvent.change(fieldInput("Comune"), { target: { value: "Oristano" } });
    fireEvent.change(fieldInput("Foglio"), { target: { value: "5" } });
    fireEvent.change(fieldInput("Particella"), { target: { value: "120" } });
    api.token = null;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Avvia visura singola" }));
    });
    expect(api.createRichiesta).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Avvia visura singola" })).toBeEnabled();
  });

  test("uploads a batch, previews the rows and starts it", async () => {
    await renderLoaded();
    await openBatchMode();
    expect(screen.getByRole("button", { name: "Carica e valida" })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Lotto marzo 2026"), { target: { value: "Lotto A" } });
    chooseFile(new File(["a"], "lotto.csv", { type: "text/csv" }));
    expect(screen.getByText("lotto.csv")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Carica e valida" }));

    expect(await screen.findByText("Bozza batch pronta")).toBeInTheDocument();
    expect(api.createBatch).toHaveBeenCalledWith("token", expect.any(File), "Lotto A", []);
    expect(screen.getByText("Sono state importate 3 righe. Rivedi l'anteprima e poi avvia.")).toBeInTheDocument();
    expect(screen.getByText("3 righe importate")).toBeInTheDocument();
    expect(screen.getByText("Bozza")).toBeInTheDocument();
    expect(screen.getByTestId("credential-selector")).toHaveAttribute("data-disabled", "true");
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent))).toEqual([
      ["1", "Oristano", "Fg.12 Part.3", "Sintetica", expect.any(String), "—"],
      ["2", "Oristano", "Fg.12 Part.3 Sub.7", "Sintetica", expect.any(String), "In coda"],
      ["3", "Oristano", "Fg.12 Part.3", "Sintetica", expect.any(String), "Comune non valido"],
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Avvia batch" }));
    await waitFor(() => expect(api.push).toHaveBeenCalledWith("/elaborazioni/batches/draft-1"));
    expect(api.startBatch).toHaveBeenCalledWith("token", "draft-1");
  });

  test("falls back to the batch id and shows skipped records", async () => {
    api.createBatch.mockResolvedValueOnce(draftBatch({ name: null, skipped_items: 2 }));
    await renderLoaded();
    await openBatchMode();
    chooseFile(new File(["a"], "lotto.csv"));
    fireEvent.click(screen.getByRole("button", { name: "Carica e valida" }));
    expect(await screen.findByText("draft-1")).toBeInTheDocument();
    expect(screen.getByText("3 righe importate · 2 record saltati")).toBeInTheDocument();
  });

  test("reports start failures with both error shapes", async () => {
    api.startBatch.mockRejectedValueOnce(new Error("start down")).mockRejectedValueOnce("raw");
    await renderLoaded();
    await openBatchMode();
    chooseFile(new File(["a"], "lotto.csv"));
    fireEvent.click(screen.getByRole("button", { name: "Carica e valida" }));
    expect(await screen.findByText("Bozza batch pronta")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Avvia batch" }));
    expect(await screen.findByText("start down")).toBeInTheDocument();
    expect(screen.getByText("Errore batch")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Avvia batch" })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: "Avvia batch" }));
    expect(await screen.findByText("Errore avvio batch")).toBeInTheDocument();
    expect(api.push).not.toHaveBeenCalled();
  });

  test("shows row validation errors from the upload and clears them on other failures", async () => {
    api.createBatch
      .mockRejectedValueOnce(
        new ApiError("Validazione fallita", { errors: [{ row_index: 4, errors: ["Foglio mancante.", "Comune ignoto."] }] }),
      )
      .mockRejectedValueOnce(new ApiError("Errors vuoti", { errors: undefined }))
      .mockRejectedValueOnce(new ApiError("Senza errors", { detail: "x" }))
      .mockRejectedValueOnce(new ApiError("Detail testo", "x"))
      .mockRejectedValueOnce(new ApiError("Detail nullo", null))
      .mockRejectedValueOnce(new Error("upload down"))
      .mockRejectedValueOnce("raw");
    await renderLoaded();
    await openBatchMode();
    chooseFile(new File(["a"], "lotto.csv"));

    fireEvent.click(screen.getByRole("button", { name: "Carica e valida" }));
    expect(await screen.findByText("Validazione fallita")).toBeInTheDocument();
    expect(screen.getByText("Righe da correggere prima dell'avvio")).toBeInTheDocument();
    expect(screen.getByText("Riga 4")).toBeInTheDocument();
    expect(screen.getByText("Foglio mancante. Comune ignoto.")).toBeInTheDocument();

    for (const message of ["Errors vuoti", "Senza errors", "Detail testo", "Detail nullo", "upload down", "Errore upload batch"]) {
      fireEvent.click(screen.getByRole("button", { name: "Carica e valida" }));
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByText("Riga 4")).not.toBeInTheDocument();
      expect(screen.queryByText("Righe da correggere prima dell'avvio")).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("button", { name: "Carica e valida" })).toBeEnabled());
    }
    expect(screen.queryByText("Bozza batch pronta")).not.toBeInTheDocument();
  });

  test("skips batch actions without a token or file", async () => {
    await renderLoaded();
    await openBatchMode();
    chooseFile(null);
    expect(screen.getByText("Nessun file")).toBeInTheDocument();

    chooseFile(new File(["a"], "lotto.csv"));
    api.token = null;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Carica e valida" }));
    });
    expect(api.createBatch).not.toHaveBeenCalled();

    api.token = "token";
    fireEvent.click(screen.getByRole("button", { name: "Carica e valida" }));
    expect(await screen.findByText("Bozza batch pronta")).toBeInTheDocument();
    api.token = null;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Avvia batch" }));
    });
    expect(api.startBatch).not.toHaveBeenCalled();
  });
});
