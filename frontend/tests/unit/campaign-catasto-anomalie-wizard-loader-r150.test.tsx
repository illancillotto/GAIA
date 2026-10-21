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
  adeSummary: vi.fn(),
  adeCandidates: vi.fn(),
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
  catastoGetAdeStatusScanSummary: mocks.adeSummary,
  catastoGetAdeStatusScanCandidates: mocks.adeCandidates,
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

function cfItem(id: string, overrides: Partial<CatAnomaliaCfWizardItem> = {}): CatAnomaliaCfWizardItem {
  return {
    anomalia_id: id,
    utenza_id: "utenza-1",
    particella_id: "parcel-1",
    anno_campagna: 2026,
    tipo: "VAL-02-cf_invalido",
    severita: "error",
    descrizione: "Codice fiscale da correggere",
    status: "aperta",
    denominazione: `Utenza ${id}`,
    codice_fiscale: "OLD-CF",
    codice_fiscale_raw: "old raw",
    num_distretto: 7,
    nome_comune: "Comune originale",
    sezione_catastale: "A",
    foglio: "12",
    particella: "34",
    subalterno: "2",
    error_code: "INVALID_LENGTH",
    suggested_codice_fiscale: "RSSMRA80A01H501U",
    created_at: "2026-10-09T09:00:00Z",
    ...overrides,
  };
}

function comuneCandidate(id: string): CatAnomaliaComuneCandidate {
  return {
    id,
    nome_comune: `Comune ${id}`,
    nome_comune_legacy: `Legacy ${id}`,
    codice_catastale: "H501",
    cod_comune_capacitas: 101,
    codice_comune_formato_numerico: 101,
    codice_comune_numerico_2017_2025: 101,
    sigla_provincia: "RM",
    match_score: 0.5,
  };
}

function comuneItem(id: string, candidates = [comuneCandidate("first"), comuneCandidate("second")]): CatAnomaliaComuneWizardItem {
  return {
    anomalia_id: id,
    utenza_id: "utenza-1",
    anno_campagna: 2026,
    tipo: "VAL-04-comune_invalido",
    severita: "error",
    descrizione: "Comune da riallineare",
    status: "aperta",
    denominazione: `Utenza ${id}`,
    nome_comune: "Comune originale",
    cod_comune_capacitas: 90,
    source_cod_comune_capacitas: 91,
    num_distretto: 7,
    sezione_catastale: "B",
    foglio: "23",
    particella: "45",
    subalterno: "3",
    candidates,
    created_at: "2026-10-09T11:00:00Z",
  };
}

function particellaCandidate(id: string): CatAnomaliaParticellaCandidate {
  return {
    id,
    cod_comune_capacitas: 101,
    codice_catastale: "H501",
    nome_comune: `Comune ${id}`,
    sezione_catastale: "B",
    foglio: "23",
    particella: "45",
    subalterno: "3",
    num_distretto: "7",
    nome_distretto: "Distretto sette",
    ha_anagrafica: true,
    match_score: 0.5,
  };
}

function particellaItem(
  id: string,
  candidates = [particellaCandidate("first"), particellaCandidate("second")],
): CatAnomaliaParticellaWizardItem {
  return {
    anomalia_id: id,
    utenza_id: "utenza-1",
    anno_campagna: 2026,
    tipo: "VAL-05-particella_assente",
    severita: "error",
    descrizione: "Particella da collegare",
    status: "aperta",
    denominazione: `Utenza ${id}`,
    nome_comune: "Comune originale",
    cod_comune_capacitas: 90,
    num_distretto: 7,
    sezione_catastale: "A",
    foglio: "12",
    particella: "34",
    subalterno: "1",
    candidates,
    created_at: "2026-10-11T11:00:00Z",
  };
}

function response<Item>(items: Item[], total = items.length, page = 1) {
  return { items, total, page, page_size: 25 };
}

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((fulfill) => { resolve = fulfill; });
  return { promise, resolve };
}

type WizardCase = {
  id: "cf" | "comune" | "particella";
  title: string;
  api: () => ReturnType<typeof vi.fn>;
  item: (id: string) => unknown;
  defaultError: string;
};

