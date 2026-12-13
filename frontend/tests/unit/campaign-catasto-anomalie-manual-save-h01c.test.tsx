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
const assignableUsers = { items: [{ id: 7, username: "mario", role: "admin", is_active: true, module_catasto: true }] };

function button(name: string) {
  return screen.getByRole("button", { name });
}

function busyButtons() {
  return screen.queryAllByRole("button", { name: "Salvataggio..." });
}

describe("Catasto anomalie manual note and assignment saves (H01c)", () => {
  test.each([
    ["Salva nota", "Nota operatore"],
    ["Salva assegnazione", "Assegna a"],
  ])("%s without a token does nothing and keeps the previous feedback", async (label) => {
    mocks.users.mockResolvedValue(assignableUsers);
    await mountManual();
    fireEvent.click(button("Salva nota"));
    expect(await screen.findByText("Nota operatore salvata.")).toBeInTheDocument();
    const listCalls = mocks.list.mock.calls.length;
    mocks.update.mockClear();
    mocks.token.mockReturnValue(null);
    fireEvent.click(button(label));
    expect(mocks.update).not.toHaveBeenCalled();
    expect(screen.getByText("Nota operatore salvata.")).toBeInTheDocument();
    expect(button(label)).toBeEnabled();
    expect(busyButtons()).toHaveLength(0);
    expect(mocks.list).toHaveBeenCalledTimes(listCalls);
  });

  test("assignment clears previous feedback, shares the busy flag and refreshes after the save", async () => {
    const save = deferred<object>();
    const refresh = deferred<{ items: CatAnomalia[]; total: number }>();
    mocks.users.mockResolvedValue(assignableUsers);
    await mountManual();
    fireEvent.click(button("Salva nota"));
    expect(await screen.findByText("Nota operatore salvata.")).toBeInTheDocument();
    await waitFor(() => expect(button("Salva nota")).toBeEnabled());
    const listCalls = mocks.list.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Assegna a"), { target: { value: "7" } });
    mocks.update.mockReturnValueOnce(save.promise);
    mocks.list.mockReturnValueOnce(refresh.promise);
    fireEvent.click(button("Salva assegnazione"));
    expect(screen.queryByText("Nota operatore salvata.")).not.toBeInTheDocument();
    expect(busyButtons()).toHaveLength(2);
    expect(busyButtons().every((item) => item.hasAttribute("disabled"))).toBe(true);
    expect(mocks.update).toHaveBeenLastCalledWith("token", "a1", { assigned_to: 7 });
    expect(mocks.list).toHaveBeenCalledTimes(listCalls);
    await act(async () => save.resolve({}));
    expect(screen.getByText("Assegnazione aggiornata.")).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledTimes(listCalls + 1);
    expect(busyButtons()).toHaveLength(2);
    await act(async () => refresh.resolve({ items: [anomaly()], total: 1 }));
    expect(button("Salva assegnazione")).toBeEnabled();
    expect(button("Salva nota")).toBeEnabled();
  });

  test("note save clears previous assignment feedback and sends only the note payload", async () => {
    mocks.users.mockResolvedValue(assignableUsers);
    await mountManual();
    fireEvent.change(screen.getByLabelText("Assegna a"), { target: { value: "7" } });
    fireEvent.click(button("Salva assegnazione"));
    expect(await screen.findByText("Assegnazione aggiornata.")).toBeInTheDocument();
    await waitFor(() => expect(button("Salva nota")).toBeEnabled());
    const save = deferred<object>();
    mocks.update.mockReturnValueOnce(save.promise);
    fireEvent.change(screen.getByLabelText("Nota operatore"), { target: { value: "  verificata  " } });
    fireEvent.click(button("Salva nota"));
    expect(screen.queryByText("Assegnazione aggiornata.")).not.toBeInTheDocument();
    expect(mocks.update).toHaveBeenLastCalledWith("token", "a1", { note_operatore: "verificata" });
    await act(async () => save.resolve({}));
    expect(await screen.findByText("Nota operatore salvata.")).toBeInTheDocument();
  });

  test.each([
    [new Error("assegnazione rifiutata"), "assegnazione rifiutata"],
    ["offline", "Errore aggiornamento assegnazione"],
  ])("assignment failure %s skips the refresh and re-enables both commands", async (failure, message) => {
    mocks.users.mockResolvedValue(assignableUsers);
    await mountManual();
    const listCalls = mocks.list.mock.calls.length;
    mocks.update.mockRejectedValueOnce(failure);
    fireEvent.change(screen.getByLabelText("Assegna a"), { target: { value: "7" } });
    fireEvent.click(button("Salva assegnazione"));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledTimes(listCalls);
    expect(button("Salva assegnazione")).toBeEnabled();
    expect(button("Salva nota")).toBeEnabled();
    expect(screen.getByLabelText("Assegna a")).toHaveValue("7");
  });

  test("a refresh failure after a saved note keeps the success feedback", async () => {
    await mountManual();
    mocks.list.mockRejectedValueOnce(new Error("refresh failed"));
    fireEvent.click(button("Salva nota"));
    await waitFor(() => expect(button("Salva nota")).toBeEnabled());
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith("token", "a1", { note_operatore: null });
    expect(screen.getByText("Nota operatore salvata.")).toBeInTheDocument();
    expect(screen.getByText("refresh failed")).toBeInTheDocument();
  });
});
