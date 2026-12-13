import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MiniAppChiudiAttivitaPage from "@/app/operazioni/miniapp/attivita/chiusura/page";

const mocks = vi.hoisted(() => ({
  getActivities: vi.fn(),
  stopActivity: vi.fn(),
  generateDraftId: vi.fn(),
  markDraftPending: vi.fn(),
  saveDraft: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getActivities: mocks.getActivities,
  stopActivity: mocks.stopActivity,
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
const STARTED = "2026-10-22T06:30:00.000Z";

const ACTIVITIES = [
  { id: "aaaaaaaa-1111-2222", started_at: STARTED },
  { id: "bbbbbbbb-3333-4444", started_at: null },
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
  const view = render(<MiniAppChiudiAttivitaPage />);
  await waitFor(() => expect(screen.queryByText("Caricamento attività in corso.")).not.toBeInTheDocument());
  return view;
}

function submitButton() {
  return screen.getByRole("button", { name: /Chiudi attività|Salva bozza offline|Invio\.\.\./ }) as HTMLButtonElement;
}

function noteField() {
  return screen.getByPlaceholderText("Descrivi l'esito dell'attività") as HTMLTextAreaElement;
}

function activityButton(prefix: string) {
  return screen.getByRole("button", { name: new RegExp(`Attività ${prefix}…`) });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  setOnline(true);
  vi.spyOn(window.navigator, "onLine", "get").mockImplementation(() => online);
  mocks.getActivities.mockResolvedValue({ items: ACTIVITIES });
  mocks.stopActivity.mockResolvedValue({});
  mocks.generateDraftId.mockReturnValue("draft-1");
  mocks.saveDraft.mockResolvedValue(undefined);
  mocks.markDraftPending.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("MiniAppChiudiAttivitaPage", () => {
  test("shows the loading state, then the shell, hero and open activities", async () => {
    const pending = deferred<{ items: typeof ACTIVITIES }>();
    mocks.getActivities.mockReturnValueOnce(pending.promise);
    render(<MiniAppChiudiAttivitaPage />);

    expect(screen.getByText("Caricamento attività in corso.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Chiudi attività" })).toBeInTheDocument();
    expect(screen.getByText("Chiusura rapida delle attività in corso dalla mini-app.")).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Mini-app");
    expect(screen.getByText("Chiusura attività in corso")).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(screen.getByText("La chiusura verrà inviata subito al backend.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri bozze locali" })).toHaveAttribute("href", "/operazioni/miniapp/bozze");
    expect(submitButton()).toBeDisabled();
    expect(mocks.getActivities).toHaveBeenCalledWith({ page_size: "50", status: "in_progress", operator_user_id: "42" });

    await act(async () => {
      pending.resolve({ items: ACTIVITIES });
    });

    expect(screen.queryByText("Caricamento attività in corso.")).not.toBeInTheDocument();
    const first = activityButton("aaaaaaaa");
    expect(first).toHaveTextContent(`Avviata il ${new Date(STARTED).toLocaleString("it-IT")}`);
    expect(first).toHaveTextContent("Selezionata");
    const second = activityButton("bbbbbbbb");
    expect(second).toHaveTextContent("Data avvio non disponibile");
    expect(second).toHaveTextContent("Disponibile");
    expect(submitButton()).toHaveTextContent("Chiudi attività");
    expect(submitButton()).not.toBeDisabled();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
  });

  test("selects another activity from the list", async () => {
    await renderLoaded();

    fireEvent.click(activityButton("bbbbbbbb"));

    expect(activityButton("bbbbbbbb")).toHaveTextContent("Selezionata");
    expect(activityButton("aaaaaaaa")).toHaveTextContent("Disponibile");
  });

  test("shows the empty state for missing or non-array items", async () => {
    mocks.getActivities.mockResolvedValueOnce({ items: "nope" });
    await renderLoaded();

    expect(screen.getByText("Nessuna attività in corso")).toBeInTheDocument();
    expect(screen.getByText("Non risultano attività aperte da chiudere per questo operatore.")).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  test("shows the load error message or the fallback", async () => {
    mocks.getActivities.mockRejectedValueOnce(new Error("elenco non disponibile"));
    const first = await renderLoaded();
    expect(screen.getByText("elenco non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessuna attività in corso")).toBeInTheDocument();
    first.unmount();

    mocks.getActivities.mockRejectedValueOnce("boom");
    await renderLoaded();
    expect(screen.getByText("Errore caricamento attività in corso")).toBeInTheDocument();
  });

  test("requires a selected activity before submitting", async () => {
    mocks.getActivities.mockResolvedValueOnce({ items: [] });
    const { container } = await renderLoaded();

    fireEvent.submit(container.querySelector("form") as HTMLFormElement);

    expect(await screen.findByText("Seleziona un'attività da chiudere.")).toBeInTheDocument();
    expect(mocks.stopActivity).not.toHaveBeenCalled();
    expect(mocks.saveDraft).not.toHaveBeenCalled();
  });

  test("stops the selected activity online with a null note", async () => {
    const pending = deferred<object>();
    mocks.stopActivity.mockReturnValueOnce(pending.promise);
    await renderLoaded();

    fireEvent.click(submitButton());

    await waitFor(() => expect(submitButton()).toHaveTextContent("Invio..."));
    expect(submitButton()).toBeDisabled();
    expect(mocks.stopActivity).toHaveBeenCalledWith("aaaaaaaa-1111-2222", {
      ended_at: NOW,
      text_note: null,
      submit_for_review: true,
    });
    expect(Object.keys(mocks.stopActivity.mock.calls[0][1])).toEqual(["ended_at", "text_note", "submit_for_review"]);

    await act(async () => {
      pending.resolve({});
    });
    expect(screen.getByText("Attività chiusa correttamente.")).toBeInTheDocument();
    expect(submitButton()).toHaveTextContent("Chiudi attività");
    expect(submitButton()).not.toBeDisabled();
    expect(mocks.saveDraft).not.toHaveBeenCalled();
  });

  test("sends the note and the review choice for the chosen activity", async () => {
    await renderLoaded();

    fireEvent.click(activityButton("bbbbbbbb"));
    fireEvent.change(noteField(), { target: { value: "Argine ripristinato" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(submitButton());

    expect(await screen.findByText("Attività chiusa correttamente.")).toBeInTheDocument();
    expect(mocks.stopActivity).toHaveBeenCalledWith("bbbbbbbb-3333-4444", {
      ended_at: NOW,
      text_note: "Argine ripristinato",
      submit_for_review: false,
    });
  });

  test("shows the submit error message or the fallback", async () => {
    mocks.stopActivity.mockRejectedValueOnce(new Error("backend rifiuta"));
    mocks.stopActivity.mockRejectedValueOnce({ detail: "x" });
    await renderLoaded();

    fireEvent.click(submitButton());
    expect(await screen.findByText("backend rifiuta")).toBeInTheDocument();
    expect(submitButton()).not.toBeDisabled();

    fireEvent.click(submitButton());
    expect(await screen.findByText("Errore chiusura attività")).toBeInTheDocument();
    expect(screen.queryByText("backend rifiuta")).not.toBeInTheDocument();
  });

  test("saves an offline draft and marks it pending", async () => {
    setOnline(false);
    await renderLoaded();

    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(screen.getByText("La chiusura verrà salvata come bozza locale in attesa di sincronizzazione.")).toBeInTheDocument();
    expect(submitButton()).toHaveTextContent("Salva bozza offline");

    fireEvent.change(noteField(), { target: { value: "nota" } });
    fireEvent.click(submitButton());

    expect(await screen.findByText("Chiusura attività salvata come bozza locale.")).toBeInTheDocument();
    expect(mocks.saveDraft).toHaveBeenCalledWith({
      id: "draft-1",
      type: "activity",
      data: { activity_id: "aaaaaaaa-1111-2222", ended_at: NOW, text_note: "nota", submit_for_review: true, action: "stop" },
    });
    expect(Object.keys(mocks.saveDraft.mock.calls[0][0].data)).toEqual([
      "activity_id",
      "ended_at",
      "text_note",
      "submit_for_review",
      "action",
    ]);
    expect(mocks.markDraftPending).toHaveBeenCalledWith("draft-1");
    expect(mocks.generateDraftId.mock.invocationCallOrder[0]).toBeLessThan(mocks.saveDraft.mock.invocationCallOrder[0]);
    expect(mocks.saveDraft.mock.invocationCallOrder[0]).toBeLessThan(mocks.markDraftPending.mock.invocationCallOrder[0]);
    expect(mocks.stopActivity).not.toHaveBeenCalled();
  });

  test("saves an offline draft with a null note", async () => {
    setOnline(false);
    await renderLoaded();

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(submitButton());

    expect(await screen.findByText("Chiusura attività salvata come bozza locale.")).toBeInTheDocument();
    expect(mocks.saveDraft.mock.calls[0][0].data).toEqual({
      activity_id: "aaaaaaaa-1111-2222",
      ended_at: NOW,
      text_note: null,
      submit_for_review: false,
      action: "stop",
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