const WIZARDS: WizardCase[] = [
  {
    id: "cf",
    title: "Wizard codice fiscale",
    api: () => mocks.cfItems,
    item: (id) => cfItem(id),
    defaultError: "Errore caricamento workspace CF",
  },
  {
    id: "comune",
    title: "Wizard comune invalido",
    api: () => mocks.comuneItems,
    item: (id) => comuneItem(id),
    defaultError: "Errore caricamento workspace comuni",
  },
  {
    id: "particella",
    title: "Wizard particella assente",
    api: () => mocks.particellaItems,
    item: (id) => particellaItem(id),
    defaultError: "Errore caricamento workspace particelle",
  },
];

const OTHER_APIS = {
  cf: () => [mocks.comuneItems, mocks.particellaItems],
  comune: () => [mocks.cfItems, mocks.particellaItems],
  particella: () => [mocks.cfItems, mocks.comuneItems],
};

function wizard(title: string) {
  return screen.getByText(title).closest<HTMLElement>("article")!;
}

function row(id: string) {
  return screen.getByText(`Utenza ${id}`).closest<HTMLDivElement>("div.rounded-2xl")!;
}

function cfInput(id: string) {
  return within(row(id)).getByLabelText("Correzione CF / P.IVA");
}

function radio(id: string, candidateId: string) {
  return within(row(id)).getByRole("radio", { name: new RegExp(`Comune ${candidateId} `) });
}

async function clickNext(title: string) {
  await waitFor(() => expect(within(wizard(title)).getByRole("button", { name: "Successiva" })).toBeEnabled());
  fireEvent.click(within(wizard(title)).getByRole("button", { name: "Successiva" }));
}

async function settle(title: string) {
  await waitFor(() => expect(within(wizard(title)).queryByText("Sincronizzazione...")).not.toBeInTheDocument());
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("token");
  mocks.list.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
  mocks.summary.mockResolvedValue({ buckets: [], total: 0 });
  mocks.cfItems.mockResolvedValue(response([]));
  mocks.comuneItems.mockResolvedValue(response([]));
  mocks.particellaItems.mockResolvedValue(response([]));
  mocks.adeSummary.mockResolvedValue({});
  mocks.adeCandidates.mockResolvedValue({ items: [], total: 0 });
  mocks.batches.mockResolvedValue([]);
  mocks.users.mockResolvedValue({ items: [] });
  mocks.categories.mockResolvedValue([]);
  mocks.severities.mockResolvedValue([]);
});

afterEach(cleanup);

