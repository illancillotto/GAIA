import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import OperazioniDashboardPage from "@/app/operazioni/page";

type ListPayload = { items?: Record<string, unknown>[]; total?: unknown };

const mocks = vi.hoisted(() => ({
  getVehicles: vi.fn(),
  getActivities: vi.fn(),
  getReports: vi.fn(),
  getCases: vi.fn(),
  getVehicleAutodocSyncStatus: vi.fn(),
  queueVehicleAutodocSync: vi.fn(),
}));

// Controls the value returned by React's useDeferredValue. In jsdom inside act() the deferred value
// catches up immediately, so a lagging deferred term can only be observed by pinning it here.
// The real hook is always called, so the hook order of the component is unchanged.
const deferredControl = vi.hoisted(() => ({ pinned: null as string | null }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useDeferredValue: <T,>(value: T): T => {
      const real = actual.useDeferredValue(value);
      return (deferredControl.pinned === null ? real : deferredControl.pinned) as T;
    },
  };
});

vi.mock("@/features/operazioni/api/client", () => ({
  getVehicles: mocks.getVehicles,
  getActivities: mocks.getActivities,
  getReports: mocks.getReports,
  getCases: mocks.getCases,
  getVehicleAutodocSyncStatus: mocks.getVehicleAutodocSyncStatus,
  queueVehicleAutodocSync: mocks.queueVehicleAutodocSync,
}));

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({
    title,
    description,
    children,
  }: {
    title: string;
    description: string;
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      {children()}
    </section>
  ),
}));

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type EntityKey = "vehicles" | "activities" | "reports" | "cases";

type EntityConfig = {
  key: EntityKey;
  api: typeof mocks.getVehicles;
  panel: string;
  placeholder: string;
  loading: string;
  emptyTitle: string;
  emptyDescription: string;
  hint: string;
  searching: string;
  notFoundTitle: string;
  notFoundSubject: string;
  errorFallback: string;
  openList: { title: string; description: string; src: string };
};

const ENTITIES: EntityConfig[] = [
  {
    key: "vehicles",
    api: mocks.getVehicles,
    panel: "Mezzi recenti",
    placeholder: "Cerca per nome, codice, targa o note",
    loading: "Caricamento mezzi in corso.",
    emptyTitle: "Nessun mezzo registrato",
    emptyDescription: "Nessun veicolo corrisponde ai filtri correnti.",
    hint: "Appena raggiungi 3 caratteri compariranno i primi mezzi corrispondenti.",
    searching: "Ricerca mezzi in corso per",
    notFoundTitle: "Nessun mezzo trovato",
    notFoundSubject: "Nessun mezzo trovato per",
    errorFallback: "Errore ricerca mezzi",
    openList: {
      title: "Gestione mezzi",
      description: "Anagrafica, filtri e collegamenti alle schede veicolo senza uscire dalla dashboard.",
      src: "/operazioni/mezzi?embedded=1",
    },
  },
  {
    key: "activities",
    api: mocks.getActivities,
    panel: "Attività recenti",
    placeholder: "Cerca per catalogo, note o contenuto attività",
    loading: "Caricamento attività in corso.",
    emptyTitle: "Nessuna attività registrata",
    emptyDescription: "Nessuna attività corrisponde ai filtri correnti.",
    hint: "Appena raggiungi 3 caratteri compariranno le prime attività corrispondenti.",
    searching: "Ricerca attività in corso per",
    notFoundTitle: "Nessuna attività trovata",
    notFoundSubject: "Nessuna attività trovata per",
    errorFallback: "Errore ricerca attività",
    openList: {
      title: "Attività operatori",
      description: "Elenco e avvio attività in modale, con contesto dashboard preservato.",
      src: "/operazioni/attivita?embedded=1",
    },
  },
  {
    key: "reports",
    api: mocks.getReports,
    panel: "Segnalazioni recenti",
    placeholder: "Cerca per numero, titolo, descrizione o contenuto",
    loading: "Caricamento segnalazioni in corso.",
    emptyTitle: "Nessuna segnalazione",
    emptyDescription: "Non risultano segnalazioni registrate.",
    hint: "Appena raggiungi 3 caratteri compariranno le prime segnalazioni corrispondenti.",
    searching: "Ricerca segnalazioni in corso per",
    notFoundTitle: "Nessuna segnalazione trovata",
    notFoundSubject: "Nessuna segnalazione trovata per",
    errorFallback: "Errore ricerca segnalazioni",
    openList: {
      title: "Segnalazioni",
      description: "Segnalazioni dal campo e stato collegamento alle pratiche interne.",
      src: "/operazioni/segnalazioni?embedded=1",
    },
  },
  {
    key: "cases",
    api: mocks.getCases,
    panel: "Pratiche recenti",
    placeholder: "Cerca per numero, titolo, descrizione o note",
    loading: "Caricamento pratiche in corso.",
    emptyTitle: "Nessuna pratica",
    emptyDescription: "Non risultano pratiche registrate.",
    hint: "Appena raggiungi 3 caratteri compariranno le prime pratiche corrispondenti.",
    searching: "Ricerca pratiche in corso per",
    notFoundTitle: "Nessuna pratica trovata",
    notFoundSubject: "Nessuna pratica trovata per",
    errorFallback: "Errore ricerca pratiche",
    openList: {
      title: "Pratiche interne",
      description: "Workflow pratiche, stati e assegnazioni in vista modale.",
      src: "/operazioni/pratiche?embedded=1",
    },
  },
];

