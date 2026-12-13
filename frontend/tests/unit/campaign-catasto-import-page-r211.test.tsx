import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CatastoImportPage from "@/app/catasto/import/page";
import { ApiError } from "@/lib/api/core";
import type {
  CatAnomalia,
  CatAnomaliaListResponse,
  CatCapacitasImportPreview,
  CatImportBatch,
  CatImportSummary,
} from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  token: vi.fn(),
  history: vi.fn(),
  report: vi.fn(),
  status: vi.fn(),
  summary: vi.fn(),
  preview: vi.fn(),
  uploadCapacitas: vi.fn(),
  uploadDistretti: vi.fn(),
  uploadShapefile: vi.fn(),
  page: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api", async () => {
  const core = await import("@/lib/api/core");
  return { ApiError: core.ApiError, isAuthError: core.isAuthError };
});
vi.mock("@/lib/api/catasto", () => ({
  catastoGetImportHistory: mocks.history,
  catastoGetImportReport: mocks.report,
  catastoGetImportStatus: mocks.status,
  catastoGetImportSummary: mocks.summary,
  catastoPreviewCapacitas: mocks.preview,
  catastoUploadCapacitas: mocks.uploadCapacitas,
  catastoUploadDistrettiExcel: mocks.uploadDistretti,
  catastoUploadShapefile: mocks.uploadShapefile,
}));
vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: (props: { children: ReactNode; title: string; requiredRoles: string[]; requiredModule: string }) => {
    mocks.page(props);
    return <main aria-label={props.title}>{props.children}</main>;
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

function batch(overrides: Partial<CatImportBatch> = {}): CatImportBatch {
  return {
    id: "batch-1",
    filename: "ruoli.xlsx",
    tipo: "capacitas_ruolo",
    anno_campagna: 2025,
    hash_file: "hash",
    righe_totali: 0,
    righe_importate: 0,
    righe_anomalie: 0,
    status: "processing",
    report_json: null,
    errore: null,
    created_at: "2026-01-02T10:00:00Z",
    completed_at: null,
    created_by: 1,
    ...overrides,
  };
}

function summary(overrides: Partial<CatImportSummary> = {}): CatImportSummary {
  return {
    tipo: "capacitas_ruolo",
    totale_batch: 11,
    processing_batch: 2,
    completed_batch: 7,
    failed_batch: 1,
    replaced_batch: 1,
    ultimo_completed_at: null,
    ...overrides,
  };
}

function preview(overrides: Partial<CatCapacitasImportPreview> = {}): CatCapacitasImportPreview {
  return {
    filename: "ruoli.xlsx",
    anno_campagna: 2025,
    file_hash: "abcdef1234567890",
    is_exact_duplicate: false,
    duplicate_batch: null,
    active_batch: null,
    summary: { nuove: 3, modificate: 4, invariate: 5, rimosse: 6 },
    preview_items: [],
    warnings: [],
    ...overrides,
  };
}

function anomalia(id: string, overrides: Partial<CatAnomalia> = {}): CatAnomalia {
  return {
    id,
    particella_id: null,
    utenza_id: null,
    anno_campagna: 2025,
    tipo: "VAL-01",
    severita: "error",
    descrizione: `Descrizione ${id}`,
    dati_json: null,
    status: "aperta",
    note_operatore: null,
    assigned_to: null,
    segnalazione_id: null,
    created_at: "2026-01-02T10:00:00Z",
    updated_at: "2026-01-02T10:00:00Z",
    ...overrides,
  };
}

function reportList(items: CatAnomalia[]): CatAnomaliaListResponse {
  return { items, total: items.length, page: 1, page_size: 50 };
}

function xlsx(name = "ruoli.xlsx"): File {
  return new File(["x"], name, { type: "application/vnd.ms-excel" });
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

function pickFile(container: HTMLElement, id: string, file: File | null) {
  const input = container.querySelector(`#${id}`);
  if (!(input instanceof HTMLInputElement)) throw new Error(`missing input ${id}`);
  fireEvent.change(input, { target: { files: file ? [file] : [] } });
}

function button(name: string | RegExp) {
  return screen.getByRole("button", { name });
}

async function renderPage() {
  const view = render(<CatastoImportPage />);
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

async function openReport(item: CatImportBatch) {
  mocks.history.mockResolvedValue([item]);
  const view = await renderPage();
  await screen.findByText(item.filename);
  fireEvent.click(button("Apri report"));
  return view;
}

beforeEach(() => {
  mocks.token.mockReturnValue("token");
  mocks.history.mockResolvedValue([]);
  mocks.summary.mockRejectedValue(new Error("no summary"));
  mocks.report.mockResolvedValue(reportList([]));
  mocks.status.mockResolvedValue(batch());
  mocks.preview.mockResolvedValue(preview());
  mocks.uploadCapacitas.mockResolvedValue({ batch_id: "batch-1", status: "processing" });
  mocks.uploadDistretti.mockResolvedValue({ batch_id: "batch-1", status: "processing" });
  mocks.uploadShapefile.mockResolvedValue({ batch_id: "batch-1", status: "processing" });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("CatastoImportPage shell, audit and history", () => {
  test("renders shell props, empty audit and empty history with capacitas defaults", async () => {
    await renderPage();

    expect(mocks.page).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Import",
        breadcrumb: "Catasto / Import",
        requiredModule: "catasto",
        requiredRoles: ["admin", "super_admin"],
      }),
    );
    expect(await screen.findByText("Audit non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessuno storico disponibile")).toBeInTheDocument();
    expect(screen.getByText("Snapshot operativo dei batch capacitas registrati.")).toBeInTheDocument();
    expect(screen.getByText("Ultimi batch capacitas eseguiti dal modulo Catasto.")).toBeInTheDocument();
    expect(screen.getByText("0 batch")).toBeInTheDocument();
    expect(mocks.summary).toHaveBeenCalledWith("token", { tipo: "capacitas_ruolo" });
    expect(mocks.history).toHaveBeenCalledWith("token", { status: undefined, tipo: "capacitas_ruolo", limit: 5 });
    expect(screen.getByText(/Capacitas \(Excel\) · Upload: 0%/)).toHaveTextContent("esegui prima l’analisi.");
    expect(button("Analizza file")).toBeDisabled();
    expect(button("Conferma nuovo snapshot")).toBeDisabled();
    expect(mocks.report).not.toHaveBeenCalled();
    expect(mocks.status).not.toHaveBeenCalled();
  });

  test("renders audit counters and formats completion dates", async () => {
    mocks.summary.mockResolvedValueOnce(summary({ ultimo_completed_at: null }));
    const view = await renderPage();
    expect(await screen.findByText("Batch totali")).toBeInTheDocument();
    expect(screen.getByText("11")).toBeInTheDocument();
    expect(screen.getByText("Ultimo completato").nextElementSibling).toHaveTextContent("—");
    view.unmount();

    mocks.summary.mockResolvedValueOnce(summary({ ultimo_completed_at: "not-a-date" }));
    const second = await renderPage();
    expect(await screen.findByText("not-a-date")).toBeInTheDocument();
    second.unmount();

    const iso = "2026-03-04T05:06:00Z";
    mocks.summary.mockResolvedValueOnce(summary({ ultimo_completed_at: iso }));
    await renderPage();
    const expected = new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
    expect(await screen.findByText(expected)).toBeInTheDocument();
  });

  test("skips all loaders without a token and reports missing session on actions", async () => {
    mocks.token.mockReturnValue(null);
    const { container } = await renderPage();

    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.history).not.toHaveBeenCalled();

    pickFile(container, "catasto-import-capacitas-file", xlsx());
    fireEvent.click(button("Analizza file"));
    expect(await screen.findByText("Sessione non disponibile o scaduta. Accedi di nuovo.")).toBeInTheDocument();
    expect(mocks.preview).not.toHaveBeenCalled();

    fireEvent.click(button("Particelle (ZIP)"));
    pickFile(container, "catasto-import-particelle-file", new File(["z"], "p.zip"));
    expect(screen.queryByText("Sessione non disponibile o scaduta. Accedi di nuovo.")).not.toBeInTheDocument();
    fireEvent.click(button("Avvia import"));
    expect(await screen.findByText("Sessione non disponibile o scaduta. Accedi di nuovo.")).toBeInTheDocument();
    expect(mocks.uploadShapefile).not.toHaveBeenCalled();
  });

  test("filters history and renders rows with report and detail actions", async () => {
    mocks.history.mockResolvedValue([
      batch({ id: "h1", filename: "uno.xlsx", status: "completed", righe_importate: 12, righe_anomalie: 3 }),
    ]);
    await renderPage();

    const row = (await screen.findByText("uno.xlsx")).closest("tr");
    if (!row) throw new Error("missing history row");
    expect(within(row).getByText("Completato")).toBeInTheDocument();
    expect(within(row).getByText("12")).toBeInTheDocument();
    expect(within(row).getByText("3")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "Dettaglio" })).toHaveAttribute("href", "/catasto/import/h1");
    expect(screen.getByText("1 batch")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Stato"), { target: { value: "failed" } });
    await waitFor(() =>
      expect(mocks.history).toHaveBeenLastCalledWith("token", { status: "failed", tipo: "capacitas_ruolo", limit: 5 }),
    );
    fireEvent.change(screen.getByLabelText("Limite"), { target: { value: "10" } });
    await waitFor(() =>
      expect(mocks.history).toHaveBeenLastCalledWith("token", { status: "failed", tipo: "capacitas_ruolo", limit: 10 }),
    );
  });
});