describe("R150 characterization matrix of the three anomalie wizard loaders", () => {
  test.each(WIZARDS)("$id: payload, kept rows on failure and clamp without clearing the previous error", async (wizardCase) => {
    const api = wizardCase.api();
    mocks.params = new URLSearchParams(`tab=${wizardCase.id}&anno=2025&distretto=07&tipo=ignored&page=4`);
    api.mockResolvedValueOnce(response([wizardCase.item("x-1")], 51));
    render(<CatastoAnomaliePage />);
    await screen.findByText("Utenza x-1");
    expect(api).toHaveBeenCalledExactlyOnceWith("token", {
      status: "aperta", anno: 2025, distretto: "07", page: 1, pageSize: 25,
    });
    for (const other of OTHER_APIS[wizardCase.id]()) {
      expect(other).not.toHaveBeenCalled();
    }

    api.mockRejectedValueOnce(new Error("page two down"));
    await clickNext(wizardCase.title);
    expect(await within(wizard(wizardCase.title)).findByText("page two down")).toBeInTheDocument();
    expect(api).toHaveBeenLastCalledWith("token", {
      status: "aperta", anno: 2025, distretto: "07", page: 2, pageSize: 25,
    });
    expect(screen.getByText("Utenza x-1")).toBeInTheDocument();

    const recovery = deferred<ReturnType<typeof response>>();
    api.mockResolvedValueOnce(response([], 51, 3)).mockReturnValueOnce(recovery.promise);
    await clickNext(wizardCase.title);
    await waitFor(() => expect(api).toHaveBeenCalledTimes(4));
    expect(api).toHaveBeenNthCalledWith(3, "token", expect.objectContaining({ page: 3 }));
    expect(api).toHaveBeenNthCalledWith(4, "token", expect.objectContaining({ page: 1 }));
    expect(within(wizard(wizardCase.title)).getByText("page two down")).toBeInTheDocument();
    expect(screen.getByText("Utenza x-1")).toBeInTheDocument();

    await act(async () => { recovery.resolve(response([wizardCase.item("x-2")], 1)); });
    await settle(wizardCase.title);
    expect(within(wizard(wizardCase.title)).queryByText("page two down")).not.toBeInTheDocument();
    expect(screen.queryByText("Utenza x-1")).not.toBeInTheDocument();
    expect(screen.getByText("Utenza x-2")).toBeInTheDocument();
    expect(api).toHaveBeenCalledTimes(4);
  });

  test.each(WIZARDS)("$id: non-Error rejection shows its own default message", async (wizardCase) => {
    mocks.params = new URLSearchParams(`tab=${wizardCase.id}`);
    wizardCase.api().mockRejectedValueOnce("opaque");
    render(<CatastoAnomaliePage />);
    expect(await within(wizard(wizardCase.title)).findByText(wizardCase.defaultError)).toBeInTheDocument();
    for (const other of WIZARDS.filter((entry) => entry.id !== wizardCase.id)) {
      expect(screen.queryByText(other.defaultError)).not.toBeInTheDocument();
    }
  });

  test.each(WIZARDS)("$id: no token means no wizard request", async (wizardCase) => {
    mocks.params = new URLSearchParams(`tab=${wizardCase.id}`);
    mocks.token.mockReturnValue(null);
    render(<CatastoAnomaliePage />);
    await screen.findByText(wizardCase.title);
    await act(async () => { await Promise.resolve(); });
    expect(wizardCase.api()).not.toHaveBeenCalled();
    expect(screen.queryByText(wizardCase.defaultError)).not.toBeInTheDocument();
  });

  test("cf: user drafts survive reload, empty fallback drafts are refilled, suggestion falls back to current CF", async () => {
    mocks.params = new URLSearchParams("tab=cf");
    mocks.cfItems.mockResolvedValueOnce(response([
      cfItem("cf-1", { suggested_codice_fiscale: "SUGGESTED1" }),
      cfItem("cf-2", { suggested_codice_fiscale: null, codice_fiscale: "CURRENT2" }),
      cfItem("cf-3", { suggested_codice_fiscale: null, codice_fiscale: null }),
    ], 51));
    render(<CatastoAnomaliePage />);
    await screen.findByText("Utenza cf-1");
    await settle("Wizard codice fiscale");
    expect(cfInput("cf-1")).toHaveValue("SUGGESTED1");
    expect(cfInput("cf-2")).toHaveValue("CURRENT2");
    expect(cfInput("cf-3")).toHaveValue("");
    fireEvent.change(cfInput("cf-1"), { target: { value: "USERVALUE" } });

    mocks.cfItems.mockResolvedValueOnce(response([
      cfItem("cf-1", { suggested_codice_fiscale: "OTHER1" }),
      cfItem("cf-2", { suggested_codice_fiscale: "OTHER2" }),
      cfItem("cf-3", { suggested_codice_fiscale: "REFILLED3" }),
    ], 51, 2));
    await clickNext("Wizard codice fiscale");
    await waitFor(() => expect(mocks.cfItems).toHaveBeenCalledTimes(2));
    await settle("Wizard codice fiscale");
    expect(cfInput("cf-1")).toHaveValue("USERVALUE");
    expect(cfInput("cf-2")).toHaveValue("CURRENT2");
    expect(cfInput("cf-3")).toHaveValue("REFILLED3");
  });

  test.each([
    { id: "comune", title: "Wizard comune invalido", api: () => mocks.comuneItems, item: comuneItem },
    { id: "particella", title: "Wizard particella assente", api: () => mocks.particellaItems, item: particellaItem },
  ] as const)("$id: chosen candidate survives reload and rows without candidates get no draft until one appears", async (entry) => {
    mocks.params = new URLSearchParams(`tab=${entry.id}`);
    const api = entry.api();
    const makeItem = entry.item as (id: string, candidates?: never[]) => unknown;
    api.mockResolvedValueOnce(response([makeItem("x-1"), makeItem("x-2", [])], 51));
    render(<CatastoAnomaliePage />);
    await screen.findByText("Utenza x-1");
    await settle(entry.title);
    expect(radio("x-1", "first")).toBeChecked();
    expect(within(row("x-2")).queryByRole("radio")).not.toBeInTheDocument();
    fireEvent.click(radio("x-1", "second"));
    expect(radio("x-1", "second")).toBeChecked();

    api.mockResolvedValueOnce(response([makeItem("x-1"), makeItem("x-2")], 51, 2));
    await clickNext(entry.title);
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    await settle(entry.title);
    expect(radio("x-1", "second")).toBeChecked();
    expect(radio("x-1", "first")).not.toBeChecked();
    expect(radio("x-2", "first")).toBeChecked();
  });
});
