import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MiniAppListePersonaliPage from "@/app/operazioni/miniapp/liste/page";

const mocks = vi.hoisted(() => ({
  getActivities: vi.fn(),
  getCases: vi.fn(),
  getReports: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getActivities: mocks.getActivities,
  getCases: mocks.getCases,
  getReports: mocks.getReports,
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

let online = true;

const activities = [
  { id: "act-11111111-aaaa", status: "in_progress", started_at: "2026-10-01T08:00:00.000Z" },
  { id: "act-22222222-bbbb", status: "custom_state", started_at: null },
  { id: "act-33333333-cccc", status: null },
];

const reports = [
  { id: "rep-1", title: "Perdita condotta", report_number: "SEG-001", status: "open", created_at: "2026-10-02T08:00:00.000Z" },
  { id: "rep-2", title: null, report_number: null, status: null, created_at: null },
];

const cases = [
  { id: "case-1", case_number: "PR-001", title: "Riparazione", status: "assigned", created_at: "2026-10-03T08:00:00.000Z" },
  { id: "case-2", case_number: "PR-002", title: null, status: "weird", created_at: null },
  { id: "case-3", case_number: null, title: null, status: null, created_at: null },
];

function mockLoaded() {
  mocks.getActivities.mockResolvedValue({ items: activities });
  mocks.getReports.mockResolvedValue({ items: reports });
  mocks.getCases.mockResolvedValue({ items: cases });
}

async function waitForLoads(count: number) {
  await waitFor(() => expect(mocks.getCases).toHaveBeenCalledTimes(count));
  await waitFor(() => {
    expect(screen.queryByText("Caricamento attività.")).not.toBeInTheDocument();
    expect(screen.queryByText("Caricamento segnalazioni.")).not.toBeInTheDocument();
    expect(screen.queryByText("Caricamento pratiche.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aggiorna liste" })).toBeEnabled();
  });
}

function search(value: string) {
  fireEvent.change(screen.getByPlaceholderText("Cerca per titolo, numero o ID"), { target: { value } });
}

function focus(value: string) {
  fireEvent.change(screen.getByRole("combobox"), { target: { value } });
}

function hrefs(): string[] {
  return screen
    .getAllByRole("link")
    .map((link) => link.getAttribute("href") ?? "")
    .filter((href) => href.endsWith("?context=miniapp"));
}

beforeEach(() => {
  vi.clearAllMocks();
  online = true;
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
});

afterEach(() => {
  online = true;
});

describe("MiniAppListePersonaliPage", () => {
  test("renders shell, queries and loaded lists with labels and fallbacks", async () => {
    mockLoaded();
    render(<MiniAppListePersonaliPage />);

    expect(screen.getByRole("heading", { name: "Liste personali" })).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Mini-app");
    expect(screen.getByText("Caricamento attività.")).toBeInTheDocument();
    expect(screen.getByText("Caricamento segnalazioni.")).toBeInTheDocument();
    expect(screen.getByText("Caricamento pratiche.")).toBeInTheDocument();

    await waitForLoads(1);

    expect(mocks.getActivities).toHaveBeenCalledWith({ page_size: "6", operator_user_id: "42", status: "in_progress" });
    expect(mocks.getReports).toHaveBeenCalledWith({ page_size: "6", reporter_user_id: "42" });
    expect(mocks.getCases).toHaveBeenCalledWith({ page_size: "6", assigned_to_user_id: "42" });

    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(screen.getByText("Attività act-1111…")).toBeInTheDocument();
    expect(screen.getByText(`Avviata il ${new Date(activities[0].started_at as string).toLocaleString("it-IT")}`)).toBeInTheDocument();
    expect(screen.getAllByText("Avvio non disponibile")).toHaveLength(2);
    expect(screen.getAllByText("In corso")).toHaveLength(2);
    expect(screen.getByText("custom_state")).toBeInTheDocument();

    expect(screen.getByText("Perdita condotta")).toBeInTheDocument();
    expect(screen.getByText(`SEG-001 · ${new Date(reports[0].created_at as string).toLocaleDateString("it-IT")}`)).toBeInTheDocument();
    expect(screen.getByText("Segnalazione")).toBeInTheDocument();
    expect(screen.getByText("Registrata")).toBeInTheDocument();
    expect(screen.getByText("open")).toBeInTheDocument();

    expect(screen.getByText("Riparazione")).toBeInTheDocument();
    expect(screen.getByText(`PR-001 · ${new Date(cases[0].created_at as string).toLocaleDateString("it-IT")}`)).toBeInTheDocument();
    expect(screen.getByText("PR-002", { selector: "p.truncate.text-sm" })).toBeInTheDocument();
    expect(screen.getByText("Pratica")).toBeInTheDocument();
    expect(screen.getAllByText("Numero non disponibile")).toHaveLength(2);
    expect(screen.getByText("weird")).toBeInTheDocument();
    expect(screen.getAllByText("Assegnata")).toHaveLength(2);

    expect(hrefs()).toEqual([
      "/operazioni/attivita/act-11111111-aaaa?context=miniapp",
      "/operazioni/attivita/act-22222222-bbbb?context=miniapp",
      "/operazioni/attivita/act-33333333-cccc?context=miniapp",
      "/operazioni/segnalazioni/rep-1?context=miniapp",
      "/operazioni/segnalazioni/rep-2?context=miniapp",
      "/operazioni/pratiche/case-1?context=miniapp",
      "/operazioni/pratiche/case-2?context=miniapp",
      "/operazioni/pratiche/case-3?context=miniapp",
    ]);
  });

  test("tracks online status events", async () => {
    online = false;
    mockLoaded();
    render(<MiniAppListePersonaliPage />);
    await waitForLoads(1);
    expect(screen.getByText("Offline")).toBeInTheDocument();

    online = true;
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByText("Online")).toBeInTheDocument();

    online = false;
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText("Offline")).toBeInTheDocument();
  });

  test("filters each list on its own searchable fields", async () => {
    mockLoaded();
    render(<MiniAppListePersonaliPage />);
    await waitForLoads(1);

    search("  CUSTOM_STATE ");
    expect(hrefs()).toEqual(["/operazioni/attivita/act-22222222-bbbb?context=miniapp"]);
    expect(screen.getByText("Nessuna segnalazione corrisponde ai filtri correnti.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna pratica corrisponde ai filtri correnti.")).toBeInTheDocument();

    search("2026-10-01");
    expect(hrefs()).toEqual(["/operazioni/attivita/act-11111111-aaaa?context=miniapp"]);

    search("seg-001");
    expect(hrefs()).toEqual(["/operazioni/segnalazioni/rep-1?context=miniapp"]);
    expect(screen.getByText("Nessuna attività corrisponde ai filtri correnti.")).toBeInTheDocument();

    search("perdita");
    expect(hrefs()).toEqual(["/operazioni/segnalazioni/rep-1?context=miniapp"]);

    search("rep-2");
    expect(hrefs()).toEqual(["/operazioni/segnalazioni/rep-2?context=miniapp"]);

    search("open");
    expect(hrefs()).toEqual(["/operazioni/segnalazioni/rep-1?context=miniapp"]);

    search("pr-002");
    expect(hrefs()).toEqual(["/operazioni/pratiche/case-2?context=miniapp"]);

    search("riparazione");
    expect(hrefs()).toEqual(["/operazioni/pratiche/case-1?context=miniapp"]);

    search("weird");
    expect(hrefs()).toEqual(["/operazioni/pratiche/case-2?context=miniapp"]);

    search("case-3");
    expect(hrefs()).toEqual(["/operazioni/pratiche/case-3?context=miniapp"]);

    search("2026-10-03");
    expect(screen.getByText("Nessuna pratica corrisponde ai filtri correnti.")).toBeInTheDocument();

    search("   ");
    expect(hrefs()).toHaveLength(8);
  });

  test("focus filter shows a single panel", async () => {
    mockLoaded();
    render(<MiniAppListePersonaliPage />);
    await waitForLoads(1);

    focus("activities");
    expect(screen.getByText("Attività in corso")).toBeInTheDocument();
    expect(screen.queryByText("Segnalazioni inviate", { selector: "h2, h3" })).not.toBeInTheDocument();
    expect(screen.queryByText("Pratiche assegnate", { selector: "h2, h3" })).not.toBeInTheDocument();

    focus("reports");
    expect(screen.queryByText("Attività in corso")).not.toBeInTheDocument();
    expect(screen.getByText("Ultime segnalazioni create dall'operatore.")).toBeInTheDocument();
    expect(screen.queryByText("Pratiche attualmente assegnate all'operatore.")).not.toBeInTheDocument();

    focus("cases");
    expect(screen.queryByText("Ultime segnalazioni create dall'operatore.")).not.toBeInTheDocument();
    expect(screen.getByText("Pratiche attualmente assegnate all'operatore.")).toBeInTheDocument();
  });

  test("shows empty states when payloads have no items array", async () => {
    mocks.getActivities.mockResolvedValue({});
    mocks.getReports.mockResolvedValue({ items: null });
    mocks.getCases.mockResolvedValue({});
    render(<MiniAppListePersonaliPage />);
    await waitForLoads(1);

    expect(screen.getByText("Non risultano attività in corso per l'utente corrente.")).toBeInTheDocument();
    expect(screen.getByText("L'utente corrente non ha ancora inviato segnalazioni.")).toBeInTheDocument();
    expect(screen.getByText("Non risultano pratiche assegnate all'utente corrente.")).toBeInTheDocument();
  });

  test("reports Error and non-Error load failures and refreshes", async () => {
    mocks.getActivities.mockRejectedValueOnce(new Error("Backend non raggiungibile"));
    mocks.getReports.mockResolvedValue({ items: [] });
    mocks.getCases.mockResolvedValue({ items: [] });
    render(<MiniAppListePersonaliPage />);
    await waitForLoads(1);
    expect(screen.getByText("Backend non raggiungibile")).toBeInTheDocument();

    mocks.getActivities.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna liste" }));
    expect(screen.getByRole("button", { name: "Aggiornamento..." })).toBeDisabled();
    await waitForLoads(2);
    expect(screen.getByText("Errore caricamento liste personali")).toBeInTheDocument();

    mocks.getActivities.mockResolvedValueOnce({ items: activities });
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna liste" }));
    await waitForLoads(3);
    expect(screen.queryByText("Errore caricamento liste personali")).not.toBeInTheDocument();
    expect(screen.getByText("Attività act-1111…")).toBeInTheDocument();
  });
});