describe("CatastoImportPage capacitas preview", () => {
  test("shows duplicate preview details and requires force before confirming", async () => {
    mocks.preview.mockImplementationOnce(async (_token: string, _file: File, params: { onProgress: (p: number) => void }) => {
      params.onProgress(40);
      return preview({
        is_exact_duplicate: true,
        anno_campagna: null,
        duplicate_batch: batch({ id: "dup-1", completed_at: null }),
        active_batch: batch({ filename: "attivo.xlsx", completed_at: "bad-date" }),
        warnings: ["Attenzione uno", "Attenzione due"],
        preview_items: [
          {
            key: "k1",
            change_type: "changed",
            cco: "CCO1",
            cod_comune_capacitas: 165,
            foglio: "12",
            particella: "34",
            subalterno: null,
            codice_fiscale: null,
            denominazione: null,
            changed_fields: ["foglio", "particella"],
          },
          {
            key: "k2",
            change_type: "new",
            cco: null,
            cod_comune_capacitas: null,
            foglio: null,
            particella: null,
            subalterno: null,
            codice_fiscale: null,
            denominazione: null,
            changed_fields: [],
          },
        ],
      });
    });
    const { container } = await renderPage();
    pickFile(container, "catasto-import-capacitas-file", xlsx());
    fireEvent.click(button("Analizza file"));

    expect(await screen.findByText("Preview import Capacitas")).toBeInTheDocument();
    expect(screen.getByText("Anno — · hash abcdef123456")).toBeInTheDocument();
    expect(screen.getByText("File già importato")).toBeInTheDocument();
    expect(screen.getByText(/Il file coincide con il batch dup-1 del —\./)).toHaveTextContent(
      "Attiva force solo se vuoi registrare comunque un nuovo batch.",
    );
    expect(screen.getByText("Attenzione uno")).toBeInTheDocument();
    expect(screen.getByText("Attenzione due")).toBeInTheDocument();
    expect(screen.getByText("Confronto eseguito contro il batch attivo attivo.xlsx del bad-date.")).toBeInTheDocument();
    expect(screen.getByText("165 / 12 / 34")).toBeInTheDocument();
    expect(screen.getByText("foglio, particella")).toBeInTheDocument();
    const newRow = screen.getByText("new").closest("tr");
    if (!newRow) throw new Error("missing new row");
    expect(within(newRow).getAllByText("—")).toHaveLength(3);
    expect(screen.getByText(/Upload: 40%/)).not.toHaveTextContent("esegui prima");
    expect(button("Conferma nuovo snapshot")).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByText(/Il file coincide con il batch dup-1/)).not.toHaveTextContent("Attiva force");
    expect(button("Conferma nuovo snapshot")).toBeEnabled();
  });

  test("shows a clean preview without active snapshot and keeps analysis busy state", async () => {
    const pending = deferred<CatCapacitasImportPreview>();
    mocks.preview.mockReturnValueOnce(pending.promise);
    const { container } = await renderPage();
    pickFile(container, "catasto-import-capacitas-file", xlsx());
    fireEvent.click(button("Analizza file"));

    expect(button("Analisi...")).toBeDisabled();
    await act(async () => {
      pending.resolve(preview());
    });
    expect(screen.getByText("Anno 2025 · hash abcdef123456")).toBeInTheDocument();
    expect(screen.getByText("Snapshot confrontato")).toBeInTheDocument();
    expect(screen.getByText(/Nessuno snapshot Capacitas attivo trovato/)).toBeInTheDocument();
    expect(screen.getByText(/Nessuna differenza campionata/)).toBeInTheDocument();
    expect(button("Conferma nuovo snapshot")).toBeEnabled();

    pickFile(container, "catasto-import-capacitas-file", xlsx("altro.xlsx"));
    expect(screen.queryByText("Preview import Capacitas")).not.toBeInTheDocument();
    expect(button("Conferma nuovo snapshot")).toBeDisabled();
  });

  test("blocks confirmation when the preview belongs to another file name", async () => {
    mocks.preview.mockResolvedValueOnce(preview({ filename: "diverso.xlsx" }));
    const { container } = await renderPage();
    pickFile(container, "catasto-import-capacitas-file", xlsx());
    fireEvent.click(button("Analizza file"));
    expect(await screen.findByText("Preview import Capacitas")).toBeInTheDocument();
    expect(button("Conferma nuovo snapshot")).toBeDisabled();
  });

  test.each([
    [new ApiError("forbidden", null, 403), "Permessi insufficienti: l’import richiede ruolo admin/super_admin."],
    [new ApiError("expired", null, 401), "Sessione scaduta o non valida. Accedi di nuovo e riprova."],
    [new ApiError("Workbook non valido", null, 422), "Workbook non valido"],
    [new Error("rete giu"), "rete giu"],
    ["boom", "Errore preview import"],
  ])("maps preview failure %#", async (failure, message) => {
    mocks.preview.mockRejectedValueOnce(failure);
    const { container } = await renderPage();
    pickFile(container, "catasto-import-capacitas-file", xlsx());
    fireEvent.click(button("Analizza file"));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(button("Analizza file")).toBeEnabled();
  });
});