const DATE_ISO = "2026-03-05T10:00:00Z";
const DATE_IT = "05/03/2026";
const LONG_NOTE = `  Note   lunghe ${"x".repeat(80)} `;
const LONG_NOTE_TRUNCATED = `Note lunghe ${"x".repeat(51)}…`;

type RowExpectation = {
  title: string;
  meta: string;
  status: string;
  tone: string;
  modal: { title: string; description: string; src: string };
};

type RowFixture = { items: Record<string, unknown>[]; rows: RowExpectation[] };

const ROW_FIXTURES: Record<EntityKey, RowFixture> = {
  vehicles: {
    items: [
      {
        id: "veh-1",
        name: "Iveco Daily",
        code: "MZ-01",
        plate_number: "AB123CD",
        notes: LONG_NOTE,
        current_status: "available",
      },
      { id: "veh-2", name: "Fiat Panda", notes: 42, current_status: "retired" },
      { id: "veh-3", name: "Escavatore", code: "MZ-03", notes: "Breve nota", current_status: "maintenance" },
    ],
    rows: [
      {
        title: "Iveco Daily",
        meta: `MZ-01 · AB123CD · ${LONG_NOTE_TRUNCATED}`,
        status: "Disponibile",
        tone: "bg-emerald-50 text-emerald-700",
        modal: {
          title: "Iveco Daily",
          description: "Scheda veicolo · MZ-01 · AB123CD",
          src: "/operazioni/mezzi/veh-1?embedded=1",
        },
      },
      {
        title: "Fiat Panda",
        meta: "",
        status: "retired",
        tone: "bg-gray-100 text-gray-600",
        modal: { title: "Fiat Panda", description: "Scheda veicolo · veh-2", src: "/operazioni/mezzi/veh-2?embedded=1" },
      },
      {
        title: "Escavatore",
        meta: "MZ-03 · Breve nota",
        status: "Manutenzione",
        tone: "bg-rose-50 text-rose-700",
        modal: { title: "Escavatore", description: "Scheda veicolo · MZ-03", src: "/operazioni/mezzi/veh-3?embedded=1" },
      },
    ],
  },
  activities: {
    items: [
      {
        id: "act-1",
        catalog_name: "Sfalcio argini",
        operator_user_id: 7,
        started_at: DATE_ISO,
        text_note: "Nota attività",
        status: "in_progress",
      },
      { id: "abcdef1234567890", started_at: "not-a-date", status: "archived" },
      { id: "act-3", catalog_name: "Irrigazione", operator_user_id: 9, started_at: 12345, status: "approved" },
    ],
    rows: [
      {
        title: "Sfalcio argini",
        meta: `Operatore ID 7 · ${DATE_IT} · Nota attività`,
        status: "In corso",
        tone: "bg-sky-50 text-sky-700",
        modal: {
          title: "Sfalcio argini",
          description: "Dettaglio attività operatore in modale.",
          src: "/operazioni/attivita/act-1?embedded=1",
        },
      },
      {
        title: "Attività abcdef12…",
        meta: "Operatore ID —",
        status: "archived",
        tone: "bg-gray-100 text-gray-600",
        modal: {
          title: "Attività abcdef12…",
          description: "Dettaglio attività operatore in modale.",
          src: "/operazioni/attivita/abcdef1234567890?embedded=1",
        },
      },
      {
        title: "Irrigazione",
        meta: "Operatore ID 9",
        status: "Approvata",
        tone: "bg-emerald-50 text-emerald-700",
        modal: {
          title: "Irrigazione",
          description: "Dettaglio attività operatore in modale.",
          src: "/operazioni/attivita/act-3?embedded=1",
        },
      },
    ],
  },
  reports: {
    items: [
      {
        id: "rep-1",
        title: "Perdita condotta",
        report_number: "SEG-001",
        created_at: DATE_ISO,
        description: "Perdita in via Roma",
        internal_case_id: "case-1",
      },
      { id: "rep-2" },
    ],
    rows: [
      {
        title: "Perdita condotta",
        meta: `SEG-001 · ${DATE_IT} · Perdita in via Roma`,
        status: "Con pratica",
        tone: "bg-emerald-50 text-emerald-700",
        modal: {
          title: "Perdita condotta",
          description: "Segnalazione SEG-001",
          src: "/operazioni/segnalazioni/rep-1?embedded=1",
        },
      },
      {
        title: "Senza titolo",
        meta: "",
        status: "Senza pratica",
        tone: "bg-amber-50 text-amber-700",
        modal: {
          title: "Segnalazione",
          description: "Dettaglio segnalazione in modale.",
          src: "/operazioni/segnalazioni/rep-2?embedded=1",
        },
      },
    ],
  },
  cases: {
    items: [
      {
        id: "case-1",
        title: "Riparazione pompa",
        case_number: "PR-001",
        created_at: DATE_ISO,
        description: "Intervento urgente",
        status: "resolved",
      },
      { id: "case-2", status: "weird" },
    ],
    rows: [
      {
        title: "Riparazione pompa",
        meta: `PR-001 · ${DATE_IT} · Intervento urgente`,
        status: "Risolto",
        tone: "bg-emerald-50 text-emerald-700",
        modal: {
          title: "Riparazione pompa",
          description: "Pratica PR-001",
          src: "/operazioni/pratiche/case-1?embedded=1",
        },
      },
      {
        title: "Senza titolo",
        meta: "",
        status: "weird",
        tone: "bg-gray-100 text-gray-600",
        modal: {
          title: "Pratica",
          description: "Dettaglio pratica in modale.",
          src: "/operazioni/pratiche/case-2?embedded=1",
        },
      },
    ],
  },
};

