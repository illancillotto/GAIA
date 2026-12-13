import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniBonificaSyncWorkspace } from "@/components/elaborazioni/bonifica-sync-workspace";
import type {
  BonificaOristaneseCredential,
  BonificaSyncEntityStatus,
  BonificaSyncStatusResponse,
  CurrentUser,
} from "@/types/api";

const apiMocks = vi.hoisted(() => ({
  deleteBonificaSyncJob: vi.fn(),
  getBonificaSyncStatus: vi.fn(),
  getCurrentUser: vi.fn(),
  listBonificaOristaneseCredentials: vi.fn(),
  runBonificaSync: vi.fn(),
}));
const authMocks = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/lib/auth", () => authMocks);
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title, requiredModule }: { children: ReactNode; title: string; requiredModule: string }) => (
    <main data-testid="protected-page" data-module={requiredModule}>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

function user(role: string): CurrentUser {
  return { id: 1, username: "op", email: "op@example.test", role, is_active: true, module_ruolo: false, module_presenze: false, enabled_modules: [] } as unknown as CurrentUser;
}

function credential(overrides: Partial<BonificaOristaneseCredential> = {}): BonificaOristaneseCredential {
  return {
    id: 1,
    label: "Pool",
    login_identifier: "pool",
    remember_me: false,
    active: true,
    last_used_at: null,
    last_authenticated_url: null,
    last_error: null,
    consecutive_failures: 0,
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T08:00:00Z",
    ...overrides,
  };
}

function entityStatus(entity: string, overrides: Partial<BonificaSyncEntityStatus> = {}): BonificaSyncEntityStatus {
  return {
    job_id: `job-${entity}`,
    entity,
    status: "never",
    last_started_at: null,
    last_finished_at: null,
    records_synced: null,
    records_skipped: null,
    records_errors: null,
    error_detail: null,
    params_json: null,
    ...overrides,
  };
}

function syncStatus(...items: BonificaSyncEntityStatus[]): BonificaSyncStatusResponse {
  return { entities: Object.fromEntries(items.map((item) => [item.entity, item])) };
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

function setup({
  role = "admin",
  status = syncStatus(entityStatus("reports"), entityStatus("users")),
  credentials = [credential()],
}: {
  role?: string;
  status?: BonificaSyncStatusResponse | null;
  credentials?: BonificaOristaneseCredential[];
} = {}) {
  apiMocks.getCurrentUser.mockResolvedValue(user(role));
  apiMocks.getBonificaSyncStatus.mockResolvedValue(status);
  apiMocks.listBonificaOristaneseCredentials.mockResolvedValue(credentials);
}

async function renderLoaded(embedded = true) {
  const view = render(<ElaborazioniBonificaSyncWorkspace embedded={embedded} />);
  await waitFor(() => expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument());
  return view;
}

function entityCheckbox(label: string): HTMLInputElement {
  return within(screen.getByText(label, { selector: "label span.font-medium" }).closest("label") as HTMLElement).getByRole("checkbox") as HTMLInputElement;
}

function tableRow(entityKey: string): HTMLElement {
  const cell = within(screen.getByRole("table")).getAllByText(entityKey).find((node) => node.tagName === "P" && node.className.includes("text-gray-400"))
    ?? within(screen.getByRole("table")).getByText(entityKey);
  return cell.closest("tr") as HTMLElement;
}

function logPanel(): HTMLElement {
  return screen.getByText("Log operativo").closest("article") as HTMLElement;
}

function logMessages(): string[] {
  return Array.from(logPanel().querySelectorAll("div.px-3.py-2 > div > p.text-sm")).map((node) => node.textContent ?? "");
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.getStoredAccessToken.mockReturnValue("tkn");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("mount e gate", () => {
  test("non admin embedded: avviso ruolo, nessuna colonna azioni, entity mancanti e controlli disabilitati", async () => {
    setup({ role: "operator", credentials: [] });
    const { container } = await renderLoaded(true);

    expect(screen.queryByTestId("protected-page")).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass("space-y-6");
    expect(screen.getByText(/Questa console e disponibile solo per utenti con ruolo/)).toBeInTheDocument();
    expect(screen.queryByText(/Nessuna credenziale Bonifica risulta/)).not.toBeInTheDocument();
    expect(screen.queryByText("Azioni")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avvia sync" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Seleziona tutte" })).toBeDisabled();
    expect(entityCheckbox("Segnalazioni")).toBeDisabled();
    const missingRow = tableRow("Tipologie segnalazione");
    expect(within(missingRow).getByText("Stato non disponibile.")).toHaveAttribute("colspan", "8");
    expect(screen.getByText("Refresh manuale")).toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveClass("text-[12px]");
    expect(apiMocks.getCurrentUser).toHaveBeenCalledWith("tkn");
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledWith("tkn");
    expect(apiMocks.listBonificaOristaneseCredentials).toHaveBeenCalledWith("tkn");
  });

  test("admin non embedded dentro ProtectedPage, senza credenziali attive", async () => {
    setup({ role: "super_admin", credentials: [credential({ active: false, last_error: "inattiva" })] });
    await renderLoaded(false);

    const page = screen.getByTestId("protected-page");
    expect(page).toHaveAttribute("data-module", "catasto");
    expect(within(page).getByRole("heading", { name: "Bonifica Oristanese" })).toBeInTheDocument();
    expect(screen.queryByText(/Questa console e disponibile solo/)).not.toBeInTheDocument();
    expect(screen.getByText(/Nessuna credenziale Bonifica risulta/)).toBeInTheDocument();
    expect(screen.queryByText(/Il pool Bonifica ha/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avvia sync" })).toBeDisabled();
    expect(screen.getByText("Azioni")).toBeInTheDocument();
    expect(within(tableRow("Tipologie segnalazione")).getByText("Stato non disponibile.")).toHaveAttribute("colspan", "9");
    expect(screen.getByRole("table")).not.toHaveClass("text-[12px]");
    expect(screen.getByText("Split utenti")).toBeInTheDocument();
  });

  test("admin con credenziali attive in warning mostra conteggio e ultimo errore", async () => {
    setup({
      credentials: [
        credential({ id: 1, last_error: "Login rifiutato" }),
        credential({ id: 2, last_error: "Timeout" }),
        credential({ id: 3, active: false, last_error: "ignorata" }),
        credential({ id: 4 }),
      ],
    });
    await renderLoaded();

    expect(screen.getByText(/Il pool Bonifica ha 2 credenziali/)).toBeInTheDocument();
    expect(screen.getByTitle("Login rifiutato")).toHaveTextContent("Ultimo errore: Login rifiutato");
    expect(screen.queryByText(/Nessuna credenziale Bonifica risulta/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Avvia sync" })).toBeEnabled();
  });

  test("senza token resta in caricamento e non chiama le API", async () => {
    authMocks.getStoredAccessToken.mockReturnValue(null);
    setup();
    render(<ElaborazioniBonificaSyncWorkspace />);
    await act(async () => {});
    expect(screen.getByText("Caricamento stato sync in corso...")).toBeInTheDocument();
    expect(apiMocks.getCurrentUser).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Aggiorna stato" })).toBeDisabled();
  });

  test.each([
    [new Error("backend giu"), "backend giu"],
    ["boom", "Errore caricamento stato sync Bonifica"],
  ])("errore di caricamento %#", async (failure, message) => {
    setup();
    apiMocks.getCurrentUser.mockRejectedValue(failure);
    await renderLoaded();
    expect(screen.getByText("Errore")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByText("Nessuno stato disponibile")).toBeInTheDocument();
    expect(screen.getByText(/Ultimo aggiornamento: —/)).toBeInTheDocument();
  });

  test("stato null dal backend mostra lo stato vuoto", async () => {
    setup({ status: null });
    await renderLoaded();
    expect(screen.getByText("Nessuno stato disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessun report finale disponibile")).toBeInTheDocument();
    expect(screen.queryByText(/Ultimo aggiornamento: —/)).not.toBeInTheDocument();
  });
});

describe("tabella stato per entity", () => {
  test("ordina le entity note poi le extra, con badge, progress, dettagli e tooltip", async () => {
    setup({
      status: syncStatus(
        entityStatus("reports", {
          status: "completed",
          records_synced: 3,
          records_skipped: 2,
          records_errors: 0,
          params_json: { source_total: 10, date_from: "2026-01-01" },
        }),
        entityStatus("refuels", { status: "completed", records_synced: 0, records_skipped: 0, records_errors: 0, params_json: { source_total: "abc", date_to: "2026-02-01" } }),
        entityStatus("vehicles", { status: "failed", records_synced: 1, params_json: { source_total: -4 } }),
        entityStatus("taken_charge", { status: "failed", records_skipped: 5, params_json: { source_total: "8" } }),
        entityStatus("users", { status: "running", records_skipped: 1, error_detail: "riga1\nriga2\nriga3" }),
        entityStatus("areas", { status: "queued", params_json: { source_total: 0 } }),
        entityStatus("consorziati", { status: "never", records_skipped: 4, params_json: { source_total: [] } }),
        entityStatus("org_charts", { status: "failed", job_id: null }),
        entityStatus("custom_extra", { status: "completed", records_skipped: 7 }),
      ),
    });
    await renderLoaded(false);

    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.querySelector("td")?.textContent)).toEqual([
      "Tipologie segnalazione",
      "Segnalazionireports",
      "Automezzi e attrezzaturevehicles",
      "Registro rifornimentirefuels",
      "Prese in carico automezzitaken_charge",
      "Operatori WhiteCompany (NO consorziati)users",
      "Aree territorialiareas",
      "Richieste magazzino",
      "Organigrammiorg_charts",
      "Consorziati (staging Utenze)consorziati",
      "custom_extracustom_extra",
    ]);

    const reports = tableRow("reports");
    expect(within(reports).getByText("completed")).toHaveClass("bg-emerald-50");
    expect(within(reports).getByText("5/10")).toBeInTheDocument();
    expect(within(reports).getByText("Range 2026-01-01 → ? · Fonte White: 10")).toBeInTheDocument();
    expect(within(reports).getByTitle("Gia presenti a database")).toHaveTextContent("2");
    expect(reports.querySelector(".bg-emerald-500")).toHaveStyle({ width: "50%" });
    expect(reports.querySelector(".min-w-\\[14rem\\]")).not.toBeNull();

    const refuels = tableRow("refuels");
    expect(within(refuels).getByText("Completata")).toBeInTheDocument();
    expect(within(refuels).getByText("Range ? → 2026-02-01")).toBeInTheDocument();
    expect(within(refuels).queryByTitle(/Gia presenti/)).toBeNull();

    const vehicles = tableRow("vehicles");
    expect(within(vehicles).getByText("failed")).toHaveClass("bg-gray-100");
    expect(within(vehicles).getByText("1 processati")).toBeInTheDocument();
    expect(vehicles.querySelector(".bg-rose-400")).toHaveStyle({ width: "100%" });
    expect(within(vehicles).getAllByText("—").length).toBeGreaterThan(0);

    const takenCharge = tableRow("taken_charge");
    expect(within(takenCharge).getByText("5/8")).toBeInTheDocument();
    expect(within(takenCharge).getByText("Fonte White: 8")).toBeInTheDocument();

    const users = tableRow("users");
    expect(within(users).getByText("running")).toHaveClass("bg-amber-50");
    expect(within(users).getByText("In esecuzione")).toBeInTheDocument();
    expect(within(users).getByText("riga1 · riga2")).toBeInTheDocument();
    expect(within(users).getByTitle("Gia presenti o fuori scope del job (es. consorziati)")).toBeInTheDocument();
    const usersBar = users.querySelector(".bg-amber-400");
    expect(usersBar).toHaveClass("animate-pulse");
    expect(usersBar).toHaveStyle({ width: "45%" });
    expect(within(users).getByRole("button", { name: "Rilancia" })).toBeDisabled();
    expect(within(users).getByRole("button", { name: "Cancella" })).toBeDisabled();

    const areas = tableRow("areas");
    expect(within(areas).getByText("In coda")).toBeInTheDocument();
    expect(areas.querySelector(".bg-amber-400")).toHaveStyle({ width: "15%" });

    const consorziati = tableRow("consorziati");
    expect(within(consorziati).getByText("N/D")).toBeInTheDocument();
    expect(within(consorziati).getByTitle("Gia presenti nello staging o fuori scope del job")).toBeInTheDocument();
    expect(consorziati.querySelector(".bg-amber-400")).toHaveStyle({ width: "0%" });

    const orgCharts = tableRow("org_charts");
    expect(within(orgCharts).getByText("Fallita")).toBeInTheDocument();
    expect(orgCharts.querySelector(".bg-rose-400")).toHaveStyle({ width: "0%" });
    expect(within(orgCharts).getByRole("button", { name: "Rilancia" })).toBeEnabled();
    expect(within(orgCharts).getByRole("button", { name: "Cancella" })).toBeDisabled();

    const extra = tableRow("custom_extra");
    expect(within(extra).getByTitle("Gia presenti o gia allineati in GAIA")).toHaveTextContent("7");
    expect(within(extra).getByRole("button", { name: "Cancella" })).toBeEnabled();

    expect(screen.getByText("Running").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Completed").parentElement).toHaveTextContent("3");
    expect(screen.getByText("Failed").parentElement).toHaveTextContent("3");
    expect(screen.getByText("Auto-refresh ogni 3s")).toBeInTheDocument();
  });
});

describe("selezione entity e date", () => {
  test("toggle, seleziona tutte, pulisci e abilitazione dei campi data", async () => {
    setup();
    await renderLoaded();

    const dateFrom = screen.getByLabelText("Da (YYYY-MM-DD)") as HTMLInputElement;
    expect(dateFrom).toBeDisabled();
    expect(screen.getByText("Seleziona almeno una entity date-aware per abilitare i campi data.")).toBeInTheDocument();

    fireEvent.click(entityCheckbox("Tipologie segnalazione"));
    expect(entityCheckbox("Tipologie segnalazione")).toBeChecked();
    expect(dateFrom).toBeDisabled();

    fireEvent.click(entityCheckbox("Segnalazioni"));
    expect(dateFrom).toBeEnabled();
    expect(screen.queryByText("Seleziona almeno una entity date-aware per abilitare i campi data.")).not.toBeInTheDocument();

    fireEvent.click(entityCheckbox("Segnalazioni"));
    expect(entityCheckbox("Segnalazioni")).not.toBeChecked();
    expect(dateFrom).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Seleziona tutte" }));
    expect(screen.getAllByRole("checkbox").every((box) => (box as HTMLInputElement).checked)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Pulisci" }));
    expect(screen.getAllByRole("checkbox").some((box) => (box as HTMLInputElement).checked)).toBe(false);

    expect(screen.getByRole("link", { name: "Apri staging consorziati" })).toHaveAttribute("href", "/utenze/bonifica-staging");
    expect(screen.getAllByText("Date")).toHaveLength(4);
  });

  test("il selettore data usa showPicker se disponibile, altrimenti focus e click", async () => {
    setup();
    await renderLoaded();
    fireEvent.click(entityCheckbox("Segnalazioni"));

    const dateFrom = screen.getByLabelText("Da (YYYY-MM-DD)") as HTMLInputElement & { showPicker?: () => void };
    const showPicker = vi.fn();
    Object.defineProperty(dateFrom, "showPicker", { configurable: true, value: showPicker });
    const fromClick = vi.spyOn(dateFrom, "click");
    fireEvent.click(screen.getByRole("button", { name: "Apri selettore data iniziale" }));
    expect(showPicker).toHaveBeenCalledOnce();
    expect(fromClick).not.toHaveBeenCalled();

    const dateTo = screen.getByLabelText("A (YYYY-MM-DD)") as HTMLInputElement & { showPicker?: unknown };
    Object.defineProperty(dateTo, "showPicker", { configurable: true, value: undefined });
    const toFocus = vi.spyOn(dateTo, "focus");
    const toClick = vi.spyOn(dateTo, "click");
    fireEvent.click(screen.getByRole("button", { name: "Apri selettore data finale" }));
    expect(toFocus).toHaveBeenCalledOnce();
    expect(toClick).toHaveBeenCalledOnce();
  });
});

describe("avvio sync", () => {
  test("payload con lista entity e date valide/non valide, messaggi, log e completamento con warning", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-10-21T08:00:00Z"));
    setup({ status: syncStatus(entityStatus("reports", { status: "completed" }), entityStatus("report_types", { status: "completed" })) });
    await renderLoaded();

    fireEvent.click(entityCheckbox("Segnalazioni"));
    fireEvent.click(entityCheckbox("Tipologie segnalazione"));
    fireEvent.change(screen.getByLabelText("Da (YYYY-MM-DD)"), { target: { value: "2026-01-15" } });
    fireEvent.change(screen.getByLabelText("A (YYYY-MM-DD)"), { target: { value: "" } });

    const run = deferred<unknown>();
    apiMocks.runBonificaSync.mockReturnValueOnce(run.promise);
    apiMocks.getBonificaSyncStatus.mockResolvedValue(
      syncStatus(
        entityStatus("reports", { status: "running", last_started_at: "2026-10-21T08:00:01Z" }),
        entityStatus("report_types", { status: "queued", last_started_at: "2026-10-21T08:00:01Z" }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync" }));
    expect(screen.getByRole("button", { name: "Sync in corso..." })).toBeDisabled();
    expect(entityCheckbox("Segnalazioni")).toBeDisabled();

    await act(async () => {
      run.resolve({ jobs: { reports: { job_id: "j1", status: "running", started_at: "x" }, report_types: { job_id: "j2", status: "queued", started_at: "x" } } });
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Avvia sync" })).toBeEnabled());

    expect(apiMocks.runBonificaSync).toHaveBeenCalledWith("tkn", { entities: ["reports", "report_types"], date_from: "2026-01-15", date_to: null });
    expect(screen.getByText("Sync avviata")).toBeInTheDocument();
    expect(screen.getByText("reports: running · report_types: queued")).toBeInTheDocument();
    expect(logMessages()).toEqual([
      "Segnalazioni: job in esecuzione.",
      "Tipologie segnalazione: job creato (queued).",
      "Segnalazioni: job creato (running).",
      "Avvio sync WhiteCompany su 2 entity.",
    ]);
    expect(screen.getByText("Progress sync")).toBeInTheDocument();
    expect(screen.getByText("In corso: reports")).toBeInTheDocument();
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByText("Auto-refresh ogni 3s")).toBeInTheDocument();

    apiMocks.getBonificaSyncStatus.mockResolvedValue(
      syncStatus(
        entityStatus("reports", { status: "completed", records_synced: 4, records_skipped: null, last_started_at: "2026-10-21T08:00:01Z" }),
        entityStatus("report_types", { status: "failed", error_detail: "HTTP 500", last_started_at: "2026-10-21T08:00:01Z" }),
      ),
    );
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    await waitFor(() => expect(logMessages()[0]).toBe("Sync completata: 2/2 entity chiuse."));
    expect(logMessages().slice(0, 3)).toEqual([
      "Sync completata: 2/2 entity chiuse.",
      "Tipologie segnalazione: fallita — HTTP 500",
      "Segnalazioni: completata. Synced 4, skipped 0.",
    ]);
    const completion = screen.getByText("Sync completata: 2/2 entity chiuse.").closest("div.rounded-2xl");
    expect(completion).toHaveClass("bg-amber-50");
    expect(screen.getByText("Tipologie segnalazione: fallita — HTTP 500").closest("div.rounded-2xl")).toHaveClass("bg-rose-50");
    expect(screen.getByText("Segnalazioni: completata. Synced 4, skipped 0.").closest("div.rounded-2xl")).toHaveClass("bg-emerald-50");
    expect(screen.getByText("Avvio sync WhiteCompany su 2 entity.").closest("div.rounded-2xl")).toHaveClass("bg-gray-50");
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.queryByText(/In corso:/)).not.toBeInTheDocument();

    const callsAfterCompletion = apiMocks.getBonificaSyncStatus.mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(9000);
    });
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledTimes(callsAfterCompletion);
    expect(screen.getAllByText("Sync completata: 2/2 entity chiuse.")).toHaveLength(1);
  });

  test("entities=all senza date, jobs vuoti e completamento success; log tracciati senza transizioni utili", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-10-21T08:00:00Z"));
    const allCompleted = (startedAt: string | null, status = "completed") =>
      syncStatus(
        ...["report_types", "reports", "vehicles", "refuels", "taken_charge", "users", "areas", "warehouse_requests", "org_charts", "consorziati"].map((key) =>
          entityStatus(key, { status, last_started_at: startedAt }),
        ),
      );
    setup({ status: allCompleted(null) });
    await renderLoaded();

    apiMocks.runBonificaSync.mockResolvedValueOnce({ jobs: {} });
    apiMocks.getBonificaSyncStatus.mockResolvedValueOnce(allCompleted("2026-10-21T07:00:00Z"));
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync" }));
    await waitFor(() => expect(screen.getByText("Sync avviata.")).toBeInTheDocument());
    expect(apiMocks.runBonificaSync).toHaveBeenCalledWith("tkn", { entities: "all" });
    expect(logMessages()).toEqual(["Avvio sync WhiteCompany su 10 entity."]);
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByText("Auto-refresh ogni 3s")).toBeInTheDocument();

    apiMocks.getBonificaSyncStatus.mockResolvedValueOnce(allCompleted("2026-10-21T09:00:00Z"));
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna stato" }));
    await waitFor(() => expect(logMessages()).toContain("Sync completata: 10/10 entity chiuse."));
    expect(screen.getByText("Sync completata: 10/10 entity chiuse.").closest("div.rounded-2xl")).toHaveClass("bg-emerald-50");
    expect(logMessages()).toContain("Stato sync aggiornato manualmente.");
  });

  test("ignora stati invariati, entity assenti, transizioni non loggate e last_started_at non valido", async () => {
    setup({ status: syncStatus(entityStatus("users", { status: "completed" }), entityStatus("areas", { status: "completed" })) });
    await renderLoaded();
    fireEvent.click(entityCheckbox("Operatori WhiteCompany (NO consorziati)"));
    fireEvent.click(entityCheckbox("Aree territoriali"));
    fireEvent.click(entityCheckbox("Organigrammi"));

    apiMocks.runBonificaSync.mockResolvedValueOnce({});
    apiMocks.getBonificaSyncStatus.mockResolvedValue(
      syncStatus(
        entityStatus("users", { status: "completed", last_started_at: "not-a-date" }),
        entityStatus("areas", { status: "queued", last_started_at: null }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync" }));
    await waitFor(() => expect(screen.getByText("Sync avviata.")).toBeInTheDocument());
    expect(apiMocks.runBonificaSync).toHaveBeenCalledWith("tkn", { entities: ["users", "areas", "org_charts"] });
    expect(logMessages()).toEqual(["Avvio sync WhiteCompany su 3 entity."]);
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByText("Auto-refresh ogni 3s")).toBeInTheDocument();
  });

  test("date parziali, job extra, completamento senza record/dettaglio e log di chiusura non ripetuto", async () => {
    setup({ status: syncStatus(entityStatus("reports"), entityStatus("refuels")) });
    await renderLoaded();
    fireEvent.click(entityCheckbox("Segnalazioni"));
    fireEvent.click(entityCheckbox("Registro rifornimenti"));
    fireEvent.change(screen.getByLabelText("A (YYYY-MM-DD)"), { target: { value: "2026-05-31" } });

    const future = "2999-01-01T00:00:00Z";
    apiMocks.runBonificaSync.mockResolvedValueOnce({ jobs: { reports: { job_id: "j1", status: "running", started_at: "x" }, custom_extra: { job_id: "j2", status: "queued", started_at: "x" } } });
    apiMocks.getBonificaSyncStatus.mockResolvedValueOnce(
      syncStatus(
        entityStatus("reports", { status: "completed", records_synced: null, records_skipped: 3, last_started_at: future }),
        entityStatus("refuels", { status: "failed", error_detail: null, last_started_at: future }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync" }));
    await waitFor(() => expect(logMessages()[0]).toBe("Sync completata: 2/2 entity chiuse."));
    expect(apiMocks.runBonificaSync).toHaveBeenCalledWith("tkn", { entities: ["reports", "refuels"], date_from: null, date_to: "2026-05-31" });
    expect(logMessages()).toEqual([
      "Sync completata: 2/2 entity chiuse.",
      "Registro rifornimenti: fallita.",
      "Segnalazioni: completata. Synced 0, skipped 3.",
      "custom_extra: job creato (queued).",
      "Segnalazioni: job creato (running).",
      "Avvio sync WhiteCompany su 2 entity.",
    ]);

    apiMocks.getBonificaSyncStatus.mockResolvedValueOnce(
      syncStatus(
        entityStatus("reports", { status: "completed", last_started_at: future }),
        entityStatus("refuels", { status: "completed", last_started_at: future }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna stato" }));
    await waitFor(() => expect(logMessages()[0]).toBe("Stato sync aggiornato manualmente."));
    expect(screen.getByText("Failed").parentElement).toHaveTextContent("0");
    expect(logMessages().filter((line) => line.startsWith("Sync completata"))).toHaveLength(1);
    expect(logMessages()).toHaveLength(7);
  });

  test.each([
    [new Error("rifiutata"), "rifiutata", "Errore avvio sync: rifiutata"],
    [{ status: 500 }, "Errore avvio sync Bonifica", "Errore avvio sync Bonifica."],
  ])("errore di avvio %#", async (failure, message, logLine) => {
    setup();
    await renderLoaded();
    apiMocks.runBonificaSync.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync" }));
    await waitFor(() => expect(screen.getByText(message)).toBeInTheDocument());
    expect(screen.getByText("Errore")).toBeInTheDocument();
    expect(logMessages()).toEqual([logLine]);
    expect(screen.getByText(logLine).closest("div.rounded-2xl")).toHaveClass("bg-rose-50");
    expect(screen.getByRole("button", { name: "Avvia sync" })).toBeEnabled();
  });

  test("senza token al click non avvia la sync", async () => {
    setup();
    await renderLoaded();
    authMocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Avvia sync" }));
    await act(async () => {});
    expect(apiMocks.runBonificaSync).not.toHaveBeenCalled();
  });
});

describe("log iniziale e polling", () => {
  test("seed del log da job running, polling ogni 3s e arresto allo smontaggio", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-10-21T08:00:00Z"));
    setup({
      status: syncStatus(
        entityStatus("reports", { status: "running", last_started_at: "2026-10-21T07:59:00Z" }),
        entityStatus("custom_extra", { status: "running", last_started_at: null }),
        entityStatus("users", { status: "completed" }),
      ),
    });
    const clearSpy = vi.spyOn(window, "clearInterval");
    const view = await renderLoaded();

    await waitFor(() => expect(logMessages()).toEqual(["Segnalazioni: job già in esecuzione.", "custom_extra: job già in esecuzione."]));
    expect(within(logPanel()).getByText("Segnalazioni: job già in esecuzione.").closest("div.rounded-2xl")).toHaveClass("bg-amber-50");
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(2999);
    });
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Caricamento stato sync in corso...")).not.toBeInTheDocument();
    expect(logMessages()).toHaveLength(2);

    view.unmount();
    expect(clearSpy).toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledTimes(2);
  });

  test("nessun polling per non admin anche con job running", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    setup({ role: "viewer", status: syncStatus(entityStatus("reports", { status: "running" })) });
    await renderLoaded();
    await act(async () => {
      vi.advanceTimersByTime(9000);
    });
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Refresh manuale")).toBeInTheDocument();
  });

  test("refresh manuale mostra stato intermedio e non riseeda il log", async () => {
    setup({ status: syncStatus(entityStatus("reports", { status: "running" })) });
    await renderLoaded();
    await waitFor(() => expect(logMessages()).toHaveLength(1));

    const pending = deferred<BonificaSyncStatusResponse>();
    apiMocks.getBonificaSyncStatus.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.getAllByRole("button", { name: "Aggiorno..." })).toHaveLength(2);
    await act(async () => {
      pending.resolve(syncStatus(entityStatus("reports", { status: "running" })));
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled());
    expect(logMessages()).toEqual(["Stato sync aggiornato manualmente.", "Segnalazioni: job già in esecuzione."]);
  });
});

describe("azioni per entity", () => {
  test("rilancio con date per entity date-aware, senza date per le altre, fallback etichetta e job assente", async () => {
    setup({
      status: syncStatus(
        entityStatus("reports", { status: "completed" }),
        entityStatus("users", { status: "failed" }),
        entityStatus("custom_extra", { status: "completed" }),
      ),
    });
    await renderLoaded();
    fireEvent.click(entityCheckbox("Segnalazioni"));
    fireEvent.change(screen.getByLabelText("Da (YYYY-MM-DD)"), { target: { value: "2026-03-01" } });
    fireEvent.change(screen.getByLabelText("A (YYYY-MM-DD)"), { target: { value: "2026-03-31" } });
    fireEvent.click(entityCheckbox("Segnalazioni"));

    const pending = deferred<unknown>();
    apiMocks.runBonificaSync.mockReturnValueOnce(pending.promise);
    fireEvent.click(within(tableRow("reports")).getByRole("button", { name: "Rilancia" }));
    expect(within(tableRow("reports")).getByRole("button", { name: "..." })).toBeDisabled();
    expect(within(tableRow("reports")).getByRole("button", { name: "Cancella" })).toBeDisabled();
    await act(async () => {
      pending.resolve({ jobs: { reports: { job_id: "j", status: "queued", started_at: "x" } } });
    });
    await waitFor(() => expect(logMessages()[0]).toBe("Segnalazioni: rilancio job (queued)."));
    expect(apiMocks.runBonificaSync).toHaveBeenLastCalledWith("tkn", { entities: ["reports"], date_from: "2026-03-01", date_to: "2026-03-31" });
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledTimes(2);

    apiMocks.runBonificaSync.mockResolvedValueOnce({ jobs: {} });
    fireEvent.click(within(tableRow("users")).getByRole("button", { name: "Rilancia" }));
    await waitFor(() => expect(logMessages()[0]).toBe("Operatori WhiteCompany (NO consorziati): rilancio job (ok)."));
    expect(apiMocks.runBonificaSync).toHaveBeenLastCalledWith("tkn", { entities: ["users"] });

    apiMocks.runBonificaSync.mockResolvedValueOnce({});
    fireEvent.click(within(tableRow("custom_extra")).getByRole("button", { name: "Rilancia" }));
    await waitFor(() => expect(logMessages()[0]).toBe("custom_extra: rilancio job (ok)."));
  });

  test("rilancio entity date-aware con date non valide invia null", async () => {
    setup({ status: syncStatus(entityStatus("refuels", { status: "completed" })) });
    await renderLoaded();
    apiMocks.runBonificaSync.mockResolvedValueOnce({ jobs: {} });
    fireEvent.click(within(tableRow("refuels")).getByRole("button", { name: "Rilancia" }));
    await waitFor(() => expect(apiMocks.runBonificaSync).toHaveBeenCalledWith("tkn", { entities: ["refuels"], date_from: null, date_to: null }));
  });

  test.each([
    ["reports", new Error("409 busy"), "409 busy", "Segnalazioni: errore rilancio — 409 busy"],
    ["custom_extra", "nope", "Errore rilancio entity", "custom_extra: errore rilancio — Errore rilancio entity"],
  ])("errore rilancio %s", async (entity, failure, message, logLine) => {
    setup({ status: syncStatus(entityStatus(entity, { status: "completed" })) });
    await renderLoaded();
    apiMocks.runBonificaSync.mockRejectedValueOnce(failure);
    fireEvent.click(within(tableRow(entity)).getByRole("button", { name: "Rilancia" }));
    await waitFor(() => expect(logMessages()).toEqual([logLine]));
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(within(tableRow(entity)).getByRole("button", { name: "Rilancia" })).toBeEnabled();
  });

  test("cancellazione job con successo ed errori", async () => {
    setup({ status: syncStatus(entityStatus("reports", { status: "completed" }), entityStatus("custom_extra", { status: "failed" })) });
    await renderLoaded();

    apiMocks.deleteBonificaSyncJob.mockResolvedValueOnce(undefined);
    fireEvent.click(within(tableRow("reports")).getByRole("button", { name: "Cancella" }));
    await waitFor(() => expect(logMessages()[0]).toBe("Segnalazioni: job cancellato."));
    expect(apiMocks.deleteBonificaSyncJob).toHaveBeenCalledWith("tkn", "job-reports");
    expect(apiMocks.getBonificaSyncStatus).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Segnalazioni: job cancellato.").closest("div.rounded-2xl")).toHaveClass("bg-amber-50");

    apiMocks.deleteBonificaSyncJob.mockRejectedValueOnce(new Error("404"));
    fireEvent.click(within(tableRow("reports")).getByRole("button", { name: "Cancella" }));
    await waitFor(() => expect(logMessages()[0]).toBe("Segnalazioni: errore cancellazione — 404"));
    expect(screen.getByText("404")).toBeInTheDocument();

    apiMocks.deleteBonificaSyncJob.mockResolvedValueOnce(undefined);
    fireEvent.click(within(tableRow("custom_extra")).getByRole("button", { name: "Cancella" }));
    await waitFor(() => expect(logMessages()[0]).toBe("custom_extra: job cancellato."));
    expect(apiMocks.deleteBonificaSyncJob).toHaveBeenLastCalledWith("tkn", "job-custom_extra");

    apiMocks.deleteBonificaSyncJob.mockRejectedValueOnce(null);
    fireEvent.click(within(tableRow("custom_extra")).getByRole("button", { name: "Cancella" }));
    await waitFor(() => expect(logMessages()[0]).toBe("custom_extra: errore cancellazione — Errore cancellazione job"));
  });

  test("senza token rilancio e cancellazione non chiamano le API", async () => {
    setup({ status: syncStatus(entityStatus("reports", { status: "completed" })) });
    await renderLoaded();
    authMocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(within(tableRow("reports")).getByRole("button", { name: "Rilancia" }));
    fireEvent.click(within(tableRow("reports")).getByRole("button", { name: "Cancella" }));
    await act(async () => {});
    expect(apiMocks.runBonificaSync).not.toHaveBeenCalled();
    expect(apiMocks.deleteBonificaSyncJob).not.toHaveBeenCalled();
  });
});

describe("report finale", () => {
  const reportStatus = syncStatus(
    entityStatus("reports", {
      status: "completed",
      job_id: "job-r",
      records_synced: 9,
      last_finished_at: "2026-10-20T10:00:00Z",
      params_json: {
        report_summary: {
          outcome: "completed",
          generated_at: "2026-10-20T12:00:00Z",
          duration_seconds: 75,
          records_synced: 10,
          records_skipped: 2,
          records_errors: 1,
          source_total: "13",
          range_used: { date_from: "2026-01-01", date_to: 5 },
          error_preview: ['Riga "7" non valida', 42, "Seconda anomalia"],
        },
      },
    }),
    entityStatus("users", {
      status: "failed",
      job_id: null,
      records_synced: 3,
      records_skipped: null,
      records_errors: 2,
      last_finished_at: null,
      params_json: { report_summary: { entity: "users_alias", duration_seconds: "abc", source_total: "x", range_used: "no", error_preview: "no" } },
    }),
    entityStatus("custom_extra", {
      status: "completed",
      records_synced: null,
      records_errors: null,
      last_finished_at: "2026-10-19T08:00:00Z",
      params_json: { report_summary: { duration_seconds: "120", source_total: 4, range_used: { date_to: "2026-02-02" } } },
    }),
    entityStatus("areas", { status: "completed", job_id: null, params_json: { report_summary: { duration_seconds: 30.4, outcome: "partial", range_used: null, error_preview: ["Anomalia aree"] } } }),
    entityStatus("org_charts", { status: "completed", params_json: { report_summary: "non oggetto" } }),
    entityStatus("vehicles", { status: "completed", params_json: { report_summary: { duration_seconds: null } } }),
  );

  test("rende le varianti del report, ordinate per data generazione", async () => {
    setup({ status: reportStatus });
    await renderLoaded(false);
    const panel = screen.getByText("Report finale importazione").closest("article") as HTMLElement;
    const cards = Array.from(panel.querySelectorAll("div.rounded-2xl.border.p-4"));
    expect(cards.map((card) => card.querySelector("p.text-xs.text-gray-500")?.textContent)).toEqual([
      "reports",
      "custom_extra",
      "users",
      "areas",
      "vehicles",
    ]);

    const [reports, extra, users, areas, vehicles] = cards as HTMLElement[];
    expect(reports).toHaveClass("bg-emerald-50/70");
    expect(within(reports).getByText("Segnalazioni")).toBeInTheDocument();
    expect(within(reports).getByText("2026-01-01 → ?")).toBeInTheDocument();
    expect(within(reports).getByText("13")).toBeInTheDocument();
    expect(within(reports).getByText("10 synced · 2 skipped · 1 errori")).toBeInTheDocument();
    expect(within(reports).getByText("1m 15s")).toBeInTheDocument();
    expect(within(reports).getByText("Prime anomalie")).toBeInTheDocument();
    expect(within(reports).getByText('Riga "7" non valida')).toBeInTheDocument();
    expect(within(reports).getByText("Seconda anomalia")).toBeInTheDocument();
    expect(within(reports).queryByText("42")).toBeNull();

    expect(within(extra).getByText("custom_extra", { selector: "p.font-semibold" })).toBeInTheDocument();
    expect(within(extra).getByText("? → 2026-02-02")).toBeInTheDocument();
    expect(within(extra).getByText("4")).toBeInTheDocument();
    expect(within(extra).getByText("0 synced · 0 skipped · 0 errori")).toBeInTheDocument();
    expect(within(extra).getByText("2m")).toBeInTheDocument();
    expect(extra).toHaveClass("bg-emerald-50/70");

    expect(users).toHaveClass("bg-rose-50/70");
    expect(within(users).getByText("Operatori WhiteCompany (NO consorziati)")).toBeInTheDocument();
    expect(within(users).getByText("failed")).toBeInTheDocument();
    expect(within(users).getByText("Non applicabile")).toBeInTheDocument();
    expect(within(users).getByText("3 synced · 0 skipped · 2 errori")).toBeInTheDocument();
    expect(within(users).getAllByText("—")).toHaveLength(3);
    expect(within(users).queryByText("Prime anomalie")).toBeNull();

    expect(areas).toHaveClass("bg-rose-50/70");
    expect(within(areas).getByText("partial")).toBeInTheDocument();
    expect(within(areas).getByText("30s")).toBeInTheDocument();
    expect(within(areas).getByText("Anomalia aree")).toBeInTheDocument();

    expect(within(vehicles).getByText("Durata").nextElementSibling).toHaveTextContent("—");
  });

  test("esporta JSON e CSV con escaping delle virgolette", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-21T08:09:10.000Z"));
    setup({ status: reportStatus });
    await renderLoaded();

    const blobs: Blob[] = [];
    const downloads: string[] = [];
    const createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return `blob:${blobs.length}`;
    });
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(`${this.download}|${this.href}|${document.body.contains(this)}`);
    });

    fireEvent.click(screen.getByRole("button", { name: "Esporta JSON" }));
    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));

    expect(downloads).toEqual([
      "whitecompany-final-report-2026-10-21T08-09-10.000Z.json|blob:1|true",
      "whitecompany-final-report-2026-10-21T08-09-10.000Z.csv|blob:2|true",
    ]);
    expect(revokeObjectURL).toHaveBeenNthCalledWith(1, "blob:1");
    expect(revokeObjectURL).toHaveBeenNthCalledWith(2, "blob:2");
    expect(document.querySelectorAll("a[download]")).toHaveLength(0);
    expect(blobs[0].type).toBe("application/json;charset=utf-8");
    expect(blobs[1].type).toBe("text/csv;charset=utf-8");

    const json = JSON.parse(await blobs[0].text());
    expect(json).toHaveLength(5);
    expect(json[0]).toEqual({
      entity: "reports",
      label: "Segnalazioni",
      job_id: "job-r",
      outcome: "completed",
      generated_at: "2026-10-20T12:00:00Z",
      duration_seconds: 75,
      source_total: 13,
      records_synced: 10,
      records_skipped: 2,
      records_errors: 1,
      date_from: "2026-01-01",
      date_to: null,
      error_preview: 'Riga "7" non valida | Seconda anomalia',
    });
    expect(json[1].label).toBe("custom_extra");
    expect(json[2].duration_seconds).toBeNull();
    expect(json[2].job_id).toBeNull();

    const csvLines = (await blobs[1].text()).split("\n");
    expect(csvLines[0]).toBe("entity,label,job_id,outcome,generated_at,duration_seconds,source_total,records_synced,records_skipped,records_errors,date_from,date_to,error_preview");
    expect(csvLines[1]).toBe('"reports","Segnalazioni","job-r","completed","2026-10-20T12:00:00Z","75","13","10","2","1","2026-01-01","","Riga ""7"" non valida | Seconda anomalia"');
    expect(csvLines[3]).toBe('"users","Operatori WhiteCompany (NO consorziati)","","failed","","NaN","","3","0","2","","",""');
    expect(csvLines).toHaveLength(6);
  });
});