describe("CatastoImportPage uploads", () => {
  test("confirms a capacitas snapshot with force and shows the busy overlay", async () => {
    const pending = deferred<{ batch_id: string; status: string }>();
    mocks.preview.mockResolvedValueOnce(preview({ is_exact_duplicate: true }));
    mocks.uploadCapacitas.mockImplementationOnce((_token: string, _file: File, params: { onProgress: (p: number) => void }) => {
      params.onProgress(150);
      return pending.promise;
    });
    mocks.status.mockReturnValue(new Promise(() => undefined));
    const { container } = await renderPage();
    pickFile(container, "catasto-import-capacitas-file", xlsx());
    fireEvent.click(button("Analizza file"));
    await screen.findByText("Preview import Capacitas");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Conferma nuovo snapshot"));

    expect(mocks.uploadCapacitas).toHaveBeenCalledWith("token", expect.any(File), {
      force: true,
      onProgress: expect.any(Function),
    });
    expect(screen.getByText("Caricamento Excel…")).toBeInTheDocument();
    expect(screen.getAllByText("ruoli.xlsx").length).toBeGreaterThan(0);
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(button("Upload…")).toBeDisabled();

    await act(async () => {
      pending.resolve({ batch_id: "batch-9", status: "processing" });
    });
    expect(screen.getByText("Elaborazione in corso")).toBeInTheDocument();
    expect(screen.getByText("batch-9")).toBeInTheDocument();
    expect(screen.getByText("Caricamento stato…")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento Excel…")).not.toBeInTheDocument();
    expect(mocks.status).toHaveBeenCalledWith("token", "batch-9");
  });

  test("uploads particelle shapefile with the selected SRID", async () => {
    const pending = deferred<{ batch_id: string; status: string }>();
    mocks.uploadShapefile.mockImplementationOnce((_token: string, _file: File, params: { onProgress: (p: number) => void }) => {
      params.onProgress(-5);
      return pending.promise;
    });
    const { container } = await renderPage();
    fireEvent.click(button("Particelle (ZIP)"));
    expect(screen.getByText("Snapshot operativo dei batch particelle registrati.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Analizza file" })).not.toBeInTheDocument();
    expect(screen.getByText(/Particelle \(Shapefile ZIP\) · Upload: 0%/)).not.toHaveTextContent("esegui prima");
    fireEvent.change(screen.getByLabelText(/SRID sorgente/), { target: { value: "3003" } });
    pickFile(container, "catasto-import-particelle-file", new File(["z"], "particelle.zip"));
    fireEvent.click(button("Avvia import"));

    expect(mocks.uploadShapefile).toHaveBeenCalledWith("token", expect.any(File), {
      sourceSrid: 3003,
      onProgress: expect.any(Function),
    });
    expect(screen.getByText("Caricamento shapefile…")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
    await act(async () => {
      pending.resolve({ batch_id: "batch-2", status: "processing" });
    });
    expect(screen.getByText("Elaborazione in corso")).toBeInTheDocument();
  });

  test("uploads distretti excel without force or SRID", async () => {
    const pending = deferred<{ batch_id: string; status: string }>();
    mocks.uploadDistretti.mockImplementationOnce((_token: string, _file: File, params: { onProgress: (p: number) => void }) => {
      params.onProgress(55);
      return pending.promise;
    });
    const { container } = await renderPage();
    fireEvent.click(button("Aggiorna distretti (Excel)"));
    expect(screen.getByText("Snapshot operativo dei batch distretti excel registrati.")).toBeInTheDocument();
    expect(mocks.summary).toHaveBeenLastCalledWith("token", { tipo: "distretti_excel" });
    pickFile(container, "catasto-import-distretti-file", xlsx("distretti.xlsx"));
    fireEvent.click(button("Avvia import"));

    expect(mocks.uploadDistretti).toHaveBeenCalledWith("token", expect.any(File), { onProgress: expect.any(Function) });
    expect(screen.getByText("Caricamento shapefile…")).toBeInTheDocument();
    expect(screen.getByText("55%")).toBeInTheDocument();
    const overlayName = screen.getByText("Caricamento shapefile…").nextElementSibling;
    expect(overlayName).toHaveTextContent("distretti.xlsx");

    fireEvent.click(button("Capacitas (Excel)"));
    expect(screen.getByText("Caricamento Excel…")).toBeInTheDocument();
    expect(screen.getByText("Caricamento Excel…").nextElementSibling).toHaveTextContent("");
    expect(mocks.summary).toHaveBeenLastCalledWith("token", { tipo: "capacitas_ruolo" });

    await act(async () => {
      pending.resolve({ batch_id: "batch-3", status: "processing" });
    });
    expect(screen.getByText("Elaborazione in corso")).toBeInTheDocument();
  });

  test.each([
    [new ApiError("forbidden", null, 403), "Permessi insufficienti: l’import richiede ruolo admin/super_admin."],
    [new ApiError("expired", null, 401), "Sessione scaduta o non valida. Accedi di nuovo e riprova."],
    [new ApiError("Zip non valido", null, 400), "Zip non valido"],
    [new Error("rete giu"), "rete giu"],
    [42, "Errore upload"],
  ])("maps upload failure %#", async (failure, message) => {
    mocks.uploadDistretti.mockRejectedValueOnce(failure);
    const { container } = await renderPage();
    fireEvent.click(button("Aggiorna distretti (Excel)"));
    pickFile(container, "catasto-import-distretti-file", xlsx("distretti.xlsx"));
    fireEvent.click(button("Avvia import"));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(button("Avvia import")).toBeEnabled();
    expect(screen.getByText("Carica file")).toBeInTheDocument();
  });
});

describe("CatastoImportPage polling", () => {
  async function startDistrettiUpload() {
    const view = await renderPage();
    fireEvent.click(button("Aggiorna distretti (Excel)"));
    pickFile(view.container, "catasto-import-distretti-file", xlsx("distretti.xlsx"));
    fireEvent.click(button("Avvia import"));
    await act(async () => {
      await Promise.resolve();
    });
    return view;
  }

  test("polls every two seconds and moves to the report when completed", async () => {
    vi.useFakeTimers();
    mocks.status
      .mockResolvedValueOnce(
        batch({
          tipo: "distretti_excel",
          filename: "distretti.xlsx",
          righe_totali: 20000,
          righe_importate: 5000,
          righe_anomalie: 7,
          report_json: { steps: [{ ts: "10:00", msg: "Lettura file" }] },
        }),
      )
      .mockRejectedValueOnce(new Error("timeout polling"))
      .mockRejectedValueOnce("x")
      .mockResolvedValueOnce(batch({ tipo: "distretti_excel", filename: "distretti.xlsx", status: "completed" }));
    await startDistrettiUpload();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getAllByText("distretti.xlsx").length).toBeGreaterThan(0);
    expect(screen.getByText("In lavorazione")).toBeInTheDocument();
    expect(screen.getByText("/ 20.000")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(screen.getByText("Log operazioni")).toBeInTheDocument();
    expect(screen.getByText("Lettura file")).toBeInTheDocument();
    expect(screen.getByText("Anomalie").nextElementSibling).toHaveTextContent("7");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText("timeout polling")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText("Errore polling")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.queryByText("Errore polling")).not.toBeInTheDocument();
    expect(screen.getByText("Risultato aggiornamento distretti")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(mocks.status).toHaveBeenCalledTimes(4);
  });

  test("renders zero totals without percentage and stops polling on unmount", async () => {
    vi.useFakeTimers();
    mocks.status.mockResolvedValue(batch({ tipo: "distretti_excel", righe_totali: 0, righe_importate: 0 }));
    const view = await startDistrettiUpload();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByText("Log operazioni")).not.toBeInTheDocument();
    expect(screen.queryByText(/^\//)).not.toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
    view.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(mocks.status).toHaveBeenCalledTimes(1);
  });

  test("ignores a terminal status that arrives after unmount", async () => {
    const pending = deferred<CatImportBatch>();
    mocks.status.mockReturnValueOnce(pending.promise);
    const view = await startDistrettiUpload();
    expect(mocks.status).toHaveBeenCalledTimes(1);
    view.unmount();
    await act(async () => {
      pending.resolve(batch({ status: "failed" }));
    });
    expect(mocks.status).toHaveBeenCalledTimes(1);
  });

  test("stops polling silently when the token disappears", async () => {
    vi.useFakeTimers();
    mocks.status.mockResolvedValue(batch({ tipo: "distretti_excel" }));
    await startDistrettiUpload();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mocks.status).toHaveBeenCalledTimes(1);
    mocks.token.mockReturnValue(null);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mocks.status).toHaveBeenCalledTimes(1);
  });
});

