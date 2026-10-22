import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CatastoAnomaliePage from "@/app/catasto/anomalie/page";
import type {
  CatAnomaliaCfWizardItem,
  CatAnomaliaComuneCandidate,
  CatAnomaliaComuneWizardItem,
  CatAnomaliaParticellaCandidate,
  CatAnomaliaParticellaWizardItem,
} from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams("tab=cf"),
  router: { replace: vi.fn() },
  token: vi.fn(),
  list: vi.fn(),
  summary: vi.fn(),
  cfItems: vi.fn(),
  comuneItems: vi.fn(),
  particellaItems: vi.fn(),
  applyCf: vi.fn(),
  applyComune: vi.fn(),
  applyParticella: vi.fn(),
  adeSummary: vi.fn(),
  adeCandidates: vi.fn(),
  runAde: vi.fn(),
  batches: vi.fn(),
  users: vi.fn(),
  categories: vi.fn(),
  severities: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => mocks.router,
  useSearchParams: () => mocks.params,
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api/catasto", () => ({
  catastoListAnomalie: mocks.list,
  catastoGetAnomalieSummary: mocks.summary,
  catastoGetCfWizardItems: mocks.cfItems,
  catastoGetComuneWizardItems: mocks.comuneItems,
  catastoGetParticellaWizardItems: mocks.particellaItems,
  catastoApplyCfWizard: mocks.applyCf,
  catastoApplyComuneWizard: mocks.applyComune,
  catastoApplyParticellaWizard: mocks.applyParticella,
  catastoGetAdeStatusScanSummary: mocks.adeSummary,
  catastoGetAdeStatusScanCandidates: mocks.adeCandidates,
  catastoRunAdeStatusScan: mocks.runAde,
}));
vi.mock("@/lib/api", () => ({
  getElaborazioneBatches: mocks.batches,
  listApplicationUsers: mocks.users,
}));
vi.mock("@/features/operazioni/api/client", () => ({
  getReportCategories: mocks.categories,
  getReportSeverities: mocks.severities,
}));
vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: (props: { children: ReactNode }) => <>{props.children}</>,
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({ ElaborazioneWorkspaceModal: () => null }));
vi.mock("@/components/catasto/workspace-modal", () => ({ CatastoWorkspaceModal: () => null }));

const HEADER_CLASS = "flex items-start justify-between gap-4";
const PILL_CLASS = "rounded-full bg-[#eef5ef] px-3 py-1 text-sm font-medium text-[#1D4E35]";
const HOW_TO_CLASS = "mt-4 rounded-2xl border border-[#d9dfd6] bg-[#f6faf6] px-4 py-3 text-sm text-gray-700";
const LOADING_CLASS = "mt-4 rounded-xl border border-gray-100 bg-gray-50 px-4 py-5 text-sm text-gray-500";
const LIST_CLASS = "mt-5 space-y-4";
const PAGINATION_CLASS = "flex items-center justify-between gap-3 border-t border-gray-100 px-4 py-3";
const TOOLBAR_CLASS = "mt-4 flex flex-wrap items-center gap-3";
const ADE_SUMMARY = { total_unmatched: 0, pending: 0, last_checked_at: null, buckets: [] };

function cfItem(id: string): CatAnomaliaCfWizardItem {
  return {
    anomalia_id: id, utenza_id: null, particella_id: null, anno_campagna: null, tipo: "VAL-02-cf_invalido",
    severita: "error", descrizione: null, status: "aperta", denominazione: `Utenza ${id}`, codice_fiscale: null,
    codice_fiscale_raw: null, num_distretto: null, nome_comune: null, sezione_catastale: null, foglio: null,
    particella: null, subalterno: null, error_code: null, suggested_codice_fiscale: null,
    created_at: "2026-10-08T12:00:00Z",
  };
}

function comuneCandidate(id: string): CatAnomaliaComuneCandidate {
  return {
    id, nome_comune: `Comune ${id}`, nome_comune_legacy: null, codice_catastale: null, cod_comune_capacitas: 100,
    codice_comune_formato_numerico: null, codice_comune_numerico_2017_2025: null, sigla_provincia: null,
    match_score: 0.9,
  };
}

