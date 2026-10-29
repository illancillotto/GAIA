import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MiniAppNuovaAttivitaPage from "@/app/operazioni/miniapp/attivita/nuova/page";

const mocks = vi.hoisted(() => ({
  getActivityCatalog: vi.fn(),
  getTeams: vi.fn(),
  getVehicles: vi.fn(),
  startActivity: vi.fn(),
  generateDraftId: vi.fn(),
  markDraftPending: vi.fn(),
  saveDraft: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getActivityCatalog: mocks.getActivityCatalog,
  getTeams: mocks.getTeams,
  getVehicles: mocks.getVehicles,
  startActivity: mocks.startActivity,
}));

vi.mock("@/features/operazioni/utils/offline-drafts", () => ({
  generateDraftId: mocks.generateDraftId,
  markDraftPending: mocks.markDraftPending,
  saveDraft: mocks.saveDraft,
}));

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
    children: (context: { currentUser: { id: number } }) => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p data-testid="module-breadcrumb">{breadcrumb}</p>
      {children({ currentUser: { id: 42 } })}
    </section>
  ),
}));

const NOW = "2026-10-23T08:00:00.000Z";

const CATALOG = [
  { id: "cat-plain", code: "P", name: "Sfalcio", category: "Verde", requires_vehicle: false, requires_note: false },
  { id: "cat-vehicle", code: "V", name: "Trasporto", category: null, requires_vehicle: true, requires_note: false },
  { id: "cat-note", code: "N", name: "Ispezione", category: "Rete", requires_vehicle: false, requires_note: true },
];

let online = true;

