import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CatastoBatchDetailPage from "@/app/catasto/batches/[id]/page";
import * as api from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { ElaborazioneBatchDetail } from "@/types/api";

const nav = vi.hoisted(() => ({ id: "batch" as string | undefined, pathname: "/catasto/batches/batch" }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: nav.id }),
  usePathname: () => nav.pathname,
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title, breadcrumb }: { children: ReactNode; title: string; breadcrumb: string }) => (
    <main>
      <h1>{title}</h1>
      <nav>{breadcrumb}</nav>
      {children}
    </main>
  ),
}));
vi.mock("@/components/catasto/module-chrome", () => ({
  CatastoHero: ({ badge, title, actions, children }: { badge: ReactNode; title: string; actions: ReactNode; children: ReactNode }) => (
    <section data-testid="hero">
      <div>{badge}</div>
      <h2>{title}</h2>
      <div data-testid="hero-actions">{actions}</div>
      {children}
    </section>
  ),
  CatastoMiniStat: ({ eyebrow, value, description, tone }: { eyebrow: string; value: ReactNode; description: string; tone?: string }) => (
    <div data-testid={`stat-${eyebrow}`} data-tone={tone ?? "unset"}>
      {value} | {description}
    </div>
  ),
  CatastoNoticeCard: ({ title, description, tone }: { title: string; description: string; tone?: string }) => (
    <div data-testid="notice" data-tone={tone ?? "unset"}>
      {title}: {description}
    </div>
  ),
  CatastoPanelHeader: ({ badge, title, description, actions }: { badge: ReactNode; title: string; description: string; actions: ReactNode }) => (
    <header>
      <div>{badge}</div>
      <h3>{title}</h3>
      <p data-testid="panel-description">{description}</p>
      {actions}
    </header>
  ),
}));
vi.mock("@/components/catasto/captcha-dialog", () => ({
  CaptchaDialog: (props: {
    busy: boolean; imageUrl: string | null; open: boolean; requestLabel: string | null;
    onSolve: (value: string) => Promise<void>; onSkip: () => Promise<void>;
  }) => (
    <div data-testid="captcha" data-busy={String(props.busy)} data-open={String(props.open)}>
      <span data-testid="captcha-image">{props.imageUrl ?? "no-image"}</span>
      <span data-testid="captcha-label">{props.requestLabel ?? "no-label"}</span>
      <button onClick={() => void props.onSolve("abc")} type="button">stub-solve</button>
      <button onClick={() => void props.onSkip()} type="button">stub-skip</button>
    </div>
  ),
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: vi.fn() }));
vi.mock("@/lib/api", () => ({
  cancelElaborazioneBatch: vi.fn(),
  createElaborazioneBatchWebSocket: vi.fn(),
  downloadElaborazioneBatchZipBlob: vi.fn(),
  fetchElaborazioneCaptchaImageBlob: vi.fn(),
  getElaborazioneBatch: vi.fn(),
  retryFailedElaborazioneBatch: vi.fn(),
  solveElaborazioneCaptcha: vi.fn(),
  skipElaborazioneCaptcha: vi.fn(),
  startElaborazioneBatch: vi.fn(),
}));

