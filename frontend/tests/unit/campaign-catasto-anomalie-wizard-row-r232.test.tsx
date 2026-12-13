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

const CARD_CLASS = "rounded-2xl border border-[#d9dfd6] bg-white p-4 shadow-sm";
const HEADER_CLASS = "flex flex-wrap items-center gap-3";
const TIPO_CLASS = "rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600";
const DETAILS_CLASS = "mt-3 grid gap-3 text-sm text-gray-600 md:grid-cols-2 xl:grid-cols-4";
const PANEL_CLASS = "mt-4 rounded-2xl border border-gray-100 bg-gray-50 p-4";
const LIST_CLASS = "mt-3 space-y-3";
const CANDIDATE_CLASS =
  "flex flex-col gap-3 rounded-xl border border-white bg-white px-4 py-3 xl:flex-row xl:items-center xl:justify-between";
const CANDIDATE_GRID_CLASS = "grid gap-2 text-sm text-gray-600 md:grid-cols-2 xl:grid-cols-4";
const PREVIEW_CLASS = "mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3";
const SIDE_CLASS = "rounded-lg border border-emerald-100 bg-white px-3 py-3 text-sm text-gray-600";
const APPLY_ROW = "Applica solo questa riga";
const ADE_SUMMARY = { total_unmatched: 0, pending: 0, last_checked_at: null, buckets: [] };

function comuneCandidate(id: string, overrides: Partial<CatAnomaliaComuneCandidate> = {}): CatAnomaliaComuneCandidate {
  return {
    id,
    nome_comune: `Comune ${id}`,
    nome_comune_legacy: `Legacy ${id}`,
    codice_catastale: `K${id}`,
    cod_comune_capacitas: 100,
    codice_comune_formato_numerico: null,
    codice_comune_numerico_2017_2025: null,
    sigla_provincia: "OR",
    match_score: 0.9,
    ...overrides,
  };
}

function comuneItem(
  id: string,
  candidates: CatAnomaliaComuneCandidate[],
  overrides: Partial<CatAnomaliaComuneWizardItem> = {},
): CatAnomaliaComuneWizardItem {
  return {
    anomalia_id: id,
    utenza_id: "utenza-1",
    anno_campagna: 2026,
    tipo: "VAL-04-comune_invalido",
    severita: "error",
    descrizione: null,
    status: "aperta",
    denominazione: `Utenza ${id}`,
    nome_comune: "Comune originale",
    cod_comune_capacitas: 90,
    source_cod_comune_capacitas: 91,
    num_distretto: 7,
    sezione_catastale: "B",
    foglio: "23",
    particella: "45",
    subalterno: null,
    candidates,
    created_at: "2026-10-09T11:00:00Z",
    ...overrides,
  };
}

function particellaCandidate(
  id: string,
  overrides: Partial<CatAnomaliaParticellaCandidate> = {},
): CatAnomaliaParticellaCandidate {
  return {
    id,
    cod_comune_capacitas: 101,
    codice_catastale: "H501",
    nome_comune: `Comune ${id}`,
    sezione_catastale: null,
    foglio: "23",
    particella: id,
    subalterno: "3",
    num_distretto: "7",
    nome_distretto: "Distretto sette",
    ha_anagrafica: true,
    match_score: 0.5,
    ...overrides,
  };
}

function particellaItem(
  id: string,
  candidates: CatAnomaliaParticellaCandidate[],
  overrides: Partial<CatAnomaliaParticellaWizardItem> = {},
): CatAnomaliaParticellaWizardItem {
  return {
    anomalia_id: id,
    utenza_id: "utenza-1",
    anno_campagna: 2026,
    tipo: "VAL-05-particella_assente",
    severita: "error",
    descrizione: null,
    status: "aperta",
    denominazione: `Utenza ${id}`,
    nome_comune: "Comune originale",
    sezione_catastale: "A",
    foglio: "12",
    particella: "34",
    subalterno: null,
    cod_comune_capacitas: 90,
    num_distretto: 7,
    candidates,
    created_at: "2026-10-11T11:00:00Z",
    ...overrides,
  };
}

function page<T>(items: T[]) {
  return { items, total: items.length, page: 1, page_size: 25 };
}

async function mount(tab: "comune" | "particella", title: string): Promise<void> {
  mocks.params = new URLSearchParams(`tab=${tab}`);
  render(<CatastoAnomaliePage />);
  await screen.findByText(title);
  await waitFor(() => expect(screen.getByRole("button", { name: "Reset contesto" })).toBeEnabled());
}