function comuneItem(id: string, candidates: CatAnomaliaComuneCandidate[]): CatAnomaliaComuneWizardItem {
  return {
    anomalia_id: id, utenza_id: null, anno_campagna: null, tipo: "VAL-04-comune_invalido", severita: "error",
    descrizione: null, status: "aperta", denominazione: `Utenza ${id}`, nome_comune: null,
    cod_comune_capacitas: null, source_cod_comune_capacitas: null, num_distretto: null, sezione_catastale: null,
    foglio: null, particella: null, subalterno: null, candidates, created_at: "2026-10-09T11:00:00Z",
  };
}

function particellaCandidate(id: string): CatAnomaliaParticellaCandidate {
  return {
    id, cod_comune_capacitas: 101, codice_catastale: null, nome_comune: null, sezione_catastale: null,
    foglio: "1", particella: id, subalterno: null, num_distretto: "7", nome_distretto: null, ha_anagrafica: false,
    match_score: 0.5,
  };
}

function particellaItem(id: string, candidates: CatAnomaliaParticellaCandidate[]): CatAnomaliaParticellaWizardItem {
  return {
    anomalia_id: id, utenza_id: null, anno_campagna: null, tipo: "VAL-05-particella_assente", severita: "error",
    descrizione: null, status: "aperta", denominazione: `Utenza ${id}`, nome_comune: null, sezione_catastale: null,
    foglio: null, particella: null, subalterno: null, cod_comune_capacitas: null, num_distretto: null, candidates,
    created_at: "2026-10-11T11:00:00Z",
  };
}

type Mode = "cf" | "comune" | "particella";

const SHELL: Record<Mode, {
  title: string;
  copy: string;
  howTo: string;
  loading: string;
  emptyTitle: string;
  emptyDescription: string;
  fetch: () => ReturnType<typeof vi.fn>;
  row: (id: string) => unknown;
}> = {
  cf: {
    title: "Wizard codice fiscale",
    copy: "Correggi `VAL-02-cf_invalido` e `VAL-03-cf_mancante` senza uscire dal flusso: inserisci il dato corretto e chiudi automaticamente le anomalie CF collegate.",
    howTo: "Come usarlo: controlla il CF attuale, usa il suggerimento se presente oppure digita il valore corretto, poi conferma con `Applica correzione`.",
    loading: "Caricamento workspace CF...",
    emptyTitle: "Nessuna anomalia CF aperta",
    emptyDescription: "Per anno e distretto correnti non risultano righe `VAL-02` o `VAL-03` da correggere.",
    fetch: () => mocks.cfItems,
    row: cfItem,
  },
  comune: {
    title: "Wizard comune invalido",
    copy: "Scegli il comune corretto tra le candidate proposte, verifica l'anteprima prima/dopo e applica la correzione singola o batch.",
    howTo: "Come usarlo: lascia selezionata la candidata migliore, controlla l'anteprima e usa `Applica batch` solo dopo aver rivisto le righe selezionate.",
    loading: "Caricamento workspace comuni...",
    emptyTitle: "Nessuna anomalia comune aperta",
    emptyDescription: "Per anno e distretto correnti non risultano righe `VAL-04` da riallineare.",
    fetch: () => mocks.comuneItems,
    row: (id) => comuneItem(id, [comuneCandidate(`${id}-c`)]),
  },
  particella: {
    title: "Wizard particella assente",
    copy: "Collega rapidamente `VAL-05-particella_assente` alla particella corretta partendo dalle candidate già ordinate per affinità.",
    howTo: "Come usarlo: se la prima candidata è corretta usa `Seleziona top candidate`, altrimenti filtra le righe senza match e gestiscile nel registro manuale.",
    loading: "Caricamento workspace particelle...",
    emptyTitle: "Nessuna anomalia particella aperta",
    emptyDescription: "Per anno e distretto correnti non risultano righe `VAL-05` da riallineare.",
    fetch: () => mocks.particellaItems,
    row: (id) => particellaItem(id, [particellaCandidate(`${id}-c`)]),
  },
};

const MODES: Mode[] = ["cf", "comune", "particella"];

function listPage<T>(items: T[], total = items.length) {
  return { items, total, page: 1, page_size: 25 };
}

async function mount(mode: Mode): Promise<HTMLElement> {
  mocks.params = new URLSearchParams(`tab=${mode}`);
  render(<CatastoAnomaliePage />);
  const title = await screen.findByText(SHELL[mode].title);
  return title.closest("article")!;
}

async function settle(): Promise<void> {
  await waitFor(() => expect(screen.getByRole("button", { name: "Reset contesto" })).toBeEnabled());
}

