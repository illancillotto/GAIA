import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CatastoAnomaliePage from "@/app/catasto/anomalie/page";
import type { CatAnomalia } from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams("tab=manuale"),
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
  update: vi.fn(),
  createReport: vi.fn(),
  page: vi.fn(),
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
  catastoUpdateAnomalia: mocks.update,
}));
vi.mock("@/lib/api", () => ({
  getElaborazioneBatches: mocks.batches,
  listApplicationUsers: mocks.users,
}));
vi.mock("@/features/operazioni/api/client", () => ({
  getReportCategories: mocks.categories,
  getReportSeverities: mocks.severities,
  createReport: mocks.createReport,
}));
vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: (props: { children: ReactNode; requiredRoles: string[]; requiredModule: string }) => {
    mocks.page(props);
    return <>{props.children}</>;
  },
}));
vi.mock("@/components/elaborazioni/workspace-modal", () => ({
  ElaborazioneWorkspaceModal: () => null,
}));
vi.mock("@/components/catasto/workspace-modal", () => ({
  CatastoWorkspaceModal: ({ open, href, onClose }: { open: boolean; href: string | null; onClose: () => void }) => (
    open ? <div role="dialog" aria-label="Scheda particella" data-href={href}>
      <button type="button" onClick={onClose}>Chiudi scheda</button>
    </div> : null
  ),
}));

function anomaly(id = "a1", overrides: Partial<CatAnomalia> = {}): CatAnomalia {
  return {
    id,
    tipo: "VAL-99-custom",
    severita: "error",
    status: "aperta",
    descrizione: `Anomalia ${id}`,
    particella_id: "parcel-1",
    utenza_id: "utenza-1",
    anno_campagna: 2026,
    assigned_to: null,
    note_operatore: null,
    segnalazione_id: null,
    dati_json: { source: id },
    created_at: "2026-10-08T12:00:00Z",
    updated_at: "2026-10-08T12:00:00Z",
    ...overrides,
  };
}

function setItems(items: CatAnomalia[], total = items.length) {
  mocks.list.mockResolvedValue({ items, total, page: 1, page_size: 50 });
}

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((fulfill) => { resolve = fulfill; });
  return { promise, resolve };
}

async function mountManual() {
  const view = render(<CatastoAnomaliePage />);
  await screen.findByRole("button", { name: "Salva nota" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Reset contesto" })).toBeEnabled());
  return view;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.params = new URLSearchParams("tab=manuale");
  mocks.token.mockReturnValue("token");
  setItems([anomaly()]);
  mocks.summary.mockResolvedValue({ buckets: [], total: 1 });
  mocks.cfItems.mockResolvedValue({ items: [], total: 0 });
  mocks.comuneItems.mockResolvedValue({ items: [], total: 0 });
  mocks.particellaItems.mockResolvedValue({ items: [], total: 0 });
  mocks.adeSummary.mockResolvedValue({});
  mocks.adeCandidates.mockResolvedValue({ items: [], total: 0 });
  mocks.batches.mockResolvedValue([]);
  mocks.users.mockResolvedValue({ items: [] });
  mocks.categories.mockResolvedValue([{ id: "cat-1", name: "Catasto" }]);
  mocks.severities.mockResolvedValue([{ id: "sev-1", name: "Alta" }]);
  mocks.update.mockResolvedValue({});
  mocks.createReport.mockResolvedValue({ report: { id: "report-1", report_number: "R-0001" } });
});

afterEach(cleanup);

function button(name: string) {
  return screen.getByRole("button", { name });
}

function fillReport(title = "Titolo") {
  fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "cat-1" } });
  fireEvent.change(screen.getByLabelText("Gravità"), { target: { value: "sev-1" } });
  fireEvent.change(screen.getByLabelText("Titolo"), { target: { value: title } });
}