function card(denominazione: string): HTMLElement {
  const element = screen.getByText(denominazione).parentElement!.parentElement!;
  expect(element.className).toBe(CARD_CLASS);
  return element;
}

function texts(elements: Iterable<Element>): string[] {
  return Array.from(elements, (element) => element.textContent ?? "");
}

function panel(row: HTMLElement): HTMLElement {
  const element = row.children[2] as HTMLElement;
  expect(element.className).toBe(PANEL_CLASS);
  return element;
}

function radios(row: HTMLElement): HTMLInputElement[] {
  return within(row).queryAllByRole("radio") as HTMLInputElement[];
}

function preview(row: HTMLElement): HTMLElement | null {
  return Array.from(panel(row).children).find((child) => child.className === PREVIEW_CLASS) as HTMLElement | null ?? null;
}

function previewSides(row: HTMLElement): string[][] {
  const box = preview(row)!;
  expect(box.children).toHaveLength(3);
  expect(box.children[0].className).toBe("text-sm font-medium text-emerald-900");
  expect(box.children[0].textContent).toBe("Anteprima prima / dopo");
  const grid = box.children[1];
  expect(grid.className).toBe("mt-3 grid gap-3 md:grid-cols-2");
  return Array.from(grid.children, (side) => {
    expect(side.className).toBe(SIDE_CLASS);
    expect(side.children[0].className).toBe("font-medium text-gray-900");
    expect(side.children[1].className).toBe("mt-2");
    return texts(side.children);
  });
}

