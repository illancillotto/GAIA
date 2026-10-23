import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { type ReactNode, useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MiniAppNuovaSegnalazionePage from "@/app/operazioni/miniapp/segnalazioni/nuova/page";

const mocks = vi.hoisted(() => ({
  createReport: vi.fn(),
  getReportCategories: vi.fn(),
  getReportSeverities: vi.fn(),
  getTeams: vi.fn(),
  getVehicles: vi.fn(),
  generateDraftId: vi.fn(),
  markDraftPending: vi.fn(),
  saveDraft: vi.fn(),
  hideWindowDuringFirstCommit: { value: false },
  browserWindow: { value: undefined as unknown },
}));

vi.mock("@/features/operazioni/api/client", () => ({
  createReport: mocks.createReport,
  getReportCategories: mocks.getReportCategories,
  getReportSeverities: mocks.getReportSeverities,
  getTeams: mocks.getTeams,
  getVehicles: mocks.getVehicles,
}));

vi.mock("@/features/operazioni/utils/offline-drafts", () => ({
  generateDraftId: mocks.generateDraftId,
  markDraftPending: mocks.markDraftPending,
  saveDraft: mocks.saveDraft,
}));

vi.mock("@/components/operazioni/collection-layout", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/operazioni/collection-layout")>();
  function OperazioniBreadcrumb(props: { items: { label: string; href?: string }[] }) {
    useLayoutEffect(() => {
      if (mocks.hideWindowDuringFirstCommit.value) {
        mocks.hideWindowDuringFirstCommit.value = false;
        mocks.browserWindow.value = window;
        vi.stubGlobal("window", undefined);
      }
    }, []);
    return <original.OperazioniBreadcrumb {...props} />;
  }
  return { ...original, OperazioniBreadcrumb };
});

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({
    title,
    description,
    breadcrumb,
    children,
  }: {
    title: string;
    description: string;
    breadcrumb: string;
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p data-testid="module-breadcrumb">{breadcrumb}</p>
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

let online = true;

function setOnline(value: boolean) {
  online = value;
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}

async function waitForLookups() {
  await waitFor(() => {
    expect(mocks.getReportCategories).toHaveBeenCalledTimes(1);
    expect(mocks.getReportSeverities).toHaveBeenCalledTimes(1);
    expect(mocks.getTeams).toHaveBeenCalledTimes(1);
    expect(mocks.getVehicles).toHaveBeenCalledTimes(1);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function select(label: string): HTMLSelectElement {
  return screen.getByLabelText(label) as HTMLSelectElement;
}

function optionTexts(label: string): string[] {
  return within(select(label))
    .getAllByRole("option")
    .map((option) => `${(option as HTMLOptionElement).value}=${option.textContent}`);
}

function submitButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: /Invia segnalazione|Salva bozza offline|Invio\.\.\./ }) as HTMLButtonElement;
}

function fillRequired() {
  fireEvent.change(select("Categoria"), { target: { value: "cat-1" } });
  fireEvent.change(select("Gravità"), { target: { value: "sev-1" } });
  fireEvent.change(screen.getByLabelText("Titolo"), { target: { value: "  Perdita canale  " } });
}

beforeEach(() => {
  vi.clearAllMocks();
  online = true;
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  mocks.getReportCategories.mockResolvedValue([
    { id: "cat-1", name: "Perdita" },
    { id: "cat-2", code: "GUA" },
    { id: "cat-3" },
  ]);
  mocks.getReportSeverities.mockResolvedValue([
    { id: "sev-1", name: "Alta" },
    { id: "sev-2", code: "MED" },
    { id: "sev-3" },
  ]);
  mocks.getTeams.mockResolvedValue([
    { id: "team-1", name: "Squadra Nord" },
    { id: "team-2", code: "SUD" },
    { id: "team-3" },
  ]);
  mocks.getVehicles.mockResolvedValue({
    items: [{ id: "veh-1", name: "Pickup" }, { id: "veh-2", code: "TRK" }, { id: "veh-3" }],
  });
  mocks.generateDraftId.mockReturnValue("draft-1");
  mocks.saveDraft.mockResolvedValue(undefined);
  mocks.markDraftPending.mockResolvedValue(undefined);
  mocks.createReport.mockResolvedValue({ report: { report_number: "SEG-2026-0001" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window.navigator, "onLine");
});

describe("MiniAppNuovaSegnalazionePage (R378 characterization)", () => {
  test("renders the online form with labelled lookup options from every source", async () => {
    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    expect(screen.getByRole("heading", { name: "Nuova segnalazione", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("Creazione rapida di una segnalazione dal campo.")).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Mini-app");
    expect(screen.getByText("Nuova segnalazione dal campo")).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(screen.getByText("La segnalazione genera subito la pratica interna correlata.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mini-app" })).toHaveAttribute("href", "/operazioni/miniapp");
    expect(screen.getByRole("link", { name: "Apri bozze locali" })).toHaveAttribute("href", "/operazioni/miniapp/bozze");
    expect(screen.getByText("3")).toBeInTheDocument();

    expect(optionTexts("Categoria")).toEqual(["=Seleziona categoria", "cat-1=Perdita", "cat-2=GUA", "cat-3=cat-3"]);
    expect(optionTexts("Gravità")).toEqual(["=Seleziona gravità", "sev-1=Alta", "sev-2=MED", "sev-3=sev-3"]);
    expect(optionTexts("Team")).toEqual(["=Nessun team", "team-1=Squadra Nord", "team-2=SUD", "team-3=team-3"]);
    expect(optionTexts("Mezzo")).toEqual(["=Nessun mezzo", "veh-1=Pickup", "veh-2=TRK", "veh-3=veh-3"]);
    expect(screen.getByPlaceholderText("Titolo segnalazione")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Descrivi il problema rilevato sul campo")).toBeInTheDocument();
    expect(submitButton()).toHaveTextContent("Invia segnalazione");
    expect(submitButton()).not.toBeDisabled();
    expect(mocks.getVehicles).toHaveBeenCalledWith({ page_size: "100" });
  });

  test("falls back to empty lookups for non-array payloads and failed optional sources", async () => {
    mocks.getReportCategories.mockResolvedValue({ items: [{ id: "cat-1" }] });
    mocks.getReportSeverities.mockResolvedValue(null);
    mocks.getTeams.mockRejectedValue(new Error("teams down"));
    mocks.getVehicles.mockRejectedValue(new Error("vehicles down"));

    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    expect(optionTexts("Categoria")).toEqual(["=Seleziona categoria"]);
    expect(optionTexts("Gravità")).toEqual(["=Seleziona gravità"]);
    expect(optionTexts("Team")).toEqual(["=Nessun team"]);
    expect(optionTexts("Mezzo")).toEqual(["=Nessun mezzo"]);
    expect(screen.queryByText("teams down")).not.toBeInTheDocument();
    expect(screen.queryByText("vehicles down")).not.toBeInTheDocument();
  });

  test("ignores teams and vehicles payloads of the wrong shape", async () => {
    mocks.getTeams.mockResolvedValue({ items: [{ id: "team-1" }] });
    mocks.getVehicles.mockResolvedValue({ items: "not-a-list" });

    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    expect(optionTexts("Team")).toEqual(["=Nessun team"]);
    expect(optionTexts("Mezzo")).toEqual(["=Nessun mezzo"]);
    expect(optionTexts("Categoria")).toHaveLength(4);
  });

  test("shows the lookup error message or the fallback when a required source fails", async () => {
    mocks.getReportCategories.mockRejectedValue(new Error("Categorie non disponibili"));
    const first = render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();
    expect(screen.getByText("Categorie non disponibili")).toHaveClass("text-sm", "text-red-700");
    expect(optionTexts("Categoria")).toEqual(["=Seleziona categoria"]);
    first.unmount();

    vi.clearAllMocks();
    mocks.getReportCategories.mockResolvedValue([]);
    mocks.getReportSeverities.mockRejectedValue("boom");
    mocks.getTeams.mockResolvedValue([]);
    mocks.getVehicles.mockResolvedValue({ items: [] });
    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();
    expect(screen.getByText("Errore caricamento lookup")).toBeInTheDocument();
  });

  test("validates category, severity and trimmed title before any submission", async () => {
    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    fireEvent.click(submitButton());
    expect(await screen.findByText("Compila categoria, gravità e titolo.")).toBeInTheDocument();

    fireEvent.change(select("Categoria"), { target: { value: "cat-1" } });
    fireEvent.click(submitButton());
    expect(await screen.findByText("Compila categoria, gravità e titolo.")).toBeInTheDocument();

    fireEvent.change(select("Gravità"), { target: { value: "sev-1" } });
    fireEvent.change(screen.getByLabelText("Titolo"), { target: { value: "   " } });
    fireEvent.click(submitButton());
    expect(await screen.findByText("Compila categoria, gravità e titolo.")).toBeInTheDocument();

    expect(mocks.createReport).not.toHaveBeenCalled();
    expect(mocks.saveDraft).not.toHaveBeenCalled();
  });

  test("submits online with optional fields, shows the busy state and resets the form", async () => {
    const pending = deferred<unknown>();
    mocks.createReport.mockReturnValueOnce(pending.promise);
    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    fillRequired();
    fireEvent.change(select("Team"), { target: { value: "team-1" } });
    fireEvent.change(select("Mezzo"), { target: { value: "veh-2" } });
    fireEvent.change(screen.getByLabelText("Descrizione"), { target: { value: "  Argine eroso  " } });
    fireEvent.click(submitButton());

    await waitFor(() => expect(submitButton()).toHaveTextContent("Invio..."));
    expect(submitButton()).toBeDisabled();
    expect(mocks.createReport).toHaveBeenCalledWith({
      category_id: "cat-1",
      severity_id: "sev-1",
      team_id: "team-1",
      vehicle_id: "veh-2",
      title: "Perdita canale",
      description: "Argine eroso",
    });

    await act(async () => {
      pending.resolve({ report: { report_number: "SEG-2026-0042" } });
      await pending.promise;
    });

    expect(await screen.findByText("Segnalazione creata SEG-2026-0042.")).toHaveClass("text-sm", "text-emerald-700");
    expect(submitButton()).toHaveTextContent("Invia segnalazione");
    expect(submitButton()).not.toBeDisabled();
    expect(select("Categoria").value).toBe("");
    expect(select("Gravità").value).toBe("");
    expect(select("Team").value).toBe("");
    expect(select("Mezzo").value).toBe("");
    expect((screen.getByLabelText("Titolo") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Descrizione") as HTMLTextAreaElement).value).toBe("");
  });

  test("submits online with null optional fields and tolerates a missing report number", async () => {
    mocks.createReport.mockResolvedValueOnce({});
    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    fillRequired();
    fireEvent.change(screen.getByLabelText("Descrizione"), { target: { value: "   " } });
    fireEvent.click(submitButton());

    expect(await screen.findByText("Segnalazione creata .")).toBeInTheDocument();
    expect(mocks.createReport).toHaveBeenCalledWith({
      category_id: "cat-1",
      severity_id: "sev-1",
      team_id: null,
      vehicle_id: null,
      title: "Perdita canale",
      description: null,
    });

    mocks.createReport.mockResolvedValueOnce({ report: {} });
    fillRequired();
    fireEvent.click(submitButton());
    await waitFor(() => expect(mocks.createReport).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Segnalazione creata .")).toBeInTheDocument();
  });

  test("keeps the form and shows submission errors with message or fallback", async () => {
    mocks.createReport.mockRejectedValueOnce(new Error("Server non raggiungibile"));
    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    fillRequired();
    fireEvent.click(submitButton());
    expect(await screen.findByText("Server non raggiungibile")).toBeInTheDocument();
    expect(select("Categoria").value).toBe("cat-1");
    expect(submitButton()).not.toBeDisabled();

    mocks.createReport.mockRejectedValueOnce({ status: 500 });
    fireEvent.click(submitButton());
    expect(await screen.findByText("Errore creazione segnalazione")).toBeInTheDocument();
    expect(screen.queryByText("Server non raggiungibile")).not.toBeInTheDocument();
  });

  test("saves an offline draft with raw values and switches the offline texts", async () => {
    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    setOnline(false);
    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(screen.getByText("La segnalazione verra salvata come bozza locale in attesa di sincronizzazione.")).toBeInTheDocument();
    expect(submitButton()).toHaveTextContent("Salva bozza offline");

    fillRequired();
    fireEvent.click(submitButton());
    expect(await screen.findByText("Segnalazione salvata in bozza locale e marcata per sincronizzazione.")).toBeInTheDocument();
    expect(mocks.saveDraft).toHaveBeenCalledWith({
      id: "draft-1",
      type: "report",
      data: { category_id: "cat-1", severity_id: "sev-1", team_id: null, vehicle_id: null, title: "  Perdita canale  ", description: null },
    });
    expect(mocks.markDraftPending).toHaveBeenCalledWith("draft-1");
    expect(mocks.createReport).not.toHaveBeenCalled();
    expect(select("Categoria").value).toBe("cat-1");

    fireEvent.change(select("Team"), { target: { value: "team-2" } });
    fireEvent.change(select("Mezzo"), { target: { value: "veh-1" } });
    fireEvent.change(screen.getByLabelText("Descrizione"), { target: { value: " note " } });
    fireEvent.click(submitButton());
    await waitFor(() => expect(mocks.saveDraft).toHaveBeenCalledTimes(2));
    expect(mocks.saveDraft).toHaveBeenLastCalledWith({
      id: "draft-1",
      type: "report",
      data: { category_id: "cat-1", severity_id: "sev-1", team_id: "team-2", vehicle_id: "veh-1", title: "  Perdita canale  ", description: " note " },
    });

    setOnline(true);
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(submitButton()).toHaveTextContent("Invia segnalazione");
  });

  test("removes the connectivity listeners on unmount", async () => {
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const view = render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();
    view.unmount();
    expect(removeSpy).toHaveBeenCalledWith("online", expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith("offline", expect.any(Function));
    removeSpy.mockRestore();
  });

  test("skips the connectivity subscription when window is unavailable and still loads lookups", async () => {
    mocks.hideWindowDuringFirstCommit.value = true;
    mocks.getReportCategories.mockImplementationOnce(async () => {
      expect(globalThis.window).toBeUndefined();
      vi.stubGlobal("window", mocks.browserWindow.value);
      return [{ id: "cat-1", name: "Perdita" }];
    });
    const addSpy = vi.spyOn(window, "addEventListener");

    render(<MiniAppNuovaSegnalazionePage />);
    await waitForLookups();

    expect(addSpy).not.toHaveBeenCalledWith("online", expect.any(Function));
    expect(addSpy).not.toHaveBeenCalledWith("offline", expect.any(Function));
    expect(optionTexts("Categoria")).toEqual(["=Seleziona categoria", "cat-1=Perdita"]);
    expect(screen.getByText("Online")).toBeInTheDocument();
    addSpy.mockRestore();
  });
});