describe("CatastoImportPage typed reports", () => {
  test("renders particelle report counters and restarts the wizard", async () => {
    await openReport(
      batch({
        tipo: "shapefile",
        filename: "particelle.zip",
        status: "completed",
        report_json: {
          righe_staging: 10,
          records_inserted_current: 9,
          records_history_written: 8,
          records_deduped_unique: 7,
        },
      }),
    );
    expect(screen.getByText("Risultato import particelle")).toBeInTheDocument();
    expect(screen.getByText("Righe staging").nextElementSibling).toHaveTextContent("10");
    expect(screen.getByText("Particelle inserite").nextElementSibling).toHaveTextContent("9");
    expect(screen.getByText("Storico aggiornato").nextElementSibling).toHaveTextContent("8");
    expect(screen.getByText("Deduplicate uniche").nextElementSibling).toHaveTextContent("7");
    expect(screen.getByText("Ultimi batch particelle eseguiti dal modulo Catasto.")).toBeInTheDocument();
    expect(screen.queryByText("Sintesi batch")).not.toBeInTheDocument();
    expect(mocks.report).toHaveBeenCalledWith("token", "batch-1", { tipo: undefined, page: 1, pageSize: 50 });

    fireEvent.click(button("Nuovo import"));
    expect(screen.getByText("Carica file")).toBeInTheDocument();
    expect(screen.getByText("Nessun file selezionato")).toBeInTheDocument();
  });

  test("renders particelle report zeros when report_json is missing", async () => {
    await openReport(batch({ tipo: "shapefile", filename: "vuoto.zip", report_json: null }));
    expect(screen.getByText("Righe staging").nextElementSibling).toHaveTextContent("0");
    expect(screen.getByText("Deduplicate uniche").nextElementSibling).toHaveTextContent("0");
  });

  test("renders distretti shapefile report counters and restarts the wizard", async () => {
    await openReport(
      batch({
        tipo: "shapefile_distretti",
        filename: "distretti.zip",
        report_json: {
          distretti_validi: 1,
          distretti_inseriti: 2,
          distretti_aggiornati: 3,
          distretti_versionati: 4,
          distretti_invariati: 5,
          distretti_assenti_nello_snapshot: 6,
          righe_scartate_senza_numero: 7,
          righe_scartate_senza_geometria: 8,
        },
      }),
    );
    expect(screen.getByText("Risultato import distretti")).toBeInTheDocument();
    expect(screen.getByText("Distretti validi").nextElementSibling).toHaveTextContent("1");
    expect(screen.getByText("Inseriti").nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText("Aggiornati").nextElementSibling).toHaveTextContent("3");
    expect(screen.getByText("Versionati").nextElementSibling).toHaveTextContent("4");
    expect(screen.getByText("Invariati").nextElementSibling).toHaveTextContent("5");
    expect(screen.getByText("Assenti nello snapshot").nextElementSibling).toHaveTextContent("6");
    expect(screen.getByText("Righe scartate").nextElementSibling).toHaveTextContent("7 / 8");
    expect(screen.getByText("Ultimi batch distretti eseguiti dal modulo Catasto.")).toBeInTheDocument();
    fireEvent.click(button("Nuovo import"));
    expect(screen.getByText("Carica file")).toBeInTheDocument();
  });

  test("renders distretti shapefile zeros when report_json is missing", async () => {
    await openReport(batch({ tipo: "shapefile_distretti", filename: "d0.zip", report_json: null }));
    expect(screen.getByText("Distretti validi").nextElementSibling).toHaveTextContent("0");
    expect(screen.getByText("Righe scartate").nextElementSibling).toHaveTextContent("0 / 0");
  });

  test("renders distretti excel report with detected lists and restarts the wizard", async () => {
    await openReport(
      batch({
        tipo: "distretti_excel",
        filename: "distretti.xlsx",
        report_json: {
          righe_totali: 100,
          righe_univoche: 90,
          particelle_aggiornate: 80,
          particelle_invariate: 70,
          righe_senza_match_particella: 6,
          righe_scartate_comune_non_risolto: 5,
          righe_duplicate_collassate: 4,
          righe_duplicate_conflitto: 3,
          distretti_creati: 2,
          history_written: 1,
          distretti_rilevati: ["8", "", 11, "08"],
          comuni_rilevati: ["Oristano", "Arborea"],
        },
      }),
    );
    expect(screen.getByText("Risultato aggiornamento distretti")).toBeInTheDocument();
    expect(screen.getByText("Righe Excel").nextElementSibling).toHaveTextContent("100");
    expect(screen.getByText("Chiavi univoche").nextElementSibling).toHaveTextContent("90");
    expect(screen.getByText("Particelle aggiornate").nextElementSibling).toHaveTextContent("80");
    expect(screen.getByText("Invariate").nextElementSibling).toHaveTextContent("70");
    expect(screen.getAllByText("Senza match")[0].nextElementSibling).toHaveTextContent("6");
    expect(screen.getByText("Comuni non risolti").nextElementSibling).toHaveTextContent("5");
    expect(screen.getAllByText("Duplicati collassati")[0].nextElementSibling).toHaveTextContent("4");
    expect(screen.getAllByText("Duplicati in conflitto")[0].nextElementSibling).toHaveTextContent("3");
    expect(screen.getByText("Distretti creati").nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText("Storico scritto").nextElementSibling).toHaveTextContent("1");
    expect(screen.getByText("Distretti rilevati").nextElementSibling).toHaveTextContent("8, 08");
    expect(screen.getByText("Comuni rilevati").nextElementSibling).toHaveTextContent("Oristano, Arborea");
    expect(screen.getByText("Ultimi batch distretti excel eseguiti dal modulo Catasto.")).toBeInTheDocument();
    fireEvent.click(button("Nuovo import"));
    expect(screen.getByText("Carica file")).toBeInTheDocument();
  });

  test("renders distretti excel placeholders when report_json is missing", async () => {
    await openReport(batch({ tipo: "distretti_excel", filename: "x.xlsx", report_json: null }));
    expect(screen.getByText("Righe Excel").nextElementSibling).toHaveTextContent("0");
    expect(screen.getByText("Storico scritto").nextElementSibling).toHaveTextContent("0");
    expect(screen.getByText("Distretti rilevati").nextElementSibling).toHaveTextContent("—");
    expect(screen.getByText("Comuni rilevati").nextElementSibling).toHaveTextContent("—");
  });

  test("shows the batch failure banner with explicit and default messages", async () => {
    const view = await openReport(batch({ status: "failed", errore: "Foglio mancante" }));
    expect(screen.getByText("Import fallito")).toBeInTheDocument();
    expect(screen.getByText("Foglio mancante")).toBeInTheDocument();
    view.unmount();

    await openReport(batch({ status: "failed", errore: null }));
    expect(screen.getByText("Il batch di import e terminato in errore.")).toBeInTheDocument();
  });
});