describe("Catasto anomalie manual report creation (H01d)", () => {
  test("without a token valid fields create nothing and keep the previous feedback", async () => {
    await mountManual();
    fireEvent.click(button("Salva nota"));
    expect(await screen.findByText("Nota operatore salvata.")).toBeInTheDocument();
    await waitFor(() => expect(button("Salva nota")).toBeEnabled());
    const listCalls = mocks.list.mock.calls.length;
    mocks.update.mockClear();
    fillReport();
    mocks.token.mockReturnValue(null);
    fireEvent.click(button("Crea segnalazione"));
    expect(mocks.createReport).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(screen.getByText("Nota operatore salvata.")).toBeInTheDocument();
    expect(button("Crea segnalazione")).toBeEnabled();
    expect(mocks.list).toHaveBeenCalledTimes(listCalls);
  });

  test("validation runs before the token lookup", async () => {
    await mountManual();
    mocks.token.mockClear();
    fireEvent.click(button("Crea segnalazione"));
    expect(mocks.token).not.toHaveBeenCalled();
    expect(screen.getByText("Compila categoria, gravità e titolo della segnalazione.")).toBeInTheDocument();
  });

  test("a whitespace title fails validation", async () => {
    await mountManual();
    fillReport("   ");
    fireEvent.click(button("Crea segnalazione"));
    expect(screen.getByText("Compila categoria, gravità e titolo della segnalazione.")).toBeInTheDocument();
    expect(mocks.createReport).not.toHaveBeenCalled();
  });

  test("creation clears feedback, uses its own busy flag, links, confirms, then refreshes", async () => {
    const link = deferred<object>();
    const refresh = deferred<{ items: CatAnomalia[]; total: number }>();
    await mountManual();
    fireEvent.click(button("Salva nota"));
    expect(await screen.findByText("Nota operatore salvata.")).toBeInTheDocument();
    await waitFor(() => expect(button("Salva nota")).toBeEnabled());
    const listCalls = mocks.list.mock.calls.length;
    fillReport(" titolo ");
    fireEvent.change(screen.getByLabelText("Descrizione"), { target: { value: " dettaglio " } });
    mocks.update.mockReturnValueOnce(link.promise);
    mocks.list.mockReturnValueOnce(refresh.promise);
    fireEvent.click(button("Crea segnalazione"));
    expect(screen.queryByText("Nota operatore salvata.")).not.toBeInTheDocument();
    expect(button("Creazione...")).toBeDisabled();
    expect(button("Salva nota")).toBeEnabled();
    expect(mocks.createReport).toHaveBeenCalledExactlyOnceWith({
      category_id: "cat-1", severity_id: "sev-1", title: "titolo", description: "dettaglio",
    });
    await waitFor(() => expect(mocks.update).toHaveBeenLastCalledWith("token", "a1", { segnalazione_id: "report-1" }));
    expect(screen.queryByText("Segnalazione operativa creata: R-0001.")).not.toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledTimes(listCalls);
    await act(async () => link.resolve({}));
    expect(screen.getByText("Segnalazione operativa creata: R-0001.")).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledTimes(listCalls + 1);
    expect(button("Creazione...")).toBeDisabled();
    await act(async () => refresh.resolve({ items: [anomaly()], total: 1 }));
    expect(button("Crea segnalazione")).toBeEnabled();
  });

  test("a refresh failure after a linked report keeps the success feedback", async () => {
    await mountManual();
    fillReport();
    mocks.list.mockRejectedValueOnce(new Error("refresh failed"));
    fireEvent.click(button("Crea segnalazione"));
    await waitFor(() => expect(button("Crea segnalazione")).toBeEnabled());
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith("token", "a1", { segnalazione_id: "report-1" });
    expect(screen.getByText("Segnalazione operativa creata: R-0001.")).toBeInTheDocument();
    expect(screen.getByText("refresh failed")).toBeInTheDocument();
  });

  test("a manual note save does not disable report creation", async () => {
    const save = deferred<object>();
    await mountManual();
    mocks.update.mockReturnValueOnce(save.promise);
    fireEvent.click(button("Salva nota"));
    expect(screen.getAllByRole("button", { name: "Salvataggio..." })).toHaveLength(2);
    expect(button("Crea segnalazione")).toBeEnabled();
    await act(async () => save.resolve({}));
    expect(await screen.findByText("Nota operatore salvata.")).toBeInTheDocument();
  });
});