type Request = ElaborazioneBatchDetail["requests"][number];
function request(row: number, overrides: Partial<Request> = {}): Request {
  return {
    id: `r${row}`, batch_id: "batch", user_id: 1, row_index: row, search_mode: "immobile",
    comune: `Comune ${row}`, comune_codice: "G113", catasto: "Terreni", sezione: null,
    foglio: "1", particella: "2", subalterno: null, tipo_visura: "Completa",
    subject_kind: null, subject_id: null, request_type: null, intestazione: null,
    status: "completed", current_operation: null, error_message: null, attempts: 1,
    sister_credential_id: "c1", sister_remote_request_id: null, sister_remote_state: null,
    retry_not_before: null, last_error_code: null, captcha_image_path: null,
    captcha_requested_at: null, captcha_expires_at: null, captcha_skip_requested: false,
    artifact_dir: null, document_id: null, created_at: "2026-09-07T10:00:00Z",
    processed_at: null, ...overrides,
  };
}
function batch(overrides: Partial<ElaborazioneBatchDetail> = {}): ElaborazioneBatchDetail {
  return {
    id: "batch", user_id: 1, name: "Batch/test", status: "failed", total_items: 2,
    completed_items: 1, failed_items: 1, skipped_items: 0, not_found_items: 0,
    source_filename: null, current_operation: "Lavoro in corso", report_json_path: null, report_md_path: null,
    created_at: "2026-09-07T10:00:00Z", started_at: null, completed_at: null,
    requests: [request(1)], statistics: null, ...overrides,
  } as ElaborazioneBatchDetail;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
async function flush() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

let current: ElaborazioneBatchDetail;
let socket: { onmessage: null | (() => void); close: ReturnType<typeof vi.fn> };

async function open(overrides: Partial<ElaborazioneBatchDetail> = {}) {
  current = batch(overrides);
  const view = render(<CatastoBatchDetailPage />);
  await flush();
  return view;
}
async function push(next: ElaborazioneBatchDetail) {
  current = next;
  act(() => socket.onmessage?.());
  await flush();
}
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.resetAllMocks();
  nav.id = "batch";
  nav.pathname = "/catasto/batches/batch";
  vi.mocked(getStoredAccessToken).mockReturnValue("token");
  socket = { onmessage: null, close: vi.fn() };
  vi.mocked(api.createElaborazioneBatchWebSocket).mockReturnValue(socket as unknown as WebSocket);
  vi.mocked(api.getElaborazioneBatch).mockImplementation(async () => current);
  vi.mocked(api.fetchElaborazioneCaptchaImageBlob).mockResolvedValue(new Blob(["png"]));
  vi.mocked(api.downloadElaborazioneBatchZipBlob).mockResolvedValue(new Blob(["zip"]));
  let url = 0;
  URL.createObjectURL = vi.fn(() => `blob:url-${++url}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("CatastoBatchDetailPage characterization (R267)", () => {
  it("renders the loading state and stays idle without token or batch id", async () => {
    vi.mocked(getStoredAccessToken).mockReturnValue(null);
    await open();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dettaglio batch Catasto");
    expect(screen.getByText("Catasto / Batch detail")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Monitor realtime del batch Catasto");
    expect(screen.getByText("Caricamento batch in corso.")).toBeInTheDocument();
    expect(screen.getByTestId("stat-Stato")).toHaveTextContent("Caricamento | Recupero stato batch");
    expect(screen.getByTestId("stat-Stato")).toHaveAttribute("data-tone", "default");
    expect(screen.getByTestId("stat-Totale")).toHaveTextContent("0 | Righe inserite nel lotto.");
    expect(screen.getByTestId("stat-Completate")).toHaveTextContent("0 | 0 fallite · 0 saltate");
    expect(screen.getByTestId("stat-Completate")).toHaveAttribute("data-tone", "default");
    expect(screen.getByTestId("stat-CAPTCHA")).toHaveTextContent("Nessuno");
    expect(screen.getByTestId("notice")).toHaveTextContent("Canale realtime: Ogni aggiornamento ricevuto dal websocket forza un refresh del dettaglio batch.");
    expect(screen.getByTestId("notice")).toHaveAttribute("data-tone", "unset");
    expect(screen.getByTestId("captcha")).toHaveAttribute("data-open", "false");
    expect(screen.getByTestId("captcha-label")).toHaveTextContent("no-label");
    expect(api.getElaborazioneBatch).not.toHaveBeenCalled();
    expect(api.createElaborazioneBatchWebSocket).not.toHaveBeenCalled();

    nav.id = undefined;
    vi.mocked(getStoredAccessToken).mockReturnValue("token");
    render(<CatastoBatchDetailPage />);
    await flush();
    expect(api.getElaborazioneBatch).not.toHaveBeenCalled();
    expect(api.createElaborazioneBatchWebSocket).not.toHaveBeenCalled();
  });

  it("uses elaborazioni labels and renders batch details, rows and stats", async () => {
    nav.pathname = "/elaborazioni/batches/batch";
    await open({
      status: "completed", completed_items: 2, failed_items: 0, skipped_items: 3, current_operation: null,
      requests: [request(1, { subalterno: "7", tipo_visura: "Sintetica", current_operation: "Download", error_message: "Boom" }), request(2)],
    });
    expect(api.getElaborazioneBatch).toHaveBeenCalledWith("token", "batch");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dettaglio elaborazione");
    expect(screen.getByText("Elaborazioni / Dettaglio batch")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Batch/test");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Batch/test");
    expect(screen.getByTestId("stat-Stato")).toHaveTextContent("completed | Recupero stato batch");
    expect(screen.getByTestId("stat-Stato")).toHaveAttribute("data-tone", "success");
    expect(screen.getByTestId("stat-Totale")).toHaveTextContent("2 | Righe inserite nel lotto.");
    expect(screen.getByTestId("stat-Completate")).toHaveTextContent("2 | 0 fallite · 3 saltate");
    expect(screen.getByTestId("stat-Completate")).toHaveAttribute("data-tone", "success");
    expect(screen.getByTestId("panel-description").textContent).toMatch(/^Creato .+ · Avvio .+ · Chiusura .+$/);
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent("Comune 1");
    expect(rows[1]).toHaveTextContent("Fg.1 Part.2 Sub.7");
    expect(rows[1]).toHaveTextContent("Sintetica");
    expect(rows[1]).toHaveTextContent("Download");
    expect(rows[1]).toHaveTextContent("Boom");
    expect(rows[2]).toHaveTextContent("Fg.1 Part.2Completa");
    expect(screen.getByText("Avanzamento batch")).toBeInTheDocument();
    expect(button("Avvia batch")).toBeDisabled();
    expect(button("Scarica tutti i PDF (ZIP)")).toBeEnabled();
    expect(button("Riprova richieste fallite")).toBeDisabled();
    expect(button("Annulla batch")).toBeDisabled();
  });

  it.each([
    ["pending", 0, 0, "default", { start: true, retry: false, cancel: true, download: false }],
    ["processing", 1, 1, "default", { start: false, retry: false, cancel: true, download: true }],
    ["failed", 0, 2, "warning", { start: true, retry: true, cancel: true, download: false }],
    ["cancelled", 0, 1, "default", { start: true, retry: true, cancel: false, download: false }],
  ] as const)("derives actions for status %s", async (status, completed, failed, tone, enabled) => {
    await open({ status, completed_items: completed, failed_items: failed, name: null });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Monitor realtime del batch Catasto");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("batch");
    expect(screen.getByTestId("stat-Stato")).toHaveAttribute("data-tone", tone);
    expect(screen.getByTestId("stat-Stato")).toHaveTextContent(`${status} | Lavoro in corso`);
    expect(button("Avvia batch").hasAttribute("disabled")).toBe(!enabled.start);
    expect(button("Riprova richieste fallite").hasAttribute("disabled")).toBe(!enabled.retry);
    expect(button("Annulla batch").hasAttribute("disabled")).toBe(!enabled.cancel);
    expect(button("Scarica tutti i PDF (ZIP)").hasAttribute("disabled")).toBe(!enabled.download);
  });

  it("shows load errors with Error message or fallback and clears them on success", async () => {
    vi.mocked(api.getElaborazioneBatch).mockRejectedValueOnce(new Error("load failed"));
    await open();
    expect(screen.getByTestId("notice")).toHaveTextContent("Errore batch: load failed");
    expect(screen.getByTestId("notice")).toHaveAttribute("data-tone", "danger");
    vi.mocked(api.getElaborazioneBatch).mockRejectedValueOnce("offline");
    act(() => socket.onmessage?.());
    await flush();
    expect(screen.getByTestId("notice")).toHaveTextContent("Errore batch: Errore caricamento batch");
    await push(batch());
    expect(screen.getByTestId("notice")).toHaveTextContent("Canale realtime");
  });

  it("refreshes on websocket messages, closes on unmount and tolerates a missing socket", async () => {
    const view = await open();
    expect(api.createElaborazioneBatchWebSocket).toHaveBeenCalledWith("batch", "token");
    await push(batch({ name: "Nuovo nome" }));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Nuovo nome");
    view.unmount();
    expect(socket.close).toHaveBeenCalledTimes(1);

    vi.mocked(api.createElaborazioneBatchWebSocket).mockReturnValue(null);
    const second = await open();
    expect(screen.getAllByRole("heading", { level: 2 }).at(-1)).toHaveTextContent("Batch/test");
    second.unmount();
  });

  it("loads the CAPTCHA image, shows the warning notice and blocking panel, and revokes URLs", async () => {
    const captcha = request(3, { status: "awaiting_captcha", subalterno: "9", comune: "Arborea", foglio: "4", particella: "5" });
    const view = await open({ requests: [request(1), captcha] });
    await flush();
    expect(api.fetchElaborazioneCaptchaImageBlob).toHaveBeenCalledWith("token", "r3");
    expect(screen.getByTestId("captcha-image")).toHaveTextContent("blob:url-1");
    expect(screen.getByTestId("captcha")).toHaveAttribute("data-open", "true");
    expect(screen.getByTestId("captcha-label")).toHaveTextContent("Arborea · Fg.4 Part.5");
    expect(screen.getByTestId("notice")).toHaveTextContent("Intervento richiesto: CAPTCHA aperto per Arborea · Fg.4 Part.5.");
    expect(screen.getByTestId("notice")).toHaveAttribute("data-tone", "warning");
    expect(screen.getByTestId("stat-CAPTCHA")).toHaveTextContent("Aperto");
    expect(screen.getByTestId("stat-CAPTCHA")).toHaveAttribute("data-tone", "warning");
    expect(screen.getByText("CAPTCHA attualmente bloccante")).toBeInTheDocument();
    expect(screen.getByText(/Arborea · Fg\.4 Part\.5 Sub\.9\. Inserisci il codice/)).toBeInTheDocument();

    await push(batch({ requests: [request(1), { ...captcha }] }));
    await flush();
    expect(screen.getByTestId("captcha-image")).toHaveTextContent("blob:url-2");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:url-1");

    await push(batch({ requests: [request(1), { ...captcha, subalterno: null }] }));
    await flush();
    expect(screen.getByText(/Arborea · Fg\.4 Part\.5\. Inserisci il codice/)).toBeInTheDocument();

    await push(batch({ requests: [request(1)] }));
    expect(screen.getByTestId("captcha-image")).toHaveTextContent("no-image");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:url-3");
    expect(screen.queryByText("CAPTCHA attualmente bloccante")).not.toBeInTheDocument();

    await push(batch({ requests: [{ ...captcha }] }));
    await flush();
    expect(screen.getByTestId("captcha-image")).toHaveTextContent("blob:url-4");
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:url-4");
  });

  it("handles CAPTCHA image errors and ignores results after cancellation", async () => {
    const captcha = request(3, { status: "awaiting_captcha" });
    vi.mocked(api.fetchElaborazioneCaptchaImageBlob).mockRejectedValueOnce(new Error("image failed"));
    await open({ requests: [captcha] });
    await flush();
    expect(screen.getByTestId("notice")).toHaveTextContent("Errore batch: image failed");
    expect(screen.getByTestId("captcha-image")).toHaveTextContent("no-image");

    vi.mocked(api.fetchElaborazioneCaptchaImageBlob).mockResolvedValueOnce(new Blob(["ok"]));
    await push(batch({ requests: [{ ...captcha }] }));
    await flush();
    expect(screen.getByTestId("captcha-image")).toHaveTextContent("blob:url-1");

    vi.mocked(api.fetchElaborazioneCaptchaImageBlob).mockRejectedValueOnce("offline");
    await push(batch({ requests: [{ ...captcha }] }));
    await flush();
    expect(screen.getByTestId("notice")).toHaveTextContent("Errore batch: Errore caricamento immagine CAPTCHA");
    expect(screen.getByTestId("captcha-image")).toHaveTextContent("no-image");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:url-1");

    const late = deferred<Blob>();
    const lateError = deferred<Blob>();
    vi.mocked(api.fetchElaborazioneCaptchaImageBlob).mockReturnValueOnce(late.promise).mockReturnValueOnce(lateError.promise);
    const revokeCalls = vi.mocked(URL.revokeObjectURL).mock.calls.length;
    await push(batch({ requests: [{ ...captcha }] }));
    await push(batch({ requests: [{ ...captcha }] }));
    await act(async () => { late.resolve(new Blob(["late"])); });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:url-2");
    expect(vi.mocked(URL.revokeObjectURL).mock.calls.length).toBe(revokeCalls + 1);
    await push(batch({ requests: [] }));
    await act(async () => { lateError.reject(new Error("too late")); });
    expect(screen.queryByText(/too late/)).not.toBeInTheDocument();
    expect(screen.getByTestId("captcha-image")).toHaveTextContent("no-image");
  });

  it.each([
    ["solve", "stub-solve", api.solveElaborazioneCaptcha, ["token", "r3", "abc"], "Errore invio CAPTCHA"],
    ["skip", "stub-skip", api.skipElaborazioneCaptcha, ["token", "r3"], "Errore skip CAPTCHA"],
  ] as const)("handles CAPTCHA %s with busy state, errors and guards", async (_label, name, method, args, fallback) => {
    await open({ requests: [] });
    fireEvent.click(button(name));
    await flush();
    expect(method).not.toHaveBeenCalled();

    await push(batch({ requests: [request(3, { status: "awaiting_captcha" })] }));
    const pending = deferred<never>();
    vi.mocked(method).mockReturnValueOnce(pending.promise);
    const calls = vi.mocked(api.getElaborazioneBatch).mock.calls.length;
    fireEvent.click(button(name));
    expect(screen.getByTestId("captcha")).toHaveAttribute("data-busy", "true");
    await act(async () => pending.resolve(undefined as never));
    await flush();
    expect(method).toHaveBeenCalledWith(...args);
    expect(api.getElaborazioneBatch).toHaveBeenCalledTimes(calls + 1);
    expect(screen.getByTestId("captcha")).toHaveAttribute("data-busy", "false");

    for (const error of [new Error("captcha failed"), "offline"]) {
      vi.mocked(method).mockRejectedValueOnce(error);
      fireEvent.click(button(name));
      await flush();
      expect(screen.getByTestId("notice")).toHaveTextContent(`Errore batch: ${error instanceof Error ? error.message : fallback}`);
      expect(screen.getByTestId("captcha")).toHaveAttribute("data-busy", "false");
    }

    vi.mocked(getStoredAccessToken).mockReturnValue(null);
    fireEvent.click(button(name));
    await flush();
    expect(method).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["start", "Avvia batch", "Avvio...", api.startElaborazioneBatch, "Errore avvio batch", { status: "pending" }],
    ["retry", "Riprova richieste fallite", "Retry...", api.retryFailedElaborazioneBatch, "Errore retry batch", { status: "failed", failed_items: 1 }],
    ["cancel", "Annulla batch", "Annullamento...", api.cancelElaborazioneBatch, "Errore annullamento batch", { status: "processing", failed_items: 0 }],
  ] as const)("runs the %s batch action with busy state, reload, errors and token guard", async (_label, name, busyName, method, fallback, overrides) => {
    await open(overrides);
    const pending = deferred<never>();
    vi.mocked(method).mockReturnValueOnce(pending.promise);
    const calls = vi.mocked(api.getElaborazioneBatch).mock.calls.length;
    fireEvent.click(button(name));
    expect(button(busyName)).toBeDisabled();
    await act(async () => pending.resolve(undefined as never));
    await flush();
    expect(method).toHaveBeenCalledWith("token", "batch");
    expect(api.getElaborazioneBatch).toHaveBeenCalledTimes(calls + 1);
    expect(button(name)).toBeEnabled();

    for (const error of [new Error(`${name} failed`), "offline"]) {
      vi.mocked(method).mockRejectedValueOnce(error);
      fireEvent.click(button(name));
      await flush();
      expect(screen.getByTestId("notice")).toHaveTextContent(`Errore batch: ${error instanceof Error ? error.message : fallback}`);
    }

    vi.mocked(method).mockResolvedValueOnce(undefined as never);
    fireEvent.click(button(name));
    await flush();
    expect(screen.getByTestId("notice")).toHaveTextContent("Canale realtime");

    vi.mocked(getStoredAccessToken).mockReturnValue(null);
    fireEvent.click(button(name));
    await flush();
    expect(method).toHaveBeenCalledTimes(4);
  });

  it("downloads the batch ZIP with a sanitized name, id fallback, errors and token guard", async () => {
    vi.useFakeTimers();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const names: string[] = [];
    click.mockImplementation(function (this: HTMLAnchorElement) { names.push(`${this.download}|${this.href}`); });
    await open({ name: "Lotto/2026/a" });
    const pending = deferred<Blob>();
    vi.mocked(api.downloadElaborazioneBatchZipBlob).mockReturnValueOnce(pending.promise);
    fireEvent.click(button("Scarica tutti i PDF (ZIP)"));
    expect(button("Preparazione ZIP...")).toBeDisabled();
    await act(async () => pending.resolve(new Blob(["zip"])));
    expect(api.downloadElaborazioneBatchZipBlob).toHaveBeenCalledWith("token", "batch");
    expect(names).toEqual(["Lotto-2026-a.zip|blob:url-1"]);
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith("blob:url-1");
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:url-1");
    expect(button("Scarica tutti i PDF (ZIP)")).toBeEnabled();

    for (const error of [new Error("zip failed"), "offline"]) {
      vi.mocked(api.downloadElaborazioneBatchZipBlob).mockRejectedValueOnce(error);
      fireEvent.click(button("Scarica tutti i PDF (ZIP)"));
      await flush();
      expect(screen.getByTestId("notice")).toHaveTextContent(`Errore batch: ${error instanceof Error ? error.message : "Errore download ZIP batch"}`);
    }

    await push(batch({ name: null, id: "id/7" }));
    fireEvent.click(button("Scarica tutti i PDF (ZIP)"));
    await flush();
    expect(names.at(-1)).toBe("id-7.zip|blob:url-2");
    expect(screen.getByTestId("notice")).toHaveTextContent("Canale realtime");

    vi.mocked(getStoredAccessToken).mockReturnValue(null);
    fireEvent.click(button("Scarica tutti i PDF (ZIP)"));
    await flush();
    expect(api.downloadElaborazioneBatchZipBlob).toHaveBeenCalledTimes(4);
  });
});
