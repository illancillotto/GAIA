import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CatastoAnomaliePage from "@/app/catasto/anomalie/page";
import type {
  CatAnomaliaCfWizardItem,
  CatAnomaliaComuneWizardItem,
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

const ERROR_CLASS = "mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700";
const MESSAGE_CLASS = "mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800";
const ADE_SUMMARY = { total_unmatched: 0, pending: 0, last_checked_at: null, buckets: [] };

function cfItem(id: string): CatAnomaliaCfWizardItem {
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
  };
}

function comuneItem(id: string): CatAnomaliaComuneWizardItem {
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
    candidates: [{
      id: "c-1",
      nome_comune: "Comune c-1",
      nome_comune_legacy: null,
      codice_catastale: "H501",
      cod_comune_capacitas: 101,
      codice_comune_formato_numerico: 101,
      codice_comune_numerico_2017_2025: 101,
      sigla_provincia: "RM",
      match_score: 0.5,
    }],
    created_at: "2026-10-09T11:00:00Z",
  };
}

function particellaItem(id: string): CatAnomaliaParticellaWizardItem {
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
    candidates: [{
      id: "p-1",
      cod_comune_capacitas: 101,
      codice_catastale: "H501",
      nome_comune: "Comune p-1",
      sezione_catastale: "B",
      foglio: "23",
      particella: "45",
      subalterno: "3",
      num_distretto: "7",
      nome_distretto: "Distretto sette",
      ha_anagrafica: true,
      match_score: 0.5,
    }],
    created_at: "2026-10-11T11:00:00Z",
  };
}

type Workspace = {
  tab: "ade" | "cf" | "comune" | "particella";
  title: string;
  anchorText: string;
  load: () => ReturnType<typeof vi.fn>;
  loaded: () => unknown;
  loadError: string;
  act: () => void;
  successMessage: string;
};

const WORKSPACES: Workspace[] = [
  {
    tab: "ade",
    title: "Scansione AdE particelle non collegate",
    anchorText: "Il batch crea tutte le richieste eleggibili",
    load: () => mocks.adeSummary,
    loaded: () => ADE_SUMMARY,
    loadError: "Errore caricamento scansione AdE",
    act: () => fireEvent.click(screen.getByRole("button", { name: "Metti in coda tutte le visure" })),
    successMessage: "Nessuna nuova particella da mettere in coda.",
  },
  {
    tab: "cf",
    title: "Wizard codice fiscale",
    anchorText: "Come usarlo:",
    load: () => mocks.cfItems,
    loaded: () => ({ items: [cfItem("r-1")], total: 1, page: 1, page_size: 25 }),
    loadError: "Errore caricamento workspace CF",
    act: () => fireEvent.click(screen.getByRole("button", { name: "Applica correzione" })),
    successMessage: "Correzione applicata: 2 utenza aggiornata, 3 anomalie CF chiuse.",
  },
  {
    tab: "comune",
    title: "Wizard comune invalido",
    anchorText: "Nota batch applicata alle correzioni",
    load: () => mocks.comuneItems,
    loaded: () => ({ items: [comuneItem("r-1")], total: 1, page: 1, page_size: 25 }),
    loadError: "Errore caricamento workspace comuni",
    act: () => fireEvent.click(screen.getByRole("button", { name: "Applica solo questa riga" })),
    successMessage: "Correzione applicata: 2 utenza aggiornata, 3 anomalie comune chiuse.",
  },
  {
    tab: "particella",
    title: "Wizard particella assente",
    anchorText: "Nota batch applicata alle correzioni",
    load: () => mocks.particellaItems,
    loaded: () => ({ items: [particellaItem("r-1")], total: 1, page: 1, page_size: 25 }),
    loadError: "Errore caricamento workspace particelle",
    act: () => fireEvent.click(screen.getByRole("button", { name: "Applica solo questa riga" })),
    successMessage: "Collegamento applicato: 2 utenza aggiornata, 3 anomalie particella chiuse.",
  },
];

function article(title: string): HTMLElement {
  return screen.getByText(title).closest<HTMLElement>("article")!;
}

function errorHtml(text: string): string {
  return `<div class="${ERROR_CLASS}">${text}</div>`;
}

function messageHtml(text: string): string {
  return `<div class="${MESSAGE_CLASS}">${text}</div>`;
}