describe("CatastoImportPage generic anomaly report", () => {
  test("renders summary, counters, preview and paginated anomaly list", async () => {
    mocks.report
      .mockResolvedValueOnce(
        reportList([
          anomalia("a1", { tipo: "VAL-01", severita: "error" }),
          anomalia("a2", { tipo: "VAL-02", descrizione: null, anno_campagna: null }),
        ]),
      )
      .mockResolvedValue(reportList([]));
    await openReport(
      batch({
        status: "completed",
        report_json: {
          anno_campagna: 2025,
          righe_totali: 10,
          righe_importate: 8,
          righe_con_anomalie: 2,
          distretti_rilevati: [8, 11],
          comuni_rilevati: ["Oristano"],
          anomalie: {
            "VAL-01": { count: 1 },
            "VAL-02": { count: 5 },
            "VAL-03": { altro: true },
            "VAL-04": null,
          },
          preview_anomalie: [
            { riga: 4, tipo: "VAL-02", cf: "RSSMRA", dati: { a: 1 }, extra: 3, quarto: "nascosto" },
            { riga: "x" },
          ],
        },
      }),
    );

    expect(screen.getByText("Sintesi batch")).toBeInTheDocument();
    expect(screen.getByText("Anno campagna").nextElementSibling).toHaveTextContent("2025");
    expect(screen.getByText("Righe totali").nextElementSibling).toHaveTextContent("10");
    expect(screen.getByText("Righe importate").nextElementSibling).toHaveTextContent("8");
    expect(screen.getByText("Con anomalie").nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText("Distretti rilevati").nextElementSibling).toHaveTextContent("8, 11");
    expect(screen.getByText("Comuni rilevati").nextElementSibling).toHaveTextContent("Oristano");
    expect(screen.getAllByText("Completato").length).toBeGreaterThanOrEqual(2);

    const counterButtons = screen
      .getAllByRole("button")
      .filter((element) => /^VAL-0\d\d+$/.test(element.textContent ?? ""));
    expect(counterButtons.map((element) => element.textContent)).toEqual(["VAL-025", "VAL-011", "VAL-030", "VAL-040"]);

    expect(screen.getByText("cf=RSSMRA · dati={\"a\":1} · extra=3")).toBeInTheDocument();
    const fallbackRow = screen.getByText("4").closest("tbody")?.querySelectorAll("tr")[1];
    if (!fallbackRow) throw new Error("missing preview fallback row");
    expect(Array.from(fallbackRow.querySelectorAll("td")).map((cell) => cell.textContent)).toEqual(["—", "—", "—"]);

    expect(await screen.findByText("Descrizione a1")).toBeInTheDocument();
    const anomalyList = screen.getByText("Lista anomalie").closest("article");
    if (!anomalyList) throw new Error("missing anomaly list");
    const secondRow = within(anomalyList).getByText("VAL-02", { selector: "td" }).closest("tr");
    if (!secondRow) throw new Error("missing anomaly row");
    expect(within(secondRow).getAllByText("—")).toHaveLength(2);
    expect(screen.getByText("tutti")).toBeInTheDocument();
    expect(button("Prev")).toBeDisabled();

    fireEvent.click(counterButtons[0]);
    await waitFor(() =>
      expect(mocks.report).toHaveBeenLastCalledWith("token", "batch-1", { tipo: "VAL-02", page: 1, pageSize: 50 }),
    );
    expect(within(anomalyList).getByText("Filtro tipo:")).toHaveTextContent("Filtro tipo: VAL-02");
    expect(await screen.findByText("Nessuna anomalia")).toBeInTheDocument();

    fireEvent.click(button("Next"));
    await waitFor(() =>
      expect(mocks.report).toHaveBeenLastCalledWith("token", "batch-1", { tipo: "VAL-02", page: 2, pageSize: 50 }),
    );
    expect(button("Prev")).toBeEnabled();
    fireEvent.click(button("Prev"));
    await waitFor(() =>
      expect(mocks.report).toHaveBeenLastCalledWith("token", "batch-1", { tipo: "VAL-02", page: 1, pageSize: 50 }),
    );
    fireEvent.click(button("Next"));
    fireEvent.click(button("Mostra tutte"));
    await waitFor(() =>
      expect(mocks.report).toHaveBeenLastCalledWith("token", "batch-1", { tipo: undefined, page: 1, pageSize: 50 }),
    );
    expect(screen.getByText("tutti")).toBeInTheDocument();
  });

  test("renders empty summary, counters and preview when report_json is missing", async () => {
    mocks.report.mockReturnValue(new Promise(() => undefined));
    await openReport(batch({ tipo: "altro", filename: "altro.bin", report_json: null }));
    expect(screen.getByText("Sintesi non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessun contatore disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessuna preview")).toBeInTheDocument();
    expect(screen.getByText("Caricamento lista anomalie…")).toBeInTheDocument();
    expect(screen.getByText("Ultimi batch import eseguiti dal modulo Catasto.")).toBeInTheDocument();
    expect(mocks.summary).toHaveBeenLastCalledWith("token", { tipo: "altro" });
  });

  test("handles partial report_json payloads with fallbacks", async () => {
    await openReport(
      batch({
        report_json: {
          anno_campagna: 0,
          distretti_rilevati: ["", "7"],
          anomalie: "non-oggetto",
          preview_anomalie: "non-lista",
        },
      }),
    );
    expect(screen.getByText("Anno campagna").nextElementSibling).toHaveTextContent("—");
    expect(screen.getByText("Righe totali").nextElementSibling).toHaveTextContent("0");
    expect(screen.getByText("Distretti rilevati").nextElementSibling).toHaveTextContent("7");
    expect(screen.getByText("Comuni rilevati").nextElementSibling).toHaveTextContent("—");
    expect(screen.getByText("Nessun contatore disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessuna preview")).toBeInTheDocument();
  });

  test("handles missing detected lists and empty anomaly maps", async () => {
    await openReport(batch({ report_json: { distretti_rilevati: "8", anomalie: null } }));
    expect(screen.getByText("Distretti rilevati").nextElementSibling).toHaveTextContent("—");
    expect(screen.getByText("Nessun contatore disponibile")).toBeInTheDocument();
  });

  test("counts zero for primitive, array and non-numeric anomaly payloads", async () => {
    await openReport(
      batch({
        report_json: {
          anomalie: {
            "P-01": 9,
            "P-02": "count",
            "P-03": true,
            "P-04": { count: "7" },
            "P-05": { count: 3 },
            "P-06": [],
            "P-07": { count: Number.NaN },
          },
        },
      }),
    );
    const counterButtons = screen
      .getAllByRole("button")
      .filter((element) => /^P-0\d\d+$/.test(element.textContent ?? ""));
    expect(counterButtons.map((element) => element.textContent)).toEqual([
      "P-053",
      "P-010",
      "P-020",
      "P-030",
      "P-040",
      "P-060",
      "P-070",
    ]);
  });

  test("caps the preview to fifty anomalies", async () => {
    const rows = Array.from({ length: 55 }, (_, index) => ({ riga: index + 1, tipo: "VAL" }));
    await openReport(batch({ report_json: { preview_anomalie: rows } }));
    const table = screen.getByText("Preview (prime 50)").closest("article")?.querySelector("tbody");
    if (!table) throw new Error("missing preview table");
    expect(table.querySelectorAll("tr")).toHaveLength(50);
  });

  test.each([
    [new Error("report giu"), "report giu"],
    [null, "Errore caricamento report anomalie"],
  ])("maps report loading failure %#", async (failure, message) => {
    mocks.report.mockRejectedValueOnce(failure);
    await openReport(batch());
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  test("does not load the report without a token after reopening", async () => {
    mocks.history.mockResolvedValue([batch()]);
    await renderPage();
    await screen.findByText("ruoli.xlsx");
    mocks.token.mockReturnValue(null);
    fireEvent.click(button("Apri report"));
    expect(screen.getByText("Sintesi batch")).toBeInTheDocument();
    expect(mocks.report).not.toHaveBeenCalled();
  });
});
