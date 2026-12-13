import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CatastoAnomaliePage from "@/app/catasto/anomalie/page";
import type {
  CatAnomaliaComuneCandidate,
  CatAnomaliaComuneWizardItem,
  CatAnomaliaParticellaCandidate,
  CatAnomaliaParticellaWizardItem,
} from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams("tab=comune"),
  router: { replace: vi.fn() },
  token: vi.fn(),
  list: vi.fn(),
  summary: vi.fn(),
  cfItems: vi.fn(),
  comuneItems: vi.fn(),
  particellaItems: vi.fn(),
  applyComune: vi.fn(),
  applyParticella: vi.fn(),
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
  catastoApplyComuneWizard: mocks.applyComune,
  catastoApplyParticellaWizard: mocks.applyParticella,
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

function comuneCandidate(id: string): CatAnomaliaComuneCandidate {
  return {
    id,
    nome_comune: `Comune ${id}`,
    nome_comune_legacy: null,
    codice_catastale: "H501",
    cod_comune_capacitas: 101,
    codice_comune_formato_numerico: 101,
    codice_comune_numerico_2017_2025: 101,
    sigla_provincia: "RM",
    match_score: 0.5,
  };
}

function comuneItem(id: string, candidates = [comuneCandidate(`${id}-a`), comuneCandidate(`${id}-b`)]): CatAnomaliaComuneWizardItem {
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
  candidates = [particellaCandidate(`${id}-a`), particellaCandidate(`${id}-b`)],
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

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<Value>((fulfill, fail) => { resolve = fulfill; reject = fail; });
  return { promise, resolve, reject };
}

type Case = {
  tab: "comune" | "particella";
  title: string;
  apply: () => ReturnType<typeof vi.fn>;
  load: () => ReturnType<typeof vi.fn>;
  item: (id: string, empty?: boolean) => unknown;
  idKey: "comune_id" | "particella_id";
  noteDefault: string;
  noteSingleFallback: string;
  noteBatchFallback: string;
  singleMessage: string;
  batchMessage: string;
  singleError: string;
  batchError: string;
};

const CASES: Case[] = [
  {
    tab: "comune",
    title: "Wizard comune invalido",
    apply: () => mocks.applyComune,
    load: () => mocks.comuneItems,
    item: (id, empty) => (empty ? comuneItem(id, []) : comuneItem(id)),
    idKey: "comune_id",
    noteDefault: "Correzione comune batch da console anomalie",
    noteSingleFallback: "Correzione comune da console anomalie",
    noteBatchFallback: "Correzione comune batch da console anomalie",
    singleMessage: "Correzione applicata: 2 utenza aggiornata, 3 anomalie comune chiuse.",
    batchMessage: "Batch applicato: 2 utenze aggiornate, 3 anomalie comune chiuse.",
    singleError: "Errore correzione comune",
    batchError: "Errore batch correzione comuni",
  },
  {
    tab: "particella",
    title: "Wizard particella assente",
    apply: () => mocks.applyParticella,
    load: () => mocks.particellaItems,
    item: (id, empty) => (empty ? particellaItem(id, []) : particellaItem(id)),
    idKey: "particella_id",
    noteDefault: "Collegamento particella batch da console anomalie",
    noteSingleFallback: "Collegamento particella da console anomalie",
    noteBatchFallback: "Collegamento particella batch da console anomalie",
    singleMessage: "Collegamento applicato: 2 utenza aggiornata, 3 anomalie particella chiuse.",
    batchMessage: "Batch applicato: 2 utenze aggiornate, 3 anomalie particella chiuse.",
    singleError: "Errore collegamento particella",
    batchError: "Errore batch collegamento particelle",
  },
];

function wizard(title: string) {
  return screen.getByText(title).closest<HTMLElement>("article")!;
}

function row(id: string) {
  return screen.getByText(`Utenza ${id}`).closest<HTMLDivElement>("div.rounded-2xl")!;
}

function radios(id: string) {
  return within(row(id)).getAllByRole("radio");
}

function singleButton(id: string) {
  return within(row(id)).getByRole("button", { name: /Applica solo questa riga|Applicazione\.\.\./ });
}

function batchButton(title: string) {
  return within(wizard(title)).getByRole("button", { name: /Applica batch|Applicazione batch/ });
}

function note() {
  return screen.getByLabelText("Nota batch applicata alle correzioni");
}

async function mount(c: Case, rows: unknown[]) {
  mocks.params = new URLSearchParams(`tab=${c.tab}`);
  c.load().mockResolvedValue({ items: rows, total: rows.length, page: 1, page_size: 25 });
  const view = render(<CatastoAnomaliePage />);
  await screen.findByText("Utenza r-1");
  await waitFor(() => expect(within(wizard(c.title)).queryByText("Sincronizzazione...")).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole("button", { name: "Reset contesto" })).toBeEnabled());
  return view;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("token");
  mocks.list.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
  mocks.summary.mockResolvedValue({ buckets: [], total: 0 });
  mocks.cfItems.mockResolvedValue({ items: [], total: 0 });
  mocks.comuneItems.mockResolvedValue({ items: [], total: 0 });
  mocks.particellaItems.mockResolvedValue({ items: [], total: 0 });
  mocks.applyComune.mockResolvedValue({ applied_count: 1, updated_utenze: 2, closed_anomalies: 3 });
  mocks.applyParticella.mockResolvedValue({ applied_count: 1, updated_utenze: 2, closed_anomalies: 3 });
  mocks.adeSummary.mockResolvedValue({});
  mocks.adeCandidates.mockResolvedValue({ items: [], total: 0 });
  mocks.batches.mockResolvedValue([]);
  mocks.users.mockResolvedValue({ items: [] });
  mocks.categories.mockResolvedValue([]);
  mocks.severities.mockResolvedValue([]);
});

