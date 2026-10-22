import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import CatastoDashboardPage from "@/app/catasto/page";
import type { CatDashboardDistrettoSummary, CatDashboardSummary, CatImportBatch } from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoGetDashboardSummary: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoGetDashboardSummary: mocks.catastoGetDashboardSummary,
}));

vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <main>
      <p>{title}</p>
      {children}
    </main>
  ),
}));

vi.mock("@/components/catasto/workspace-modal", () => ({
  CatastoWorkspaceModal: ({
    open,
    href,
    title,
    description,
    onClose,
  }: {
    open: boolean;
    href: string | null;
    title: string;
    description: string;
    onClose: () => void;
  }) => (
    <div data-testid="workspace-modal" data-open={String(open)} data-href={href ?? "null"}>
      <span data-testid="workspace-modal-title">{title}</span>
      <span data-testid="workspace-modal-description">{description}</span>
      <button type="button" onClick={onClose}>
        Chiudi modale
      </button>
    </div>
  ),
}));

function distretto(overrides: Partial<CatDashboardDistrettoSummary>): CatDashboardDistrettoSummary {
  return {
    distretto_id: "d-base",
    num_distretto: "8",
    nome_distretto: "Base",
    attivo: true,
    totale_particelle: 0,
    totale_utenze: 0,
    totale_anomalie_aperte: 0,
    anomalie_error: 0,
    superficie_irrigabile_mq: 0,
    importo_totale: 0,
    ...overrides,
  };
}

function buildSummary(overrides: Partial<CatDashboardSummary> = {}): CatDashboardSummary {
  return {
    anno: 2025,
    generated_at: "2026-10-01T10:00:00Z",
    imports: {
      latest_import: null,
      latest_completed: {
        filename: "ruolo-2025.xlsx",
        completed_at: "2026-03-04T10:00:00Z",
        anno_campagna: 2025,
      } as CatImportBatch,
      processing_batch: 0,
      failed_batch: 0,
      completed_batch: 7,
      latest_imported_anno: 2019,
    },
    particelle: {
      totale_correnti: 200,
      con_geometria: 150,
      senza_geometria: 50,
      in_distretto: 100,
      fuori_distretto: 30,
      senza_distretto: 70,
      soppresse: 0,
    },
    utenze: {
      anno: 2025,
      totale_utenze: 12345,
      particelle_collegate: 50,
      superficie_irrigabile_mq: 125_000,
      importo_totale_0648: 10000,
      importo_totale_0668: 25000,
      importo_totale_0985: 500,
      importo_ruolo_totale: 4000,
      importo_totale: 15000,
      cf_mancante: 2,
      cf_invalido: 3,
      righe_con_anomalie: 4,
      utenze_senza_titolare: 5,
    },
    anomalie: {
      aperte: 9,
      error: 0,
      warning: 0,
      info: 0,
      by_tipo: [],
    },
    distretti: [],
    ade_alignment: {
      checked: true,
      has_disallineamenti: false,
      staged_particelle: 0,
      nuove_in_ade: 0,
      geometrie_variate: 0,
      mancanti_in_ade: 0,
      latest_fetched_at: null,
      message: "",
    },
    ...overrides,
  };
}

function statCard(label: string): HTMLElement {
  const card = screen.getByText(label, { selector: "p" }).closest("article");
  if (!card) throw new Error(`StatCard ${label} non trovata`);
  return card;
}

function statusBadge(): HTMLElement {
  const badge = screen.getByText("Catasto consortile").querySelector("span");
  if (!badge) throw new Error("badge stato non trovato");
  return badge;
}

async function renderLoaded(): Promise<void> {
  render(<CatastoDashboardPage />);
  await waitFor(() => expect(mocks.catastoGetDashboardSummary).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(statCard("Particelle correnti")).not.toHaveTextContent("—"));
}