function applyButton(row: HTMLElement): HTMLButtonElement {
  const box = preview(row)!;
  const footer = box.children[2];
  expect(footer.className).toBe("mt-3");
  const button = footer.children[0] as HTMLButtonElement;
  expect(button.className).toBe("btn-primary");
  expect(button.type).toBe("button");
  return button;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.token.mockReturnValue("token");
  mocks.list.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
  mocks.summary.mockResolvedValue({ buckets: [], total: 0 });
  mocks.cfItems.mockResolvedValue(page([]));
  mocks.comuneItems.mockResolvedValue(page([]));
  mocks.particellaItems.mockResolvedValue(page([]));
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

describe("R232 comune wizard rows", () => {
  const title = "Wizard comune invalido";

  test("renders header, details, candidate list and preview with the original structure", async () => {
    mocks.comuneItems.mockResolvedValue(page([
      comuneItem("r-1", [comuneCandidate("c-1"), comuneCandidate("c-2", { codice_catastale: null, nome_comune_legacy: null, sigla_provincia: null })]),
    ]));
    await mount("comune", title);
    const row = card("Utenza r-1");

    expect(row.children).toHaveLength(3);
    const header = row.children[0];
    expect(header.className).toBe(HEADER_CLASS);
    expect(header.children).toHaveLength(4);
    expect(header.children[0].className).toBe("text-sm font-semibold text-gray-900");
    expect(header.children[3].className).toBe(TIPO_CLASS);
    expect(header.children[3].textContent).toBe("VAL-04-comune_invalido");

    expect(row.children[1].className).toBe(DETAILS_CLASS);
    expect(texts(row.children[1].children)).toEqual([
      "Comune attuale: Comune originale",
      "Codice attuale: 90",
      "Codice sorgente: 91",
      "Distretto: 7",
      "Riferimento: B / 23 / 45",
      "Anno: 2026",
      expect.stringMatching(/^Aperta il: /),
    ]);

    const box = panel(row);
    expect(box.children).toHaveLength(3);
    expect(box.children[0].className).toBe("text-sm font-medium text-gray-900");
    expect(box.children[0].textContent).toBe("Candidate comune");
    expect(box.children[1].className).toBe(LIST_CLASS);
    const candidateRows = Array.from(box.children[1].children);
    expect(candidateRows.map((element) => element.className)).toEqual([CANDIDATE_CLASS, CANDIDATE_CLASS]);
    const label = candidateRows[1].children[0];
    expect(label.tagName).toBe("LABEL");
    expect(label.className).toBe("flex items-start gap-3");
    expect(label.children[1].className).toBe(CANDIDATE_GRID_CLASS);
    expect(texts(candidateRows[0].children[0].children[1].children)).toEqual([
      "Comune: Comune c-1",
      "Codice Capacitas: 100",
      "Codice catastale: Kc-1",
      "Match score: 0.9",
      "Legacy: Legacy c-1",
      "Provincia: OR",
    ]);
    expect(texts(label.children[1].children)).toEqual([
      "Comune: Comune c-2",
      "Codice Capacitas: 100",
      "Codice catastale: —",
      "Match score: 0.9",
      "Legacy: —",
      "Provincia: —",
    ]);

    expect(radios(row).map((radio) => [radio.name, radio.checked])).toEqual([
      ["comune-r-1", true],
      ["comune-r-1", false],
    ]);
    expect(previewSides(row)).toEqual([
      ["Prima", "Comune: Comune originale", "Codice comune: 90"],
      ["Dopo", "Comune: Comune c-1", "Codice comune: 100"],
    ]);
    expect(applyButton(row)).toHaveTextContent(APPLY_ROW);
    expect(applyButton(row)).toBeEnabled();
  });

  test("falls back for missing values and moves the selection per row", async () => {
    mocks.comuneItems.mockResolvedValue(page([
      comuneItem("r-1", [comuneCandidate("c-1"), comuneCandidate("c-2", { cod_comune_capacitas: 202 })], {
        denominazione: null,
        nome_comune: null,
        cod_comune_capacitas: null,
        num_distretto: null,
        sezione_catastale: null,
        foglio: null,
        particella: null,
        anno_campagna: null,
      }),
      comuneItem("r-2", [comuneCandidate("c-3")]),
    ]));
    await mount("comune", title);
    const row = card("Utenza senza denominazione");
    expect(texts(row.children[1].children).slice(0, 6)).toEqual([
      "Comune attuale: —",
      "Codice attuale: —",
      "Codice sorgente: 91",
      "Distretto: —",
      "Riferimento: —",
      "Anno: —",
    ]);
    expect(previewSides(row)[0]).toEqual(["Prima", "Comune: —", "Codice comune: 91"]);

    fireEvent.click(radios(row)[1]);
    expect(radios(row).map((radio) => radio.checked)).toEqual([false, true]);
    expect(previewSides(row)[1]).toEqual(["Dopo", "Comune: Comune c-2", "Codice comune: 202"]);
    const other = card("Utenza r-2");
    expect(radios(other).map((radio) => [radio.name, radio.checked])).toEqual([["comune-r-2", true]]);
    expect(previewSides(other)[1]).toEqual(["Dopo", "Comune: Comune c-3", "Codice comune: 100"]);
  });

  test("renders the empty candidate text without radios or preview", async () => {
    mocks.comuneItems.mockResolvedValue(page([
      comuneItem("r-1", [], { cod_comune_capacitas: null, source_cod_comune_capacitas: null }),
    ]));
    await mount("comune", title);
    const row = card("Utenza r-1");
    const box = panel(row);
    expect(box.children).toHaveLength(2);
    expect(box.children[1].tagName).toBe("P");
    expect(box.children[1].className).toBe("mt-2 text-sm text-gray-500");
    expect(box.children[1].textContent).toBe(
      "Nessun comune candidato trovato con i dati correnti. La riga resta in triage manuale.",
    );
    expect(radios(row)).toHaveLength(0);
    expect(preview(row)).toBeNull();
  });

  test("applies the selected candidate and disables only the applying row", async () => {
    let resolveApply: (value: unknown) => void = () => undefined;
    mocks.applyComune.mockReturnValue(new Promise((resolve) => { resolveApply = resolve; }));
    mocks.comuneItems.mockResolvedValue(page([
      comuneItem("r-1", [comuneCandidate("c-1"), comuneCandidate("c-2")]),
      comuneItem("r-2", [comuneCandidate("c-3")]),
    ]));
    await mount("comune", title);
    const row = card("Utenza r-1");
    fireEvent.click(radios(row)[1]);
    fireEvent.click(applyButton(row));

    expect(mocks.applyComune).toHaveBeenCalledWith("token", [
      { anomalia_id: "r-1", comune_id: "c-2", note_operatore: expect.any(String) },
    ]);
    expect(applyButton(row)).toHaveTextContent("Applicazione...");
    expect(applyButton(row)).toBeDisabled();
    const other = card("Utenza r-2");
    expect(applyButton(other)).toHaveTextContent(APPLY_ROW);
    expect(applyButton(other)).toBeEnabled();

    await act(async () => resolveApply({ applied_count: 1, updated_utenze: 1, closed_anomalies: 1 }));
    await waitFor(() => expect(applyButton(card("Utenza r-1"))).toHaveTextContent(APPLY_ROW));
  });

  test("disables every row apply button while the batch runs", async () => {
    let resolveApply: (value: unknown) => void = () => undefined;
    mocks.applyComune.mockReturnValue(new Promise((resolve) => { resolveApply = resolve; }));
    mocks.comuneItems.mockResolvedValue(page([
      comuneItem("r-1", [comuneCandidate("c-1")]),
      comuneItem("r-2", [comuneCandidate("c-3")]),
    ]));
    await mount("comune", title);
    fireEvent.click(screen.getByRole("button", { name: "Applica batch (2)" }));
    expect(screen.getByRole("button", { name: "Applicazione batch..." })).toBeDisabled();
    for (const denominazione of ["Utenza r-1", "Utenza r-2"]) {
      expect(applyButton(card(denominazione))).toHaveTextContent(APPLY_ROW);
      expect(applyButton(card(denominazione))).toBeDisabled();
    }
    await act(async () => resolveApply({ applied_count: 2, updated_utenze: 2, closed_anomalies: 2 }));
  });
});

describe("R232 particella wizard rows", () => {
  const title = "Wizard particella assente";

  test("renders header, details, candidate list and preview with the original structure", async () => {
    mocks.particellaItems.mockResolvedValue(page([
      particellaItem("r-1", [
        particellaCandidate("p-1"),
        particellaCandidate("p-2", { nome_comune: null, num_distretto: null, codice_catastale: null, ha_anagrafica: false }),
      ]),
    ]));
    await mount("particella", title);
    const row = card("Utenza r-1");

    expect(row.children).toHaveLength(3);
    const header = row.children[0];
    expect(header.className).toBe(HEADER_CLASS);
    expect(header.children).toHaveLength(4);
    expect(header.children[0].className).toBe("text-sm font-semibold text-gray-900");
    expect(header.children[3].className).toBe(TIPO_CLASS);
    expect(header.children[3].textContent).toBe("VAL-05-particella_assente");

    expect(row.children[1].className).toBe(DETAILS_CLASS);
    expect(texts(row.children[1].children)).toEqual([
      "Comune: Comune originale",
      "Codice comune: 90",
      "Distretto: 7",
      "Riferimento input: A / 12 / 34",
      "Anno: 2026",
      expect.stringMatching(/^Aperta il: /),
    ]);

    const box = panel(row);
    expect(box.children).toHaveLength(3);
    expect(box.children[0].textContent).toBe("Candidate particella");
    expect(box.children[1].className).toBe(LIST_CLASS);
    const candidateRows = Array.from(box.children[1].children);
    expect(candidateRows.map((element) => element.className)).toEqual([CANDIDATE_CLASS, CANDIDATE_CLASS]);
    expect(candidateRows[0].children[0].className).toBe("flex items-start gap-3");
    expect(candidateRows[0].children[0].children[1].className).toBe(CANDIDATE_GRID_CLASS);
    expect(texts(candidateRows[0].children[0].children[1].children)).toEqual([
      "Particella: 23 / p-1 / 3",
      "Comune: Comune p-1",
      "Distretto: 7",
      "Match score: 0.5",
      "Codice catastale: H501",
      "Anagrafica: Presente",
    ]);
    expect(texts(candidateRows[1].children[0].children[1].children)).toEqual([
      "Particella: 23 / p-2 / 3",
      "Comune: —",
      "Distretto: —",
      "Match score: 0.5",
      "Codice catastale: —",
      "Anagrafica: Assente",
    ]);

    expect(radios(row).map((radio) => [radio.name, radio.checked])).toEqual([
      ["candidate-r-1", true],
      ["candidate-r-1", false],
    ]);
    expect(previewSides(row)).toEqual([
      ["Prima", "Comune: Comune originale", "Riferimento: A / 12 / 34", "Particella collegata: assente"],
      ["Dopo", "Comune: Comune p-1", "Riferimento: 23 / p-1 / 3", "Distretto: 7"],
    ]);
    expect(applyButton(row)).toHaveTextContent(APPLY_ROW);
    expect(applyButton(row)).toBeEnabled();
  });

  test("falls back for missing values and moves the selection per row", async () => {
    mocks.particellaItems.mockResolvedValue(page([
      particellaItem("r-1", [particellaCandidate("p-1"), particellaCandidate("p-2", { nome_comune: null, num_distretto: null })], {
        denominazione: null,
        nome_comune: null,
        cod_comune_capacitas: null,
        num_distretto: null,
        sezione_catastale: null,
        foglio: null,
        particella: null,
        anno_campagna: null,
      }),
      particellaItem("r-2", [particellaCandidate("p-3")]),
    ]));
    await mount("particella", title);
    const row = card("Utenza senza denominazione");
    expect(texts(row.children[1].children).slice(0, 5)).toEqual([
      "Comune: —",
      "Codice comune: —",
      "Distretto: —",
      "Riferimento input: —",
      "Anno: —",
    ]);
    expect(previewSides(row)[0]).toEqual(["Prima", "Comune: —", "Riferimento: —", "Particella collegata: assente"]);

    fireEvent.click(radios(row)[1]);
    expect(radios(row).map((radio) => radio.checked)).toEqual([false, true]);
    expect(previewSides(row)[1]).toEqual(["Dopo", "Comune: —", "Riferimento: 23 / p-2 / 3", "Distretto: —"]);
    const other = card("Utenza r-2");
    expect(radios(other).map((radio) => [radio.name, radio.checked])).toEqual([["candidate-r-2", true]]);
  });

  test("renders the empty candidate text without radios or preview", async () => {
    mocks.particellaItems.mockResolvedValue(page([particellaItem("r-1", [])]));
    await mount("particella", title);
    const row = card("Utenza r-1");
    const box = panel(row);
    expect(box.children).toHaveLength(2);
    expect(box.children[1].tagName).toBe("P");
    expect(box.children[1].className).toBe("mt-2 text-sm text-gray-500");
    expect(box.children[1].textContent).toBe(
      "Nessuna candidata trovata con i dati correnti. Questa riga resta in triage manuale.",
    );
    expect(radios(row)).toHaveLength(0);
    expect(preview(row)).toBeNull();
  });

  test("applies the selected candidate and disables only the applying row", async () => {
    let resolveApply: (value: unknown) => void = () => undefined;
    mocks.applyParticella.mockReturnValue(new Promise((resolve) => { resolveApply = resolve; }));
    mocks.particellaItems.mockResolvedValue(page([
      particellaItem("r-1", [particellaCandidate("p-1"), particellaCandidate("p-2")]),
      particellaItem("r-2", [particellaCandidate("p-3")]),
    ]));
    await mount("particella", title);
    const row = card("Utenza r-1");
    fireEvent.click(radios(row)[1]);
    fireEvent.click(applyButton(row));

    expect(mocks.applyParticella).toHaveBeenCalledWith("token", [
      { anomalia_id: "r-1", particella_id: "p-2", note_operatore: expect.any(String) },
    ]);
    expect(applyButton(row)).toHaveTextContent("Applicazione...");
    expect(applyButton(row)).toBeDisabled();
    const other = card("Utenza r-2");
    expect(applyButton(other)).toHaveTextContent(APPLY_ROW);
    expect(applyButton(other)).toBeEnabled();

    await act(async () => resolveApply({ applied_count: 1, updated_utenze: 1, closed_anomalies: 1 }));
    await waitFor(() => expect(applyButton(card("Utenza r-1"))).toHaveTextContent(APPLY_ROW));
  });

  test("disables every row apply button while the batch runs", async () => {
    let resolveApply: (value: unknown) => void = () => undefined;
    mocks.applyParticella.mockReturnValue(new Promise((resolve) => { resolveApply = resolve; }));
    mocks.particellaItems.mockResolvedValue(page([
      particellaItem("r-1", [particellaCandidate("p-1")]),
      particellaItem("r-2", [particellaCandidate("p-3")]),
    ]));
    await mount("particella", title);
    fireEvent.click(screen.getByRole("button", { name: "Applica batch (2)" }));
    expect(screen.getByRole("button", { name: "Applicazione batch..." })).toBeDisabled();
    for (const denominazione of ["Utenza r-1", "Utenza r-2"]) {
      expect(applyButton(card(denominazione))).toHaveTextContent(APPLY_ROW);
      expect(applyButton(card(denominazione))).toBeDisabled();
    }
    await act(async () => resolveApply({ applied_count: 2, updated_utenze: 2, closed_anomalies: 2 }));
  });
});