function emptyPayload(): ListPayload {
  return { items: [], total: 0 };
}

function getPanel(title: string): HTMLElement {
  const heading = screen.getByRole("heading", { level: 4, name: title });
  const article = heading.closest("article");
  if (!article) {
    throw new Error(`panel ${title} not found`);
  }
  return article as HTMLElement;
}

function panelCount(panel: HTMLElement): string {
  const openButton = within(panel).getByRole("button", { name: /apri la gestione in modale/ });
  return openButton.parentElement?.querySelector(":scope > span")?.textContent ?? "";
}

function rowButtons(panel: HTMLElement): HTMLButtonElement[] {
  return within(panel)
    .getAllByRole("button")
    .filter((button) => button.getAttribute("aria-label") === null) as HTMLButtonElement[];
}

function rowParts(button: HTMLElement) {
  const paragraphs = button.querySelectorAll("p");
  const status = button.querySelector("span.rounded-full");
  return {
    title: paragraphs[0]?.textContent,
    meta: paragraphs[1]?.textContent,
    status: status?.textContent,
    statusClass: status?.className ?? "",
  };
}

function kpiValue(label: string): string | null | undefined {
  return screen.getByText(label, { selector: "p" }).nextElementSibling?.firstElementChild?.textContent;
}

function noticeCard(title: string): HTMLElement {
  const titleNode = screen.getByText(title, { selector: "p" });
  return titleNode.parentElement as HTMLElement;
}