/** Children of the workspace article that follow the anchor block, as outerHTML. */
function afterAnchor(w: Workspace): string[] {
  const children = Array.from(article(w.title).children);
  const anchor = children.findIndex((child) => child.textContent?.includes(w.anchorText));
  expect(anchor).toBeGreaterThanOrEqual(0);
  return children.slice(anchor + 1).map((child) => child.outerHTML);
}

function feedbackBanners(w: Workspace): Element[] {
  return Array.from(article(w.title).children).filter(
    (child) => child.className === ERROR_CLASS || child.className === MESSAGE_CLASS,
  );
}

async function mount(w: Workspace): Promise<void> {
  mocks.params = new URLSearchParams(`tab=${w.tab}`);
  render(<CatastoAnomaliePage />);
  await screen.findByText(w.title);
  await waitFor(() => expect(screen.getByRole("button", { name: "Reset contesto" })).toBeEnabled());
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("token");
  mocks.list.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
  mocks.summary.mockResolvedValue({ buckets: [], total: 0 });
  mocks.cfItems.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });
  mocks.comuneItems.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });
  mocks.particellaItems.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });
  mocks.applyCf.mockResolvedValue({ applied_count: 1, updated_utenze: 2, closed_anomalies: 3 });
  mocks.applyComune.mockResolvedValue({ applied_count: 1, updated_utenze: 2, closed_anomalies: 3 });
  mocks.applyParticella.mockResolvedValue({ applied_count: 1, updated_utenze: 2, closed_anomalies: 3 });
  mocks.adeSummary.mockResolvedValue(ADE_SUMMARY);
  mocks.adeCandidates.mockResolvedValue({ items: [], total: 0 });
  mocks.runAde.mockResolvedValue({ created: 0, skipped: 0 });
  mocks.batches.mockResolvedValue([]);
  mocks.users.mockResolvedValue({ items: [] });
  mocks.categories.mockResolvedValue([]);
  mocks.severities.mockResolvedValue([]);
});

afterEach(cleanup);

describe.each(WORKSPACES)("R197 $tab workspace error/message feedback", (w) => {
  test("renders no feedback banner without error or message", async () => {
    w.load().mockResolvedValue(w.loaded());
    await mount(w);
    await waitFor(() => expect(w.load()).toHaveBeenCalledTimes(1));
    expect(feedbackBanners(w)).toHaveLength(0);
  });

  test("renders only the error banner right after the anchor block when loading fails", async () => {
    w.load().mockRejectedValue("plain failure");
    await mount(w);
    await within(article(w.title)).findByText(w.loadError);
    const following = afterAnchor(w);
    expect(following[0]).toBe(errorHtml(w.loadError));
    expect(following[1]).not.toContain(MESSAGE_CLASS);
    expect(feedbackBanners(w)).toHaveLength(1);
  });

  test("renders only the message banner right after the anchor block after a successful action", async () => {
    w.load().mockResolvedValue(w.loaded());
    await mount(w);
    await waitFor(() => expect(w.load()).toHaveBeenCalledTimes(1));
    w.act();
    await within(article(w.title)).findByText(w.successMessage);
    await waitFor(() => expect(w.load()).toHaveBeenCalledTimes(2));
    const following = afterAnchor(w);
    expect(following[0]).toBe(messageHtml(w.successMessage));
    expect(following[1]).not.toContain(ERROR_CLASS);
    expect(feedbackBanners(w)).toHaveLength(1);
  });

  test("renders error then message as adjacent siblings when the refresh after a successful action fails", async () => {
    w.load().mockResolvedValueOnce(w.loaded()).mockRejectedValue(new Error("Refresh fallito"));
    await mount(w);
    await waitFor(() => expect(w.load()).toHaveBeenCalledTimes(1));
    w.act();
    await within(article(w.title)).findByText("Refresh fallito");
    const following = afterAnchor(w);
    expect(following[0]).toBe(errorHtml("Refresh fallito"));
    expect(following[1]).toBe(messageHtml(w.successMessage));
    expect(following[2]).not.toContain(ERROR_CLASS);
    expect(following[2]).not.toContain(MESSAGE_CLASS);
    expect(feedbackBanners(w)).toHaveLength(2);
  });
});