describe("CatastoDashboardPage (R305 characterization)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
  });

  test("without a token it never loads and keeps the loading placeholders", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<CatastoDashboardPage />);

    await waitFor(() => expect(mocks.getStoredAccessToken).toHaveBeenCalled());
    expect(mocks.catastoGetDashboardSummary).not.toHaveBeenCalled();
    expect(screen.getByText("GAIA Catasto")).toBeInTheDocument();
    expect(statCard("Particelle correnti")).toHaveTextContent("—");
    expect(statCard("Particelle a ruolo")).toHaveTextContent("Anno — · 0 particelle");
    expect(statCard("Superfici")).toHaveTextContent("—");
    expect(statusBadge()).toHaveTextContent("In attesa dati");
    expect(statusBadge().className).toContain("bg-emerald-100");
    expect(screen.queryByText(/Nessuna anomalia aperta/)).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(screen.getByTestId("workspace-modal")).toHaveAttribute("data-open", "false");
    expect(screen.getByTestId("workspace-modal")).toHaveAttribute("data-href", "null");
    expect(screen.getByTestId("workspace-modal-title")).toHaveTextContent("Dettaglio distretto");
    expect(screen.getByTestId("workspace-modal-description")).toHaveTextContent(
      "Dettaglio distretto aperto dalla dashboard Catasto.",
    );
  });

  test("renders the loaded summary, tones, distretti ordering and modal", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({
        anomalie: {
          aperte: 9,
          error: 0,
          warning: 2,
          info: 0,
          by_tipo: [
            { key: "VAL-01-sup_eccede", label: "", count: 1 },
            { key: "VAL-02-cf_invalido", label: "", count: 2 },
            { key: "VAL-03-cf_mancante", label: "", count: 3 },
            { key: "VAL-04-comune_invalido", label: "", count: 4 },
            { key: "VAL-05-particella_assente", label: "", count: 5 },
            { key: "VAL-06-imponibile", label: "", count: 6 },
          ],
        },
        distretti: [
          distretto({ distretto_id: "d-low", num_distretto: "8", nome_distretto: null, totale_particelle: 5, importo_totale: 10 }),
          distretto({ distretto_id: "d-warn", num_distretto: "08", nome_distretto: "Canaletta", totale_anomalie_aperte: 1 }),
          distretto({ distretto_id: "d-err", num_distretto: "291", nome_distretto: "Errori", anomalie_error: 1, totale_anomalie_aperte: 1 }),
        ],
      }),
    );

    await renderLoaded();

    expect(mocks.catastoGetDashboardSummary).toHaveBeenCalledWith("token", { anno: undefined });
    expect(statusBadge()).toHaveTextContent("Operativo");
    expect(statCard("Particelle correnti")).toHaveTextContent("200");
    expect(statCard("Particelle correnti")).toHaveTextContent("150 con geometria");
    expect(statCard("Particelle a ruolo")).toHaveTextContent("12.345");
    expect(statCard("Particelle a ruolo")).toHaveTextContent("Anno 2025 · 50 particelle");
    expect(statCard("Tributi fissi").textContent).toMatch(/15\.000\s€/);
    expect(statCard("Tributi fissi").textContent).toMatch(/0648 10\.000\s€ · 0985 500\s€/);
    expect(statCard("Irrigazione 0668").textContent).toMatch(/25\.000\s€/);
    expect(statCard("Superfici")).toHaveTextContent("12,5 ha");
    expect(statCard("Anomalie aperte")).toHaveTextContent("0 error · 2 warning");
    expect(statCard("Anomalie aperte").className).toContain("border-amber-200");

    expect(statCard("CF mancanti").className).toContain("border-amber-200");
    expect(statCard("CF invalidi").className).toContain("border-rose-200");
    expect(statCard("Senza titolare").className).toContain("border-amber-200");
    expect(statCard("Righe anomale").className).toContain("border-amber-200");
    expect(statCard("In corso").className).toContain("border-slate-200");
    expect(statCard("Falliti").className).toContain("border-slate-200");
    expect(statCard("Completati")).toHaveTextContent("7");

    expect(screen.getByText("ruolo-2025.xlsx")).toBeInTheDocument();
    expect(screen.getByText("04/03/2026 · anno 2025")).toBeInTheDocument();
    expect(screen.getByText("Con geometria GIS").parentElement).toHaveTextContent("150 · 75%");
    expect(screen.getByText("Associate a distretto").parentElement).toHaveTextContent("100 · 50%");
    expect(screen.getByText("Collegate al ruolo").parentElement).toHaveTextContent("50 · 25%");
    expect(screen.getByText("In distretto").parentElement).toHaveTextContent("50%");
    expect(screen.getByText("A ruolo").parentElement).toHaveTextContent("25%");

    expect(screen.getByText("La superficie irrigabile risulta superiore alla superficie catastale.")).toBeInTheDocument();
    expect(screen.getByText("Il codice fiscale o la partita IVA non supera i controlli formali.")).toBeInTheDocument();
    expect(screen.getByText("Manca il codice fiscale o la partita IVA sulla riga importata.")).toBeInTheDocument();
    expect(screen.getByText("Il comune della riga ruolo non coincide con un comune valido del riferimento GAIA.")).toBeInTheDocument();
    expect(screen.getByText("La particella indicata non trova un match nell'anagrafica catastale corrente.")).toBeInTheDocument();
    expect(screen.queryByText("VAL-06-imponibile")).not.toBeInTheDocument();
    expect(screen.queryByText(/Nessuna anomalia aperta/)).not.toBeInTheDocument();
    expect(screen.queryByText("Disallineamento particelle AdE")).not.toBeInTheDocument();
    expect(screen.queryByText("Particelle AdE non allineate")).not.toBeInTheDocument();

    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.querySelector("p")?.textContent)).toEqual([
      "Distretto 291",
      "Distretto 08",
      "Distretto 8",
    ]);
    expect(rows[0].querySelector("span")?.className).toContain("bg-rose-50");
    expect(rows[1].querySelector("span")?.className).toContain("bg-amber-50");
    expect(rows[2].querySelector("span")?.className).toContain("bg-emerald-50");
    expect(rows[2]).toHaveTextContent("—");
    expect(rows[2].textContent).toMatch(/10\s€/);

    fireEvent.click(rows[2]);
    expect(screen.getByTestId("workspace-modal")).toHaveAttribute("data-open", "true");
    expect(screen.getByTestId("workspace-modal")).toHaveAttribute("data-href", "/catasto/distretti/d-low");
    expect(screen.getByTestId("workspace-modal-title")).toHaveTextContent("Distretto 8");
    expect(screen.getByTestId("workspace-modal-description")).toHaveTextContent(
      "Dettaglio distretto aperto dalla dashboard Catasto.",
    );
    fireEvent.click(rows[1]);
    expect(screen.getByTestId("workspace-modal-title")).toHaveTextContent("Distretto 08");
    expect(screen.getByTestId("workspace-modal-description")).toHaveTextContent("Canaletta");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi modale" }));
    expect(screen.getByTestId("workspace-modal")).toHaveAttribute("data-open", "false");
  });

  test("year selection reloads, covers remaining anomaly texts and the AdE popup", async () => {
    const year = new Date().getFullYear();
    mocks.catastoGetDashboardSummary
      .mockResolvedValueOnce(
        buildSummary({
          anomalie: {
            aperte: 3,
            error: 4,
            warning: 0,
            info: 0,
            by_tipo: [
              { key: "VAL-06-imponibile", label: "", count: 1 },
              { key: "VAL-07-importi", label: "", count: 2 },
              { key: "ALTRO", label: "", count: 3 },
            ],
          },
          utenze: {
            ...buildSummary().utenze,
            cf_mancante: 0,
            cf_invalido: 0,
            righe_con_anomalie: 0,
            utenze_senza_titolare: 0,
          },
        }),
      )
      .mockResolvedValueOnce(
        buildSummary({
          anno: year - 1,
          imports: {
            ...buildSummary().imports,
            processing_batch: 1,
            failed_batch: 2,
            latest_completed: null,
          },
          particelle: { ...buildSummary().particelle, totale_correnti: 0 },
          ade_alignment: {
            checked: true,
            has_disallineamenti: true,
            staged_particelle: 40,
            nuove_in_ade: 11,
            geometrie_variate: 6,
            mancanti_in_ade: 0,
            latest_fetched_at: "2026-05-06T07:08:00Z",
            message: "",
          },
        }),
      )
      .mockResolvedValueOnce(buildSummary());

    await renderLoaded();

    expect(statusBadge()).toHaveTextContent("Da verificare");
    expect(statusBadge().className).toContain("bg-rose-100");
    expect(statCard("Anomalie aperte").className).toContain("border-rose-200");
    expect(statCard("CF mancanti").className).toContain("border-emerald-200");
    expect(statCard("CF invalidi").className).toContain("border-emerald-200");
    expect(statCard("Senza titolare").className).toContain("border-emerald-200");
    expect(statCard("Righe anomale").className).toContain("border-emerald-200");
    expect(
      screen.getByText("L'importo imponibile non torna con il calcolo basato su superficie irrigabile e indice spese fisse."),
    ).toBeInTheDocument();
    expect(screen.getByText("Gli importi del ruolo non coincidono con i calcoli attesi.")).toBeInTheDocument();
    expect(screen.getByText("Anomalia dati da verificare nel workflow Catasto.")).toBeInTheDocument();

    const select = screen.getByRole("combobox");
    expect(select).toHaveValue("2025");
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Ultimo caricato",
      ...Array.from(new Set([2025, year, year - 1, year - 2, 2019].sort((a, b) => b - a))).map(String),
    ]);

    fireEvent.change(select, { target: { value: String(year - 1) } });
    await waitFor(() => expect(mocks.catastoGetDashboardSummary).toHaveBeenCalledTimes(2));
    expect(mocks.catastoGetDashboardSummary).toHaveBeenLastCalledWith("token", { anno: year - 1 });
    await waitFor(() => expect(screen.getByText("Particelle AdE non allineate")).toBeInTheDocument());

    expect(statusBadge()).toHaveTextContent("Import in corso");
    expect(statusBadge().className).toContain("bg-amber-100");
    expect(statCard("In corso").className).toContain("border-amber-200");
    expect(statCard("Falliti").className).toContain("border-rose-200");
    expect(screen.getAllByText("—", { selector: "p" }).length).toBeGreaterThan(0);
    expect(screen.getByText("Con geometria GIS").parentElement).toHaveTextContent("150 · 0%");
    expect(screen.getByText("Disallineamento particelle AdE").parentElement?.parentElement).toHaveTextContent(
      /11 nuove in AdE e 6 geometrie variate\. Ultimo controllo: 06\/05\/2026, \d{2}:08\./,
    );
    expect(statCard("Nuove AdE")).toHaveTextContent("11");
    expect(statCard("Geometrie")).toHaveTextContent("6");
    expect(statCard("Staging")).toHaveTextContent("40");
    expect(screen.getByText(/Ultimo download AdE: 06\/05\/2026, \d{2}:08/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ricordamelo dopo" }));
    expect(screen.queryByText("Particelle AdE non allineate")).not.toBeInTheDocument();
    expect(screen.getByText("Disallineamento particelle AdE")).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "" } });
    await waitFor(() => expect(mocks.catastoGetDashboardSummary).toHaveBeenCalledTimes(3));
    expect(mocks.catastoGetDashboardSummary).toHaveBeenLastCalledWith("token", { anno: undefined });
    await waitFor(() => expect(screen.queryByText("Disallineamento particelle AdE")).not.toBeInTheDocument());
    expect(statusBadge()).toHaveTextContent("Operativo");
  });

  test("shows the error banner for Error and non-Error rejections without a summary", async () => {
    mocks.catastoGetDashboardSummary.mockRejectedValueOnce(new Error("Backend non raggiungibile"));
    const { unmount } = render(<CatastoDashboardPage />);

    expect(await screen.findByText("Backend non raggiungibile")).toBeInTheDocument();
    await waitFor(() => expect(statCard("Particelle correnti")).toHaveTextContent("0"));
    expect(screen.getByText("Errore caricamento")).toBeInTheDocument();
    expect(statCard("Particelle correnti")).toHaveTextContent("0 con geometria");
    expect(statCard("Tributi fissi").textContent).toMatch(/0\s€/);
    expect(statCard("Superfici")).toHaveTextContent("0 ha");
    expect(statCard("Anomalie aperte").className).toContain("border-emerald-200");
    expect(statCard("CF mancanti").className).toContain("border-emerald-200");
    expect(statCard("CF invalidi").className).toContain("border-emerald-200");
    expect(statCard("Senza titolare").className).toContain("border-emerald-200");
    expect(statCard("Righe anomale").className).toContain("border-emerald-200");
    expect(statCard("In corso").className).toContain("border-slate-200");
    expect(statCard("Falliti").className).toContain("border-slate-200");
    expect(screen.getByText("Nessuna anomalia aperta per l'anno selezionato.")).toBeInTheDocument();
    expect(screen.getByText("— · anno —")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(1);
    expect(statusBadge()).toHaveTextContent("In attesa dati");
    unmount();

    mocks.catastoGetDashboardSummary.mockRejectedValueOnce("boom");
    render(<CatastoDashboardPage />);
    expect(await screen.findByText("Errore caricamento dashboard Catasto")).toBeInTheDocument();
    await waitFor(() => expect(statCard("Particelle correnti")).toHaveTextContent("0"));
  });

  test("a later successful load clears a previous error", async () => {
    const previousYear = String(new Date().getFullYear() - 1);
    mocks.catastoGetDashboardSummary
      .mockRejectedValueOnce(new Error("Temporaneo"))
      .mockResolvedValueOnce(
        buildSummary({
          anno: null,
          imports: { ...buildSummary().imports, latest_completed: null },
          ade_alignment: { ...buildSummary().ade_alignment, has_disallineamenti: true, latest_fetched_at: null },
        }),
      );

    render(<CatastoDashboardPage />);
    expect(await screen.findByText("Temporaneo")).toBeInTheDocument();
    await waitFor(() => expect(statCard("Particelle correnti")).toHaveTextContent("0"));

    fireEvent.change(screen.getByRole("combobox"), { target: { value: previousYear } });
    await waitFor(() => expect(mocks.catastoGetDashboardSummary).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("Temporaneo")).not.toBeInTheDocument());
    await waitFor(() => expect(statCard("Particelle correnti")).toHaveTextContent("200"));
    expect(screen.getByRole("combobox")).toHaveValue(previousYear);
    expect(statusBadge()).toHaveTextContent("In attesa dati");
    expect(screen.getByText("Disallineamento particelle AdE").parentElement?.parentElement).toHaveTextContent(
      "Ultimo controllo: —.",
    );
    expect(screen.getByText("Ultimo download AdE: —")).toBeInTheDocument();
  });
});