function setOnline(value: boolean) {
  online = value;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function renderLoaded() {
  const view = render(<MiniAppNuovaAttivitaPage />);
  await waitFor(() => expect(mocks.getVehicles).toHaveBeenCalledTimes(1));
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

function selects() {
  const [activity, team, vehicle] = screen.getAllByRole("combobox") as HTMLSelectElement[];
  return { activity, team, vehicle };
}

function noteField() {
  return screen.getByPlaceholderText("Descrivi il contesto iniziale dell'attività") as HTMLTextAreaElement;
}

function submitButton() {
  return screen.getByRole("button") as HTMLButtonElement;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  setOnline(true);
  vi.spyOn(window.navigator, "onLine", "get").mockImplementation(() => online);
  mocks.getActivityCatalog.mockResolvedValue(CATALOG);
  mocks.getTeams.mockResolvedValue([
    { id: "team-name", code: "TN", name: "Squadra Nord" },
    { id: "team-code", code: "TC" },
    { id: "team-id" },
  ]);
  mocks.getVehicles.mockResolvedValue({
    items: [
      { id: "veh-name", code: "VN", name: "Pickup" },
      { id: "veh-code", code: "VC" },
      { id: "veh-id" },
    ],
  });
  mocks.startActivity.mockResolvedValue({ id: "act-1" });
  mocks.generateDraftId.mockReturnValue("draft-1");
  mocks.saveDraft.mockResolvedValue(undefined);
  mocks.markDraftPending.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("MiniAppNuovaAttivitaPage", () => {
  test("renders the module shell, hero and lookups with their labels", async () => {
    await renderLoaded();

    expect(screen.getByRole("heading", { level: 1, name: "Avvia attività" })).toBeInTheDocument();
    expect(screen.getByText("Creazione rapida di una nuova attività operativa da mini-app.")).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Mini-app");
    expect(screen.getByText("Avvio attività dal campo")).toBeInTheDocument();
    expect(screen.getByText("Online")).toHaveClass("bg-emerald-50", "text-emerald-700");
    expect(screen.getByText("L'attività viene inviata subito al backend.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri bozze locali" })).toHaveAttribute("href", "/operazioni/miniapp/bozze");
    expect(mocks.getVehicles).toHaveBeenCalledWith({ page_size: "100" });

    const { activity, team, vehicle } = selects();
    expect(Array.from(activity.options).map((option) => [option.value, option.textContent])).toEqual([
      ["", "Seleziona attività"],
      ["cat-plain", "Sfalcio · Verde"],
      ["cat-vehicle", "Trasporto"],
      ["cat-note", "Ispezione · Rete"],
    ]);
    expect(Array.from(team.options).map((option) => [option.value, option.textContent])).toEqual([
      ["", "Nessun team"],
      ["team-name", "Squadra Nord"],
      ["team-code", "TC"],
      ["team-id", "team-id"],
    ]);
    expect(Array.from(vehicle.options).map((option) => [option.value, option.textContent])).toEqual([
      ["", "Nessun mezzo"],
      ["veh-name", "Pickup"],
      ["veh-code", "VC"],
      ["veh-id", "veh-id"],
    ]);
    expect(submitButton()).toHaveTextContent("Avvia attività");
  });

  test("falls back to empty lookups when teams and vehicles fail or payloads are malformed", async () => {
    mocks.getActivityCatalog.mockResolvedValue({ not: "an array" });
    mocks.getTeams.mockRejectedValue(new Error("teams down"));
    mocks.getVehicles.mockRejectedValue(new Error("vehicles down"));
    await renderLoaded();

    const { activity, team, vehicle } = selects();
    expect(activity.options).toHaveLength(1);
    expect(team.options).toHaveLength(1);
    expect(vehicle.options).toHaveLength(1);
    expect(screen.queryByText("teams down")).not.toBeInTheDocument();
  });

  test("ignores non-array teams and vehicle items", async () => {
    mocks.getTeams.mockResolvedValue({ items: [] });
    mocks.getVehicles.mockResolvedValue({ items: "nope" });
    await renderLoaded();

    const { activity, team, vehicle } = selects();
    expect(activity.options).toHaveLength(4);
    expect(team.options).toHaveLength(1);
    expect(vehicle.options).toHaveLength(1);
  });

  test("shows the catalog error message or the fallback", async () => {
    mocks.getActivityCatalog.mockRejectedValueOnce(new Error("catalogo non disponibile"));
    const first = await renderLoaded();
    expect(await screen.findByText("catalogo non disponibile")).toBeInTheDocument();
    first.unmount();
    mocks.getVehicles.mockClear();

    mocks.getActivityCatalog.mockRejectedValueOnce("boom");
    await renderLoaded();
    expect(await screen.findByText("Errore caricamento lookup")).toBeInTheDocument();
  });

  test("validates the required activity, vehicle and note before sending", async () => {
    await renderLoaded();
    const { activity, vehicle } = selects();

    fireEvent.click(submitButton());
    expect(await screen.findByText("Seleziona un'attività.")).toBeInTheDocument();

    fireEvent.change(activity, { target: { value: "cat-vehicle" } });
    fireEvent.click(submitButton());
    expect(await screen.findByText("Questa attività richiede un mezzo.")).toBeInTheDocument();
    expect(screen.queryByText("Seleziona un'attività.")).not.toBeInTheDocument();

    fireEvent.change(vehicle, { target: { value: "veh-name" } });
    fireEvent.change(activity, { target: { value: "cat-note" } });
    fireEvent.change(noteField(), { target: { value: "   " } });
    fireEvent.click(submitButton());
    expect(await screen.findByText("Questa attività richiede una nota.")).toBeInTheDocument();

    expect(mocks.startActivity).not.toHaveBeenCalled();
    expect(mocks.saveDraft).not.toHaveBeenCalled();
  });

  test("starts the activity online with null optional fields and resets the form", async () => {
    const pending = deferred<{ id?: string }>();
    mocks.startActivity.mockReturnValueOnce(pending.promise);
    await renderLoaded();
    const { activity } = selects();

    fireEvent.change(activity, { target: { value: "cat-plain" } });
    fireEvent.click(submitButton());

    await waitFor(() => expect(submitButton()).toHaveTextContent("Invio..."));
    expect(submitButton()).toBeDisabled();
    expect(mocks.startActivity).toHaveBeenCalledWith({
      activity_catalog_id: "cat-plain",
      operator_user_id: 42,
      team_id: null,
      vehicle_id: null,
      text_note: null,
      started_at: NOW,
    });
    expect(Object.keys(mocks.startActivity.mock.calls[0][0])).toEqual([
      "activity_catalog_id",
      "operator_user_id",
      "team_id",
      "vehicle_id",
      "text_note",
      "started_at",
    ]);

    await act(async () => {
      pending.resolve({ id: "act-9" });
    });
    expect(await screen.findByText("Attività avviata con ID act-9.")).toBeInTheDocument();
    expect(submitButton()).toHaveTextContent("Avvia attività");
    expect(submitButton()).not.toBeDisabled();
    expect(selects().activity.value).toBe("");
    expect(mocks.saveDraft).not.toHaveBeenCalled();
  });

  test("sends every filled field online and handles a response without id", async () => {
    mocks.startActivity.mockResolvedValueOnce({});
    await renderLoaded();
    const { activity, team, vehicle } = selects();

    fireEvent.change(activity, { target: { value: "cat-note" } });
    fireEvent.change(team, { target: { value: "team-code" } });
    fireEvent.change(vehicle, { target: { value: "veh-id" } });
    fireEvent.change(noteField(), { target: { value: "Argine nord" } });
    fireEvent.click(submitButton());

    expect(await screen.findByText("Attività avviata con ID .")).toBeInTheDocument();
    expect(mocks.startActivity).toHaveBeenCalledWith({
      activity_catalog_id: "cat-note",
      operator_user_id: 42,
      team_id: "team-code",
      vehicle_id: "veh-id",
      text_note: "Argine nord",
      started_at: NOW,
    });
    expect(selects().team.value).toBe("");
    expect(selects().vehicle.value).toBe("");
    expect(noteField().value).toBe("");
  });

  test("shows the submit error message or the fallback and keeps the form", async () => {
    mocks.startActivity.mockRejectedValueOnce(new Error("backend rifiuta"));
    mocks.startActivity.mockRejectedValueOnce({ detail: "x" });
    await renderLoaded();
    const { activity } = selects();

    fireEvent.change(activity, { target: { value: "cat-plain" } });
    fireEvent.click(submitButton());
    expect(await screen.findByText("backend rifiuta")).toBeInTheDocument();
    expect(selects().activity.value).toBe("cat-plain");
    expect(submitButton()).not.toBeDisabled();

    fireEvent.click(submitButton());
    expect(await screen.findByText("Errore avvio attività")).toBeInTheDocument();
    expect(screen.queryByText("backend rifiuta")).not.toBeInTheDocument();
  });

  test("saves an offline draft with the same payload and marks it pending", async () => {
    setOnline(false);
    await renderLoaded();

    expect(screen.getByText("Offline")).toHaveClass("bg-amber-50", "text-amber-700");
    expect(screen.getByText("L'attività verra salvata come bozza locale in attesa di sincronizzazione.")).toBeInTheDocument();
    expect(submitButton()).toHaveTextContent("Salva bozza offline");

    const { activity, team, vehicle } = selects();
    fireEvent.change(activity, { target: { value: "cat-vehicle" } });
    fireEvent.change(team, { target: { value: "team-name" } });
    fireEvent.change(vehicle, { target: { value: "veh-name" } });
    fireEvent.change(noteField(), { target: { value: "nota" } });
    fireEvent.click(submitButton());

    expect(await screen.findByText("Attività salvata in bozza locale e marcata per sincronizzazione.")).toBeInTheDocument();
    expect(mocks.saveDraft).toHaveBeenCalledWith({
      id: "draft-1",
      type: "activity",
      data: {
        activity_catalog_id: "cat-vehicle",
        operator_user_id: 42,
        team_id: "team-name",
        vehicle_id: "veh-name",
        text_note: "nota",
        started_at: NOW,
      },
    });
    expect(Object.keys(mocks.saveDraft.mock.calls[0][0].data)).toEqual([
      "activity_catalog_id",
      "operator_user_id",
      "team_id",
      "vehicle_id",
      "text_note",
      "started_at",
    ]);
    expect(mocks.markDraftPending).toHaveBeenCalledWith("draft-1");
    expect(mocks.saveDraft.mock.invocationCallOrder[0]).toBeLessThan(mocks.markDraftPending.mock.invocationCallOrder[0]);
    expect(mocks.startActivity).not.toHaveBeenCalled();
    expect(selects().activity.value).toBe("cat-vehicle");
  });

  test("saves an offline draft with null optional fields", async () => {
    setOnline(false);
    await renderLoaded();

    fireEvent.change(selects().activity, { target: { value: "cat-plain" } });
    fireEvent.click(submitButton());

    expect(await screen.findByText("Attività salvata in bozza locale e marcata per sincronizzazione.")).toBeInTheDocument();
    expect(mocks.saveDraft).toHaveBeenCalledWith({
      id: "draft-1",
      type: "activity",
      data: {
        activity_catalog_id: "cat-plain",
        operator_user_id: 42,
        team_id: null,
        vehicle_id: null,
        text_note: null,
        started_at: NOW,
      },
    });
  });

  test("tracks online and offline events and removes listeners on unmount", async () => {
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const view = await renderLoaded();
    expect(screen.getByText("Online")).toBeInTheDocument();

    setOnline(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(submitButton()).toHaveTextContent("Salva bozza offline");

    setOnline(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByText("Online")).toBeInTheDocument();

    view.unmount();
    expect(removeSpy).toHaveBeenCalledWith("online", expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith("offline", expect.any(Function));
  });
});
