import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniAnprWorkspace } from "@/components/elaborazioni/anpr-workspace";
import type { ElaborazioneAnprRunItem, ElaborazioneAnprSummary } from "@/types/api";

const apiMocks = vi.hoisted(() => ({ getElaborazioneAnprSummary: vi.fn() }));
const auth = vi.hoisted(() => ({ token: "tok" as string | null }));

vi.mock("@/lib/api", () => apiMocks);
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => auth.token }));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    title,
    description,
    breadcrumb,
    requiredModule,
  }: {
    children: ReactNode;
    title: string;
    description: string;
    breadcrumb: string;
    requiredModule: string;
  }) => (
    <main data-testid="protected-page" data-module={requiredModule} data-breadcrumb={breadcrumb} data-description={description}>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

function run(overrides: Partial<ElaborazioneAnprRunItem> = {}): ElaborazioneAnprRunItem {
  return {
    id: "run-1",
    run_date: "2026-10-20",
    ruolo_year: 2025,
    status: "completed",
    daily_calls_before: 10,
    daily_calls_after: 25,
    subjects_selected: 8,
    subjects_processed: 7,
    deceased_found: 2,
    errors: 1,
    calls_used: 15,
    started_at: "not-a-date",
    completed_at: null,
    records: [],
    ...overrides,
  };
}

function summary(overrides: Partial<ElaborazioneAnprSummary> = {}): ElaborazioneAnprSummary {
  return {
    calls_today: 0,
    configured_daily_limit: 0,
    hard_daily_limit: 0,
    effective_daily_limit: 0,
    batch_size: 0,
    ruolo_year: null,
    total_runs: 0,
    total_subjects_selected: 0,
    total_subjects_processed: 0,
    total_deceased_found: 0,
    total_errors: 0,
    total_calls_used: 0,
    total_error_subjects: 0,
    error_subjects: [],
    recent_runs: [],
    ...overrides,
  };
}

const esiti = ["alive", "deceased", "not_found", "cancelled", "error", "anpr_id_found", "custom_esito"];
const fullSummary = summary({
  calls_today: 120,
  configured_daily_limit: 150,
  hard_daily_limit: 200,
  effective_daily_limit: 120,
  batch_size: 30,
  ruolo_year: 2025,
  total_runs: 4,
  total_subjects_selected: 90,
  total_subjects_processed: 80,
  total_deceased_found: 3,
  total_errors: 5,
  total_calls_used: 400,
  total_error_subjects: 2,
  recent_runs: [
    run({
      records: esiti.map((esito, index) => ({
        id: `rec-${esito}`,
        subject_id: `sub-${index}`,
        display_name: `Soggetto ${esito}`,
        codice_fiscale: `CF${index}`,
        data_nascita: index === 0 ? null : "1950-03-04T00:00:00",
        last_event_at: "evento-grezzo",
        final_esito: esito,
        error_detail: index === 4 ? "Timeout ANPR" : null,
        calls_made: index,
        call_types: ["C001", "C030"],
      })),
    }),
    run({ id: "run-2", status: "partial", records: [] }),
  ],
  error_subjects: [
    {
      subject_id: "subj-a",
      display_name: "Rossi Mario",
      codice_fiscale: "RSSMRA",
      data_nascita: "1940-01-02",
      stato_anpr: "error",
      last_anpr_check_at: null,
      latest_error_at: "errore-grezzo",
      latest_error_detail: "Dettaglio errore A",
      capacitas_deceduto: true,
      capacitas_last_check_at: null,
    },
    {
      subject_id: "subj-b",
      display_name: "Bianchi Anna",
      codice_fiscale: "BNCNNA",
      data_nascita: null,
      stato_anpr: "pending",
      last_anpr_check_at: null,
      latest_error_at: null,
      latest_error_detail: null,
      capacitas_deceduto: null,
      capacitas_last_check_at: null,
    },
  ],
});

function tile(label: string): HTMLElement {
  return screen.getByText(label).parentElement as HTMLElement;
}

function expectTile(label: string, value: string, hint: string, amber: boolean) {
  const element = tile(label);
  const texts = Array.from(element.querySelectorAll(":scope > div > p")).map((node) => node.textContent);
  expect(texts).toEqual([value, hint]);
  expect(element.className.includes("border-amber-200/80")).toBe(amber);
}

async function renderLoaded(embedded: boolean, payload: ElaborazioneAnprSummary) {
  apiMocks.getElaborazioneAnprSummary.mockResolvedValue(payload);
  render(<ElaborazioniAnprWorkspace embedded={embedded} />);
  await waitFor(() => expect(apiMocks.getElaborazioneAnprSummary).toHaveBeenCalledWith("tok"));
  await screen.findByText(`${payload.total_subjects_processed} utenze processate`);
}

beforeEach(() => {
  auth.token = "tok";
  apiMocks.getElaborazioneAnprSummary.mockReset();
});
afterEach(cleanup);

describe("ElaborazioniAnprWorkspace", () => {
  test("senza token non chiama ANPR e mostra i valori di default dentro la pagina protetta", async () => {
    auth.token = null;
    render(<ElaborazioniAnprWorkspace />);
    const page = screen.getByTestId("protected-page");
    expect(page).toHaveAttribute("data-module", "catasto");
    expect(page).toHaveAttribute("data-breadcrumb", "Elaborazioni / ANPR");
    expect(page).toHaveAttribute("data-description", "Monitor dedicato ai batch ANPR schedulati sui soggetti a ruolo.");
    expect(screen.getByRole("heading", { name: "GAIA Elaborazioni · ANPR" })).toBeInTheDocument();
    expect(screen.getByText("Finestra controllata")).toBeInTheDocument();
    expectTile("Chiamate oggi", "0", "cap 0", false);
    expectTile("Limite config", "0", "hard 0", false);
    expectTile("Batch size", "0", "ruolo auto", false);
    expectTile("Operazioni totali", "0", "0 utenze processate", false);
    expectTile("Utenze selezionate", "0", "totale storico job", false);
    expectTile("Deceduti trovati", "0", "totale verifiche ANPR", false);
    expectTile("Errori totali", "0", "storico operazioni", false);
    expectTile("Run registrati", "0", "nessuno", false);
    expectTile("Da verificare", "0", "utenze in errore aperte", false);
    expect(screen.getByText("Nessun run disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessuna utenza in errore")).toBeInTheDocument();
    await waitFor(() => expect(apiMocks.getElaborazioneAnprSummary).not.toHaveBeenCalled());
  });

  test("embedded mostra KPI, storico run espandibile e utenze in errore con link in nuova scheda", async () => {
    await renderLoaded(true, fullSummary);
    expect(screen.queryByTestId("protected-page")).not.toBeInTheDocument();
    expectTile("Chiamate oggi", "120", "cap 120", true);
    expectTile("Limite config", "150", "hard 200", false);
    expectTile("Batch size", "30", "ruolo 2025", false);
    expectTile("Operazioni totali", "400", "80 utenze processate", false);
    expectTile("Utenze selezionate", "90", "totale storico job", false);
    expectTile("Deceduti trovati", "3", "totale verifiche ANPR", true);
    expectTile("Errori totali", "5", "storico operazioni", true);
    expectTile("Run registrati", "4", "completed", false);
    expectTile("Da verificare", "2", "utenze in errore aperte", true);

    expect(screen.getAllByText("not-a-date")).toHaveLength(2);
    expect(screen.getAllByText("10 → 25 (15)")).toHaveLength(2);
    expect(screen.getAllByText("7/8")).toHaveLength(2);
    expect(screen.queryByText("Soggetto alive")).not.toBeInTheDocument();

    const [firstToggle, secondToggle] = screen.getAllByRole("button", { name: "Apri dettaglio batch ANPR" });
    fireEvent.click(firstToggle);
    expect(firstToggle).toHaveAccessibleName("Chiudi dettaglio batch ANPR");
    expect(firstToggle.querySelector("svg")).toHaveClass("rotate-90");
    const labels = ["Vivo", "Deceduto", "Non trovato", "Cancellato", "Errore", "idANPR trovato", "custom_esito"];
    labels.forEach((label) => expect(screen.getByText(label, { selector: "span" })).toHaveClass("rounded-full"));
    expect(screen.getByText("Errore", { selector: "span" })).toHaveClass("bg-red-50", "text-red-700");
    expect(screen.getByText("Vivo")).toHaveClass("bg-gray-100", "text-gray-700");
    expect(screen.getByText("Timeout ANPR")).toBeInTheDocument();
    expect(screen.getAllByText("C001, C030")).toHaveLength(7);
    expect(screen.getAllByText("1950-03-04")).toHaveLength(6);
    expect(screen.getAllByText("evento-grezzo")).toHaveLength(7);
    expect(screen.queryByText("Nessun record elaborato registrato per questo batch.")).not.toBeInTheDocument();

    fireEvent.click(secondToggle);
    expect(screen.getByText("Nessun record elaborato registrato per questo batch.")).toBeInTheDocument();
    fireEvent.click(firstToggle);
    expect(firstToggle).toHaveAccessibleName("Apri dettaglio batch ANPR");
    expect(screen.queryByText("Vivo")).not.toBeInTheDocument();

    expect(screen.getByText("deceduto")).toHaveClass("bg-amber-50", "text-amber-700");
    expect(screen.getByText("non marcato")).toHaveClass("bg-gray-100", "text-gray-700");
    expect(screen.getByText("Dettaglio errore A")).toBeInTheDocument();
    expect(screen.getByText("Errore ANPR senza dettaglio strutturato.")).toBeInTheDocument();
    expect(screen.getByText("1940-01-02")).toBeInTheDocument();
    expect(screen.getByText("errore-grezzo")).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: "Apri scheda" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/utenze/subj-a", "/utenze/subj-b"]);
    links.forEach((link) => {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noreferrer");
    });
  });

  test("pagina protetta con riepilogo sotto soglia non apre i link in nuova scheda", async () => {
    await renderLoaded(
      false,
      summary({
        calls_today: 5,
        effective_daily_limit: 10,
        total_subjects_processed: 9,
        error_subjects: fullSummary.error_subjects.slice(0, 1),
      }),
    );
    expect(screen.getByTestId("protected-page")).toBeInTheDocument();
    expectTile("Chiamate oggi", "5", "cap 10", false);
    expectTile("Run registrati", "0", "nessuno", false);
    const link = screen.getByRole("link", { name: "Apri scheda" });
    expect(link).not.toHaveAttribute("target");
    expect(link).not.toHaveAttribute("rel");
  });

  test.each([
    [new Error("Servizio ANPR non raggiungibile"), "Servizio ANPR non raggiungibile"],
    ["boom", "Errore caricamento monitor ANPR"],
  ])("mostra l'errore di caricamento %#", async (failure, message) => {
    apiMocks.getElaborazioneAnprSummary.mockRejectedValue(failure);
    render(<ElaborazioniAnprWorkspace embedded />);
    expect(await screen.findByText("Errore monitor")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByText("Finestra controllata")).not.toBeInTheDocument();
    expect(apiMocks.getElaborazioneAnprSummary).toHaveBeenCalledTimes(1);
  });
});