function typeSearch(entity: EntityConfig, value: string) {
  const input = within(getPanel(entity.panel)).getByPlaceholderText(entity.placeholder);
  fireEvent.change(input, { target: { value } });
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

function searchCalls(api: typeof mocks.getVehicles): unknown[] {
  return api.mock.calls.filter(([params]) => "search" in (params as Record<string, string>)).map(([params]) => params);
}

function expectRows(panel: HTMLElement, rows: RowExpectation[]) {
  const buttons = rowButtons(panel);
  expect(buttons).toHaveLength(rows.length);
  rows.forEach((row, index) => {
    const parts = rowParts(buttons[index]);
    expect(parts.title).toBe(row.title);
    expect(parts.meta).toBe(row.meta);
    expect(parts.status).toBe(row.status);
    expect(parts.statusClass).toContain(row.tone);
  });
}

function expectModal(modal: { title: string; description: string; src: string }) {
  expect(screen.getByRole("heading", { level: 2, name: modal.title })).toBeInTheDocument();
  expect(screen.getByText(modal.description, { selector: "p" })).toBeInTheDocument();
  expect(screen.getByTitle(modal.title)).toHaveAttribute("src", modal.src);
}

function closeModal() {
  fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
  expect(screen.queryByText("Workspace rapido")).not.toBeInTheDocument();
}

async function renderPage() {
  render(<OperazioniDashboardPage />);
  await flush();
}

describe("Operazioni dashboard page (R170 characterization)", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    deferredControl.pinned = null;
    mocks.getVehicles.mockResolvedValue(emptyPayload());
    mocks.getActivities.mockResolvedValue(emptyPayload());
    mocks.getReports.mockResolvedValue(emptyPayload());
    mocks.getCases.mockResolvedValue(emptyPayload());
    mocks.getVehicleAutodocSyncStatus.mockResolvedValue(null);
  });

  test("renders the module wrapper and loads the four lists and AUTODOC status once, in order", async () => {
    const pending = deferred<ListPayload>();
    mocks.getVehicles.mockReturnValueOnce(pending.promise);
    render(<OperazioniDashboardPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
    expect(
      screen.getByText("Vista operativa di mezzi, attività, segnalazioni dal campo e pratiche interne."),
    ).toBeInTheDocument();
    for (const entity of ENTITIES) {
      expect(within(getPanel(entity.panel)).getByText(entity.loading)).toBeInTheDocument();
      expect(entity.api).toHaveBeenCalledTimes(1);
      expect(entity.api).toHaveBeenCalledWith({ page_size: "5" });
    }
    expect(mocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(1);
    const order = [
      mocks.getVehicles,
      mocks.getActivities,
      mocks.getReports,
      mocks.getCases,
      mocks.getVehicleAutodocSyncStatus,
    ].map((mock) => mock.mock.invocationCallOrder[0]);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(mocks.queueVehicleAutodocSync).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({ items: [] });
    });
    for (const entity of ENTITIES) {
      const panel = getPanel(entity.panel);
      expect(within(panel).queryByText(entity.loading)).not.toBeInTheDocument();
      expect(within(panel).getByText(entity.emptyTitle)).toBeInTheDocument();
      expect(within(panel).getByText(entity.emptyDescription)).toBeInTheDocument();
      expect(within(panel).getByPlaceholderText(entity.placeholder)).toHaveValue("");
      expect(panelCount(panel)).toBe("0");
    }
    expect(screen.getByText("Dati di sintesi")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento non riuscito")).not.toBeInTheDocument();
    expect(screen.queryByText("Workspace rapido")).not.toBeInTheDocument();
    for (const entity of ENTITIES) {
      expect(searchCalls(entity.api)).toEqual([]);
    }
  });

  test("KPI totals use numeric totals, fall back to item count and to zero", async () => {
    mocks.getVehicles.mockResolvedValue({ items: ROW_FIXTURES.vehicles.items, total: 12 });
    mocks.getActivities.mockResolvedValue({ items: ROW_FIXTURES.activities.items });
    mocks.getReports.mockResolvedValue({});
    mocks.getCases.mockResolvedValue({ items: ROW_FIXTURES.cases.items, total: "9" });
    await renderPage();

    expect(kpiValue("Mezzi")).toBe("12");
    expect(kpiValue("Attività")).toBe("3");
    expect(kpiValue("Segnalazioni")).toBe("0");
    expect(kpiValue("Pratiche")).toBe("2");
    expect(panelCount(getPanel("Mezzi recenti"))).toBe("3");
    expect(panelCount(getPanel("Attività recenti"))).toBe("3");
    expect(panelCount(getPanel("Segnalazioni recenti"))).toBe("0");
    expect(panelCount(getPanel("Pratiche recenti"))).toBe("2");
    expect(within(getPanel("Segnalazioni recenti")).getByText("Nessuna segnalazione")).toBeInTheDocument();
  });

  test("payloads without items render empty lists while keeping the numeric totals", async () => {
    for (const entity of ENTITIES) {
      entity.api.mockResolvedValue({ total: 4 });
    }
    await renderPage();
    for (const [label, entity] of [
      ["Mezzi", ENTITIES[0]],
      ["Attività", ENTITIES[1]],
      ["Segnalazioni", ENTITIES[2]],
      ["Pratiche", ENTITIES[3]],
    ] as const) {
      expect(kpiValue(label)).toBe("4");
      const panel = getPanel(entity.panel);
      expect(panelCount(panel)).toBe("0");
      expect(within(panel).getByText(entity.emptyTitle)).toBeInTheDocument();
    }
  });

  test.each([
    [new Error("Backend non raggiungibile"), "Backend non raggiungibile"],
    ["boom", "Errore nel caricamento dati"],
  ])("load failure %# shows the danger notice and stops loading", async (failure, message) => {
    mocks.getCases.mockRejectedValue(failure);
    mocks.getVehicles.mockResolvedValue({ items: ROW_FIXTURES.vehicles.items, total: 3 });
    await renderPage();

    const card = noticeCard("Caricamento non riuscito");
    expect(card).toHaveTextContent(message);
    expect(card.className).toContain("border-red-200");
    expect(screen.queryByText("Dati di sintesi")).not.toBeInTheDocument();
    for (const entity of ENTITIES) {
      expect(within(getPanel(entity.panel)).queryByText(entity.loading)).not.toBeInTheDocument();
      expect(within(getPanel(entity.panel)).getByText(entity.emptyTitle)).toBeInTheDocument();
    }
    expect(kpiValue("Mezzi")).toBe("0");
  });

  describe("AUTODOC sync", () => {
    test("shows the empty status when no job exists", async () => {
      await renderPage();
      const card = noticeCard("Sync AUTODOC");
      expect(card).toHaveTextContent("Nessun job AUTODOC eseguito.");
      expect(card.className).not.toContain("border-red-200");
    });

    test("summarizes the last job with counters and zero fallbacks", async () => {
      mocks.getVehicleAutodocSyncStatus.mockResolvedValue({
        job_id: "job-1",
        status: "completed",
        records_synced: 3,
        records_skipped: 1,
        records_errors: 2,
      });
      await renderPage();
      expect(noticeCard("Sync AUTODOC")).toHaveTextContent("Ultimo job completed. Synced 3, skip 1, errori 2.");
    });

    test.each([
      [new Error("Stato non disponibile"), "Stato non disponibile"],
      [{ code: 500 }, "Errore stato sync AUTODOC"],
    ])("status failure %# shows a danger notice", async (failure, message) => {
      mocks.getVehicleAutodocSyncStatus.mockRejectedValue(failure);
      await renderPage();
      const card = noticeCard("Sync AUTODOC");
      expect(card).toHaveTextContent(message);
      expect(card.className).toContain("border-red-200");
    });

    test("queues a forced sync, shows loading, then the queued job and clears a previous error", async () => {
      mocks.getVehicleAutodocSyncStatus.mockRejectedValue(new Error("Stato non disponibile"));
      await renderPage();
      const pending = deferred<{ job: Record<string, unknown> }>();
      mocks.queueVehicleAutodocSync.mockReturnValue(pending.promise);

      fireEvent.click(screen.getByRole("button", { name: "Sincronizza dettagli automezzi" }));
      const loadingButton = screen.getByRole("button", { name: "Sincronizzazione..." });
      expect(loadingButton).toBeDisabled();
      expect(mocks.queueVehicleAutodocSync).toHaveBeenCalledTimes(1);
      expect(mocks.queueVehicleAutodocSync).toHaveBeenCalledWith({ only_with_autodoc_url: true, force_refresh: true });

      await act(async () => {
        pending.resolve({
          job: { job_id: "job-2", status: "queued", records_synced: null, records_skipped: null, records_errors: null },
        });
      });
      const card = noticeCard("Sync AUTODOC");
      expect(card).toHaveTextContent("Ultimo job queued. Synced 0, skip 0, errori 0.");
      expect(card.className).not.toContain("border-red-200");
      expect(screen.getByRole("button", { name: "Sincronizza dettagli automezzi" })).toBeEnabled();
      expect(mocks.getVehicleAutodocSyncStatus).toHaveBeenCalledTimes(1);
    });

    test.each([
      [new Error("Coda piena"), "Coda piena"],
      ["nope", "Errore accodamento sync AUTODOC"],
    ])("queue failure %# shows a danger notice and re-enables the button", async (failure, message) => {
      mocks.queueVehicleAutodocSync.mockRejectedValue(failure);
      await renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Sincronizza dettagli automezzi" }));
      await flush();
      const card = noticeCard("Sync AUTODOC");
      expect(card).toHaveTextContent(message);
      expect(card.className).toContain("border-red-200");
      expect(screen.getByRole("button", { name: "Sincronizza dettagli automezzi" })).toBeEnabled();
    });
  });

  test("static navigation links and quick access tiles", async () => {
    await renderPage();
    expect(screen.getByRole("link", { name: "Apri attività" })).toHaveAttribute("href", "/operazioni/attivita");
    expect(screen.getByRole("link", { name: "Apri mezzi" })).toHaveAttribute("href", "/operazioni/mezzi");
    expect(screen.getByRole("link", { name: /Mini-app operatori/ })).toHaveAttribute("href", "/operazioni/miniapp");
    expect(screen.getByRole("link", { name: /Storage allegati/ })).toHaveAttribute("href", "/operazioni/storage");
    expect(screen.getByRole("link", { name: /Bozze locali/ })).toHaveAttribute("href", "/operazioni/miniapp/bozze");
  });

  describe.each(ENTITIES)("$panel", (entity) => {
    test("Apri elenco opens the management modal and Chiudi closes it", async () => {
      await renderPage();
      const panel = getPanel(entity.panel);
      fireEvent.click(within(panel).getByRole("button", { name: `${entity.panel}: apri la gestione in modale` }));
      expectModal(entity.openList);
      closeModal();
    });

    test("recent rows render labels, meta, status and open the detail modal", async () => {
      const fixture = ROW_FIXTURES[entity.key];
      entity.api.mockResolvedValue({ items: fixture.items, total: 40 });
      await renderPage();
      const panel = getPanel(entity.panel);
      expect(panelCount(panel)).toBe(String(fixture.items.length));
      expectRows(panel, fixture.rows);
      for (const [index, row] of fixture.rows.entries()) {
        fireEvent.click(rowButtons(getPanel(entity.panel))[index]);
        expectModal(row.modal);
        closeModal();
      }
    });

    test("search result rows render labels, meta, status and open the detail modal", async () => {
      const fixture = ROW_FIXTURES[entity.key];
      await renderPage();
      entity.api.mockResolvedValueOnce({ items: fixture.items });
      typeSearch(entity, "abc");
      await flush();
      const panel = getPanel(entity.panel);
      expect(panel).toHaveTextContent(`${fixture.items.length} risultati per “abc”`);
      expect(within(panel).queryByText(/Mostrati i primi/)).not.toBeInTheDocument();
      expect(panelCount(panel)).toBe(String(fixture.items.length));
      expectRows(panel, fixture.rows);
      for (const [index, row] of fixture.rows.entries()) {
        fireEvent.click(rowButtons(getPanel(entity.panel))[index]);
        expectModal(row.modal);
        closeModal();
      }
    });

    test("short terms ask for 3 characters, blank terms keep the recent list, no search request", async () => {
      const fixture = ROW_FIXTURES[entity.key];
      entity.api.mockResolvedValue({ items: fixture.items });
      await renderPage();

      typeSearch(entity, "a");
      typeSearch(entity, "ab");
      await flush();
      let panel = getPanel(entity.panel);
      expect(within(panel).getByText("Inserisci almeno 3 caratteri")).toBeInTheDocument();
      expect(within(panel).getByText(entity.hint)).toBeInTheDocument();
      expect(rowButtons(panel)).toHaveLength(0);
      expect(panelCount(panel)).toBe(String(fixture.items.length));

      typeSearch(entity, "   ");
      await flush();
      panel = getPanel(entity.panel);
      expect(within(panel).queryByText("Inserisci almeno 3 caratteri")).not.toBeInTheDocument();
      expectRows(panel, fixture.rows);
      expect(searchCalls(entity.api)).toEqual([]);
      expect(entity.api).toHaveBeenCalledTimes(1);
    });

    test("deferred search trims the term, calls the API once per term and shows the pending state", async () => {
      await renderPage();
      const first = deferred<ListPayload>();
      const second = deferred<ListPayload>();
      entity.api.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

      typeSearch(entity, "a");
      typeSearch(entity, "ab");
      typeSearch(entity, "  abc ");
      await flush();
      let panel = getPanel(entity.panel);
      expect(searchCalls(entity.api)).toEqual([{ search: "abc", page_size: "5" }]);
      expect(within(panel).getByPlaceholderText(entity.placeholder)).toHaveValue("  abc ");
      expect(panel).toHaveTextContent(`${entity.searching} “abc”.`);
      expect(panelCount(panel)).toBe("0");

      await act(async () => {
        first.resolve({ items: ROW_FIXTURES[entity.key].items.slice(0, 1), total: 7 });
      });
      panel = getPanel(entity.panel);
      expect(panel).toHaveTextContent("7 risultati per “abc”");
      expect(within(panel).getByText("Mostrati i primi 1")).toBeInTheDocument();
      expect(panelCount(panel)).toBe("7");

      typeSearch(entity, "abcd");
      await flush();
      panel = getPanel(entity.panel);
      expect(searchCalls(entity.api)).toEqual([
        { search: "abc", page_size: "5" },
        { search: "abcd", page_size: "5" },
      ]);
      expect(panel).toHaveTextContent(`${entity.searching} “abcd”.`);
      // the previous total is kept while the new request is in flight
      expect(panelCount(panel)).toBe("7");

      await act(async () => {
        second.resolve({ items: [] });
      });
      panel = getPanel(entity.panel);
      expect(within(panel).getByText(entity.notFoundTitle)).toBeInTheDocument();
      expect(within(panel).getByText(`${entity.notFoundSubject} “abcd”.`)).toBeInTheDocument();
      expect(panelCount(panel)).toBe("0");

      typeSearch(entity, "ab");
      await flush();
      panel = getPanel(entity.panel);
      expect(within(panel).getByText("Inserisci almeno 3 caratteri")).toBeInTheDocument();
      expect(searchCalls(entity.api)).toHaveLength(2);

      for (const other of ENTITIES.filter((candidate) => candidate.key !== entity.key)) {
        expect(searchCalls(other.api)).toEqual([]);
      }
    });

    test.each([
      ["Error", new Error("Ricerca non disponibile"), "Ricerca non disponibile"],
      ["non-Error", { status: 503 }, null],
    ])("search failure (%s) shows an error box that clears on the next term", async (_label, failure, message) => {
      await renderPage();
      entity.api.mockRejectedValueOnce(failure);
      typeSearch(entity, "abc");
      await flush();
      let panel = getPanel(entity.panel);
      const expected = message ?? entity.errorFallback;
      expect(within(panel).getByText(expected)).toBeInTheDocument();
      expect(panelCount(panel)).toBe("0");

      const pending = deferred<ListPayload>();
      entity.api.mockReturnValueOnce(pending.promise);
      typeSearch(entity, "abcd");
      await flush();
      panel = getPanel(entity.panel);
      expect(within(panel).queryByText(expected)).not.toBeInTheDocument();
      expect(panel).toHaveTextContent(`${entity.searching} “abcd”.`);
    });

    test("search payload without items shows the not-found state with zero count", async () => {
      await renderPage();
      entity.api.mockResolvedValueOnce({});
      typeSearch(entity, "xyz");
      await flush();
      const panel = getPanel(entity.panel);
      expect(within(panel).getByText(entity.notFoundTitle)).toBeInTheDocument();
      expect(within(panel).getByText(`${entity.notFoundSubject} “xyz”.`)).toBeInTheDocument();
      expect(panelCount(panel)).toBe("0");
    });

    test("while the deferred term lags, content follows the typed term and the badge the deferred one", async () => {
      const fixture = ROW_FIXTURES[entity.key];
      entity.api.mockResolvedValue({ items: fixture.items });
      await renderPage();
      deferredControl.pinned = "";

      typeSearch(entity, "abc");
      await flush();
      const panel = getPanel(entity.panel);
      // content uses the immediate term: no recent rows, empty search state for "abc"
      expect(rowButtons(panel)).toHaveLength(0);
      expect(within(panel).getByText(entity.notFoundTitle)).toBeInTheDocument();
      expect(within(panel).getByText(`${entity.notFoundSubject} “abc”.`)).toBeInTheDocument();
      // badge uses the deferred term (still empty): recent list length
      expect(panelCount(panel)).toBe(String(fixture.items.length));
      // the search effect is keyed on the deferred term: no request yet
      expect(searchCalls(entity.api)).toEqual([]);
    });

    test("stale responses of a superseded term are ignored (resolve and reject)", async () => {
      await renderPage();
      const staleResolve = deferred<ListPayload>();
      const staleReject = deferred<ListPayload>();
      const current = deferred<ListPayload>();
      entity.api
        .mockReturnValueOnce(staleResolve.promise)
        .mockReturnValueOnce(staleReject.promise)
        .mockReturnValueOnce(current.promise);

      typeSearch(entity, "abc");
      await flush();
      typeSearch(entity, "abcd");
      await flush();
      typeSearch(entity, "abcde");
      await flush();
      expect(searchCalls(entity.api)).toEqual([
        { search: "abc", page_size: "5" },
        { search: "abcd", page_size: "5" },
        { search: "abcde", page_size: "5" },
      ]);

      await act(async () => {
        staleResolve.resolve({ items: ROW_FIXTURES[entity.key].items, total: 99 });
        staleReject.reject(new Error("stale failure"));
      });
      let panel = getPanel(entity.panel);
      expect(panel).toHaveTextContent(`${entity.searching} “abcde”.`);
      expect(within(panel).queryByText("stale failure")).not.toBeInTheDocument();
      expect(panelCount(panel)).toBe("0");

      await act(async () => {
        current.resolve({ items: ROW_FIXTURES[entity.key].items.slice(0, 1), total: 1 });
      });
      panel = getPanel(entity.panel);
      expect(panel).toHaveTextContent("1 risultati per “abcde”");
      expect(rowButtons(panel)).toHaveLength(1);
    });

    test("clearing the term cancels the in-flight search and restores the recent list", async () => {
      const fixture = ROW_FIXTURES[entity.key];
      entity.api.mockResolvedValue({ items: fixture.items });
      await renderPage();
      const pending = deferred<ListPayload>();
      entity.api.mockReturnValueOnce(pending.promise);

      typeSearch(entity, "abc");
      await flush();
      typeSearch(entity, "");
      await flush();
      await act(async () => {
        pending.resolve({ items: [], total: 0 });
      });
      const panel = getPanel(entity.panel);
      expectRows(panel, fixture.rows);
      expect(within(panel).queryByText(entity.notFoundTitle)).not.toBeInTheDocument();
      expect(panelCount(panel)).toBe(String(fixture.items.length));
    });
  });

  test("searches in different panels are independent and follow user order", async () => {
    await renderPage();
    typeSearch(ENTITIES[2], "rete");
    typeSearch(ENTITIES[0], "iveco");
    typeSearch(ENTITIES[3], "pompa");
    typeSearch(ENTITIES[1], "sfalcio");
    await flush();

    const calls = ENTITIES.map((entity) => {
      const index = entity.api.mock.calls.findIndex(([params]) => "search" in (params as Record<string, string>));
      return { key: entity.key, params: entity.api.mock.calls[index][0], order: entity.api.mock.invocationCallOrder[index] };
    });
    expect(calls.map(({ key, params }) => [key, params])).toEqual([
      ["vehicles", { search: "iveco", page_size: "5" }],
      ["activities", { search: "sfalcio", page_size: "5" }],
      ["reports", { search: "rete", page_size: "5" }],
      ["cases", { search: "pompa", page_size: "5" }],
    ]);
    const byOrder = [...calls].sort((a, b) => a.order - b.order).map(({ key }) => key);
    expect(byOrder).toEqual(["reports", "vehicles", "cases", "activities"]);
    for (const entity of ENTITIES) {
      expect(searchCalls(entity.api)).toHaveLength(1);
      expect(within(getPanel(entity.panel)).getByText(entity.notFoundTitle)).toBeInTheDocument();
    }
  });
});