afterEach(cleanup);

describe.each(CASES)("R167 $tab candidate selection and apply actions", (c) => {
  test("select top overwrites manual choices, keeps drafts of rows without candidates and clear empties all", async () => {
    await mount(c, [c.item("r-1"), c.item("r-2"), c.item("r-3", true)]);
    fireEvent.click(radios("r-1")[1]);
    fireEvent.click(radios("r-2")[1]);
    expect(batchButton(c.title)).toHaveTextContent("Applica batch (2)");
    fireEvent.click(within(wizard(c.title)).getByRole("button", { name: "Seleziona top candidate" }));
    expect(radios("r-1")[0]).toBeChecked();
    expect(radios("r-2")[0]).toBeChecked();
    expect(within(row("r-3")).queryAllByRole("radio")).toHaveLength(0);
    expect(batchButton(c.title)).toHaveTextContent("Applica batch (2)");
    fireEvent.click(within(wizard(c.title)).getByRole("button", { name: "Pulisci selezioni" }));
    expect(batchButton(c.title)).toHaveTextContent("Applica batch (0)");
    expect(batchButton(c.title)).toBeDisabled();
    fireEvent.click(within(wizard(c.title)).getByRole("button", { name: "Seleziona top candidate" }));
    expect(batchButton(c.title)).toHaveTextContent("Applica batch (2)");
    fireEvent.click(batchButton(c.title));
    expect(c.apply()).toHaveBeenCalledExactlyOnceWith("token", [
      { anomalia_id: "r-1", [c.idKey]: "r-1-a", note_operatore: c.noteDefault },
      { anomalia_id: "r-2", [c.idKey]: "r-2-a", note_operatore: c.noteDefault },
    ]);
    await within(wizard(c.title)).findByText(c.batchMessage);
  });

  test.each(["single", "batch"] as const)("%s apply reads the token once, calls the API synchronously and uses the blank-note fallback", async (mode) => {
    await mount(c, [c.item("r-1")]);
    fireEvent.change(note(), { target: { value: "   " } });
    const pending = deferred<{ applied_count: number; updated_utenze: number; closed_anomalies: number }>();
    c.apply().mockReturnValueOnce(pending.promise);
    const tokenReads = mocks.token.mock.calls.length;
    fireEvent.click(mode === "single" ? singleButton("r-1") : batchButton(c.title));
    expect(mocks.token.mock.calls.length).toBe(tokenReads + 1);
    expect(c.apply()).toHaveBeenCalledExactlyOnceWith("token", [{
      anomalia_id: "r-1",
      [c.idKey]: "r-1-a",
      note_operatore: mode === "single" ? c.noteSingleFallback : c.noteBatchFallback,
    }]);
    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(singleButton("r-1")).toBeDisabled();
    if (mode === "single") {
      expect(batchButton(c.title)).toBeEnabled();
    } else {
      expect(batchButton(c.title)).toBeDisabled();
    }
    expect(batchButton(c.title)).toHaveTextContent(mode === "single" ? "Applica batch (1)" : "Applicazione batch...");
    await act(async () => { pending.resolve({ applied_count: 1, updated_utenze: 2, closed_anomalies: 3 }); });
    expect(within(wizard(c.title)).getByText(mode === "single" ? c.singleMessage : c.batchMessage)).toBeInTheDocument();
    await waitFor(() => expect(singleButton("r-1")).toBeEnabled());
    expect(mocks.list).toHaveBeenCalledTimes(2);
    expect(c.load()).toHaveBeenCalledTimes(2);
  });

  test.each(["single", "batch"] as const)("%s apply clears prior feedback before the API settles and maps Error and non-Error failures", async (mode) => {
    await mount(c, [c.item("r-1")]);
    const click = () => fireEvent.click(mode === "single" ? singleButton("r-1") : batchButton(c.title));
    c.apply().mockRejectedValueOnce(new Error("Prima failure"));
    click();
    await within(wizard(c.title)).findByText("Prima failure");
    const pending = deferred<never>();
    c.apply().mockReturnValueOnce(pending.promise);
    click();
    expect(within(wizard(c.title)).queryByText("Prima failure")).not.toBeInTheDocument();
    await act(async () => { pending.reject("plain"); });
    expect(within(wizard(c.title)).getByText(mode === "single" ? c.singleError : c.batchError)).toBeInTheDocument();
    expect(singleButton("r-1")).toBeEnabled();
    expect(mocks.list).toHaveBeenCalledTimes(1);
  });

  test.each(["single", "batch"] as const)("%s apply without token is a no-op without mutation, busy state or refresh", async (mode) => {
    await mount(c, [c.item("r-1")]);
    mocks.token.mockReturnValue(null);
    fireEvent.click(mode === "single" ? singleButton("r-1") : batchButton(c.title));
    expect(c.apply()).not.toHaveBeenCalled();
    expect(singleButton("r-1")).toBeEnabled();
    expect(batchButton(c.title)).toHaveTextContent("Applica batch (1)");
    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(c.load()).toHaveBeenCalledTimes(1);
  });
});