function header(article: HTMLElement): { titleText: string; copy: string; pill: string } {
  const element = article.children[0];
  expect(element.className).toBe(HEADER_CLASS);
  expect(element.children).toHaveLength(2);
  const text = element.children[0];
  expect(text.children[0].className).toBe("section-title");
  expect(text.children[1].className).toBe("section-copy mt-1");
  expect(element.children[1].className).toBe(PILL_CLASS);
  return {
    titleText: text.children[0].textContent ?? "",
    copy: text.children[1].textContent ?? "",
    pill: element.children[1].textContent ?? "",
  };
}

function howTo(article: HTMLElement): Element {
  const element = article.children[1];
  expect(element.className).toBe(HOW_TO_CLASS);
  expect(element.children).toHaveLength(1);
  expect(element.children[0].tagName).toBe("SPAN");
  expect(element.children[0].className).toBe("font-medium text-gray-900");
  expect(element.children[0].textContent).toBe("Come usarlo:");
  return element;
}

function body(article: HTMLElement): Element {
  return article.children[article.children.length - 1];
}

function pagesRequested(mock: ReturnType<typeof vi.fn>): number[] {
  return mock.mock.calls.map((call) => (call[1] as { page: number }).page);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("token");
  mocks.list.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
  mocks.summary.mockResolvedValue({ buckets: [], total: 0 });
  mocks.cfItems.mockResolvedValue(listPage([]));
  mocks.comuneItems.mockResolvedValue(listPage([]));
  mocks.particellaItems.mockResolvedValue(listPage([]));
  mocks.applyCf.mockResolvedValue({ applied_count: 1, updated_utenze: 1, closed_anomalies: 1 });
  mocks.applyComune.mockResolvedValue({ applied_count: 1, updated_utenze: 1, closed_anomalies: 1 });
  mocks.applyParticella.mockResolvedValue({ applied_count: 1, updated_utenze: 1, closed_anomalies: 1 });
  mocks.adeSummary.mockResolvedValue(ADE_SUMMARY);
  mocks.adeCandidates.mockResolvedValue({ items: [], total: 0 });
  mocks.runAde.mockResolvedValue({ created: 0, skipped: 0 });
  mocks.batches.mockResolvedValue([]);
  mocks.users.mockResolvedValue({ items: [] });
  mocks.categories.mockResolvedValue([]);
  mocks.severities.mockResolvedValue([]);
});

afterEach(cleanup);

describe.each(MODES)("H01 %s wizard workspace shell", (mode) => {
  const shell = SHELL[mode];

  test("renders header, how-to text and the empty state with the original structure", async () => {
    const article = await mount(mode);
    await settle();

    expect(article.className).toBe("panel-card");
    expect(header(article)).toEqual({ titleText: shell.title, copy: shell.copy, pill: "0 righe su 0" });
    expect(howTo(article).textContent).toBe(shell.howTo);

    const empty = body(article);
    expect(empty.className).toBe("mt-4");
    expect(empty.children).toHaveLength(1);
    expect(within(empty as HTMLElement).getByText(shell.emptyTitle)).toBeInTheDocument();
    expect(within(empty as HTMLElement).getByText(shell.emptyDescription)).toBeInTheDocument();
    expect(within(article).queryByText(shell.loading)).not.toBeInTheDocument();
    expect(within(article).queryByRole("button", { name: "Successiva" })).not.toBeInTheDocument();
  });

  test("shows the syncing pill and loading text while the first page is pending", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    shell.fetch().mockReturnValue(new Promise((done) => { resolve = done; }));
    const article = await mount(mode);

    expect(header(article).pill).toBe("Sincronizzazione...");
    const loading = body(article);
    expect(loading.className).toBe(LOADING_CLASS);
    expect(loading.textContent).toBe(shell.loading);
    expect(within(article).queryByText(shell.emptyTitle)).not.toBeInTheDocument();

    await act(async () => {
      resolve(listPage([shell.row("r-1")], 1));
    });
    await waitFor(() => expect(header(article).pill).toBe("1 righe su 1"));
    expect(within(article).queryByText(shell.loading)).not.toBeInTheDocument();
  });

  test("keeps loaded rows visible while a later page is syncing", async () => {
    shell.fetch().mockResolvedValueOnce(listPage([shell.row("r-1")], 30));
    shell.fetch().mockReturnValue(new Promise(() => undefined));
    const article = await mount(mode);
    await within(article).findByText("Utenza r-1");

    await act(async () => {
      fireEvent.click(within(article).getByRole("button", { name: "Successiva" }));
    });
    await waitFor(() => expect(header(article).pill).toBe("Sincronizzazione..."));
    expect(within(article).getByText("Utenza r-1")).toBeInTheDocument();
    expect(within(article).queryByText(shell.loading)).not.toBeInTheDocument();
  });

  test("lists rows followed by the pagination and moves between pages", async () => {
    shell.fetch().mockResolvedValue(listPage([shell.row("r-1"), shell.row("r-2")], 30));
    const article = await mount(mode);
    await within(article).findByText("Utenza r-2");
    await settle();

    expect(header(article).pill).toBe("2 righe su 30");
    const list = body(article);
    expect(list.className).toBe(LIST_CLASS);
    expect(list.children).toHaveLength(3);
    const pagination = list.children[2] as HTMLElement;
    expect(pagination.className).toBe(PAGINATION_CLASS);
    expect(pagination.textContent).toContain("Pagina 1 di 2");
    const previous = within(pagination).getByRole("button", { name: "Precedente" });
    const next = within(pagination).getByRole("button", { name: "Successiva" });
    expect(previous).toBeDisabled();
    expect(next).toBeEnabled();

    await act(async () => {
      fireEvent.click(next);
    });
    await waitFor(() => expect(pagesRequested(shell.fetch())).toContain(2));
    await waitFor(() => expect(within(article).getByText("Pagina 2 di 2")).toBeInTheDocument());
    expect(within(article).getByRole("button", { name: "Successiva" })).toBeDisabled();

    await act(async () => {
      fireEvent.click(within(article).getByRole("button", { name: "Precedente" }));
    });
    await waitFor(() => expect(within(article).getByText("Pagina 1 di 2")).toBeInTheDocument());
    expect(pagesRequested(shell.fetch()).at(-1)).toBe(1);
  });
});

describe("H01 wizard workspace sections order", () => {
  test("cf places feedback right after the how-to box", async () => {
    mocks.cfItems.mockRejectedValue(new Error("cf down"));
    const article = await mount("cf");
    await within(article).findByText("cf down");
    expect(Array.from(article.children, (child) => child.className)).toEqual([
      HEADER_CLASS,
      HOW_TO_CLASS,
      "mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700",
      "mt-4",
    ]);
  });

  test.each(["comune", "particella"] as const)("%s places toolbar and batch note before the feedback", async (mode) => {
    SHELL[mode].fetch().mockRejectedValue(new Error(`${mode} down`));
    const article = await mount(mode);
    await within(article).findByText(`${mode} down`);
    expect(Array.from(article.children, (child) => child.className)).toEqual([
      HEADER_CLASS,
      HOW_TO_CLASS,
      TOOLBAR_CLASS,
      "mt-4",
      "mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700",
      "mt-4",
    ]);
  });
});

describe.each([
  {
    mode: "comune" as const,
    hint: "Allinea `comune_id`, `cod_comune_capacitas` e `nome_comune` sull'utenza usando il mapping dei comuni validi del dominio.",
    note: "Correzione comune batch da console anomalie",
    placeholder: "Es. Mapping comune validato da operatore",
    withCandidates: (id: string) => comuneItem(id, [comuneCandidate(`${id}-c`)]),
    withoutCandidates: (id: string) => comuneItem(id, []),
    apply: () => mocks.applyComune,
  },
  {
    mode: "particella" as const,
    hint: "1 righe senza match candidato. Selezione esplicita candidata e collegamento massivo sulle righe attualmente in workspace.",
    note: "Collegamento particella batch da console anomalie",
    placeholder: "Es. Match particella validato da operatore",
    withCandidates: (id: string) => particellaItem(id, [particellaCandidate(`${id}-c`)]),
    withoutCandidates: (id: string) => particellaItem(id, []),
    apply: () => mocks.applyParticella,
  },
])("H01 $mode batch controls", ({ mode, hint, note, placeholder, withCandidates, withoutCandidates, apply }) => {
  function toolbar(article: HTMLElement): HTMLElement {
    const element = article.children[2] as HTMLElement;
    expect(element.className).toBe(TOOLBAR_CLASS);
    return element;
  }

  function noteInput(article: HTMLElement): HTMLInputElement {
    const wrapper = article.children[3];
    expect(wrapper.className).toBe("mt-4");
    const label = wrapper.children[0];
    expect(label.tagName).toBe("LABEL");
    expect(label.className).toBe("block text-sm font-medium text-gray-700");
    expect(label.textContent).toBe("Nota batch applicata alle correzioni");
    const input = label.children[0] as HTMLInputElement;
    expect(input.className).toBe("form-control mt-1");
    expect(input.placeholder).toBe(placeholder);
    return input;
  }

  test("renders the batch toolbar in the original order and applies the selected rows with the note", async () => {
    SHELL[mode].fetch().mockResolvedValue(listPage([withCandidates("r-1"), withoutCandidates("r-2")]));
    const article = await mount(mode);
    await within(article).findByText("Utenza r-2");
    await settle();

    const bar = toolbar(article);
    const kids = Array.from(bar.children);
    expect(kids.map((child) => [child.tagName, child.className])).toEqual([
      ["BUTTON", "btn-primary"],
      ["BUTTON", "btn-secondary"],
      ["BUTTON", "btn-secondary"],
      ...(mode === "particella" ? [["LABEL", "text-sm font-medium text-gray-700"]] : []),
      ["SPAN", "text-sm text-gray-500"],
    ]);
    expect(kids.map((child) => child.textContent)).toEqual([
      "Applica batch (1)",
      "Seleziona top candidate",
      "Pulisci selezioni",
      ...(mode === "particella" ? ["VistaTutte le righeSolo senza candidate"] : []),
      hint,
    ]);
    expect((kids[0] as HTMLButtonElement).type).toBe("button");
    expect(kids[0]).toBeEnabled();
    expect(kids[1]).toBeEnabled();
    expect(kids[2]).toBeEnabled();

    const input = noteInput(article);
    expect(input.value).toBe(note);
    fireEvent.change(input, { target: { value: "Nota operatore" } });
    expect(noteInput(article).value).toBe("Nota operatore");

    fireEvent.click(kids[2]);
    expect(kids[0]).toHaveTextContent("Applica batch (0)");
    expect(kids[0]).toBeDisabled();
    fireEvent.click(kids[1]);
    expect(kids[0]).toHaveTextContent("Applica batch (1)");

    let finish: (value: unknown) => void = () => undefined;
    apply().mockReturnValue(new Promise((done) => { finish = done; }));
    await act(async () => {
      fireEvent.click(kids[0]);
    });
    expect(kids[0]).toHaveTextContent("Applicazione batch...");
    expect(kids[0]).toBeDisabled();
    expect(apply()).toHaveBeenCalledTimes(1);
    const payload = apply().mock.calls[0][1] as Array<Record<string, string>>;
    expect(payload).toHaveLength(1);
    expect(payload[0].anomalia_id).toBe("r-1");
    expect(payload[0].note_operatore).toBe("Nota operatore");

    await act(async () => {
      finish({ applied_count: 1, updated_utenze: 1, closed_anomalies: 1 });
    });
    await waitFor(() => expect(kids[0]).toHaveTextContent("Applica batch (1)"));
  });

  test("disables batch, top and clear buttons while the workspace is syncing", async () => {
    SHELL[mode].fetch().mockReturnValue(new Promise(() => undefined));
    const article = await mount(mode);
    const bar = toolbar(article);
    expect(within(bar).getByRole("button", { name: "Applica batch (0)" })).toBeDisabled();
    expect(within(bar).getByRole("button", { name: "Seleziona top candidate" })).toBeDisabled();
    expect(within(bar).getByRole("button", { name: "Pulisci selezioni" })).toBeDisabled();
  });
});

describe("H01 particella view filter", () => {
  test("an emptied view uses the view-specific empty state", async () => {
    mocks.particellaItems.mockResolvedValue(listPage([particellaItem("r-1", [particellaCandidate("c-1")])]));
    const article = await mount("particella");
    await within(article).findByText("Utenza r-1");
    await settle();

    fireEvent.change(within(article).getByRole("combobox"), { target: { value: "without_candidates" } });
    const empty = body(article) as HTMLElement;
    expect(empty.className).toBe("mt-4");
    expect(within(empty).getByText("Nessuna riga nella vista corrente")).toBeInTheDocument();
    expect(within(empty).getByText("Il filtro workspace attuale non restituisce righe visibili.")).toBeInTheDocument();
    expect(header(article).pill).toBe("1 righe su 1");
  });
});
