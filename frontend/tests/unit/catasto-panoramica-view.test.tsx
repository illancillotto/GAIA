import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import CatastoDashboardPage from "@/components/catasto/statistiche/panoramica-view";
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
    description?: string | null;
    onClose: () => void;
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        <p data-testid="modal-href">{href}</p>
        <p data-testid="modal-description">{description}</p>
        <button type="button" onClick={onClose}>
          Chiudi modale
        </button>
      </div>
    ) : null,
}));

function buildBatch(overrides: Partial<CatImportBatch> = {}): CatImportBatch {
  return {
    id: "batch-1",
    filename: "ruolo_2025.xlsx",
    tipo: "capacitas_ruolo",
    anno_campagna: 2025,
    hash_file: "abc",
    righe_totali: 100,
    righe_importate: 98,
    righe_anomalie: 2,
    status: "completed",
    report_json: null,
    errore: null,
    created_at: "2025-03-10T08:00:00Z",
    completed_at: "2025-03-10T09:30:00Z",
    created_by: 1,
    ...overrides,
  };
}

function buildDistretto(overrides: Partial<CatDashboardDistrettoSummary> = {}): CatDashboardDistrettoSummary {
  return {
    distretto_id: "d-1",
    num_distretto: "1",
    nome_distretto: "Sinis",
    attivo: true,
    totale_particelle: 100,
    totale_utenze: 50,
    totale_anomalie_aperte: 0,
    anomalie_error: 0,
    superficie_irrigabile_mq: 10_000,
    importo_totale: 1_000,
    ...overrides,
  };
}

function buildSummary(overrides: Partial<CatDashboardSummary> = {}): CatDashboardSummary {
  return {
    anno: 2025,
    generated_at: "2025-03-11T10:00:00Z",
    imports: {
      latest_import: null,
      latest_completed: buildBatch(),
      processing_batch: 0,
      failed_batch: 0,
      completed_batch: 7,
      latest_imported_anno: 2025,
    },
    particelle: {
      totale_correnti: 12_000,
      con_geometria: 9_000,
      senza_geometria: 3_000,
      in_distretto: 6_000,
      fuori_distretto: 411,
      senza_distretto: 522,
      soppresse: 10,
    },
    utenze: {
      anno: 2025,
      totale_utenze: 4_321,
      particelle_collegate: 3_000,
      superficie_irrigabile_mq: 1_234_567,
      importo_totale_0648: 1_500,
      importo_totale_0668: 7_890,
      importo_totale_0985: 2_500,
      importo_ruolo_totale: 11_890,
      importo_totale: 4_000,
      cf_mancante: 0,
      cf_invalido: 0,
      righe_con_anomalie: 0,
      utenze_senza_titolare: 0,
    },
    anomalie: {
      aperte: 0,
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

function getStatCard(label: string): HTMLElement {
  const labelNode = screen.getAllByText(label).find((node) => node.closest("article")?.className.includes("rounded-[1.35rem]"));
  if (!labelNode) throw new Error(`StatCard ${label} non trovata`);
  return labelNode.closest("article") as HTMLElement;
}

function statusBadge(): HTMLElement {
  return screen.getByText("Catasto consortile").querySelector("span") as HTMLElement;
}

describe("CatastoDashboardPage (panoramica)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
  });

  test("senza token non chiama il backend e resta in caricamento senza dati", () => {
    mocks.getStoredAccessToken.mockReturnValue(null);

    render(<CatastoDashboardPage />);

    expect(mocks.catastoGetDashboardSummary).not.toHaveBeenCalled();
    expect(statusBadge()).toHaveTextContent("In attesa dati");
    expect(within(getStatCard("Particelle correnti")).getByText("—")).toBeInTheDocument();
    expect(within(getStatCard("Particelle correnti")).getByText("0 con geometria")).toBeInTheDocument();
    expect(within(getStatCard("Particelle a ruolo")).getByText("Anno — · 0 particelle")).toBeInTheDocument();
    // In caricamento il messaggio "nessuna anomalia" non compare.
    expect(screen.queryByText(/Nessuna anomalia aperta/)).not.toBeInTheDocument();
    expect(screen.getByText("Ultimo completato").nextSibling).toHaveTextContent("—");
    expect(screen.getByText(/— · anno —/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Import dati/ })).toHaveAttribute("href", "/catasto/import");
  });

  test("mostra KPI, coperture, stato operativo e nessuna anomalia con un riepilogo pulito", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(buildSummary());

    render(<CatastoDashboardPage />);

    await waitFor(() => expect(within(getStatCard("Particelle correnti")).getByText("12.000")).toBeInTheDocument());
    expect(mocks.catastoGetDashboardSummary).toHaveBeenCalledWith("token", { anno: undefined });

    expect(statusBadge()).toHaveTextContent("Operativo");
    expect(statusBadge().className).toContain("bg-emerald-100");

    expect(within(getStatCard("Particelle correnti")).getByText("9000 con geometria")).toBeInTheDocument();
    expect(within(getStatCard("Particelle a ruolo")).getByText("4321")).toBeInTheDocument();
    expect(within(getStatCard("Particelle a ruolo")).getByText("Anno 2025 · 3000 particelle")).toBeInTheDocument();
    expect(within(getStatCard("Tributi fissi")).getByText(/4000\s€/)).toBeInTheDocument();
    expect(within(getStatCard("Tributi fissi")).getByText(/0648 1500\s€ · 0985 2500\s€/)).toBeInTheDocument();
    expect(within(getStatCard("Irrigazione 0668")).getByText(/7890\s€/)).toBeInTheDocument();
    expect(within(getStatCard("Superfici")).getByText("123,5 ha")).toBeInTheDocument();

    const anomalieCard = getStatCard("Anomalie aperte");
    expect(within(anomalieCard).getByText("0 error · 0 warning")).toBeInTheDocument();
    expect(anomalieCard.className).toContain("bg-emerald-50");

    // Progress rows: 9000/12000 = 75%, 6000/12000 = 50%, 3000/12000 = 25%.
    expect(screen.getByText("9000 · 75%")).toBeInTheDocument();
    expect(screen.getByText("6000 · 50%")).toBeInTheDocument();
    expect(screen.getByText("3000 · 25%")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(screen.getAllByText("411")).toHaveLength(2);
    expect(screen.getAllByText("522")).toHaveLength(2);
    expect(screen.getAllByText("3000").length).toBeGreaterThanOrEqual(2);

    for (const label of ["CF mancanti", "CF invalidi", "Senza titolare", "Righe anomale"]) {
      expect(getStatCard(label).className).toContain("bg-emerald-50");
    }

    expect(screen.getByText("Nessuna anomalia aperta per l'anno selezionato.")).toBeInTheDocument();

    expect(screen.getByText("ruolo_2025.xlsx")).toBeInTheDocument();
    expect(screen.getByText("10/03/2025 · anno 2025")).toBeInTheDocument();
    expect(within(getStatCard("Completati")).getByText("7")).toBeInTheDocument();
    expect(getStatCard("In corso").className).toContain("bg-white");
    expect(getStatCard("Falliti").className).toContain("bg-white");

    expect(screen.queryByText("Disallineamento particelle AdE")).not.toBeInTheDocument();
    expect(screen.queryByText("Particelle AdE non allineate")).not.toBeInTheDocument();

    const select = screen.getByRole("combobox");
    expect(select).toHaveValue("2025");
    const options = within(select)
      .getAllByRole("option")
      .map((option) => option.textContent);
    const current = new Date().getFullYear();
    const expectedYears = Array.from(new Set([2025, current, current - 1, current - 2])).sort((a, b) => b - a);
    expect(options).toEqual(["Ultimo caricato", ...expectedYears.map(String)]);
  });

  test("evidenzia anomalie, qualità dati e distretti ordinati per priorità con modale di dettaglio", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({
        imports: {
          latest_import: null,
          latest_completed: buildBatch({ completed_at: null, anno_campagna: null, filename: "manuale.csv" }),
          processing_batch: 0,
          failed_batch: 2,
          completed_batch: 3,
          latest_imported_anno: null,
        },
        particelle: {
          totale_correnti: 0,
          con_geometria: 0,
          senza_geometria: 0,
          in_distretto: 0,
          fuori_distretto: 0,
          senza_distretto: 0,
          soppresse: 0,
        },
        utenze: {
          ...buildSummary().utenze,
          cf_mancante: 3,
          cf_invalido: 4,
          utenze_senza_titolare: 5,
          righe_con_anomalie: 6,
        },
        anomalie: {
          aperte: 25,
          error: 2,
          warning: 3,
          info: 0,
          by_tipo: [
            { key: "VAL-01-sup_eccede", label: "a", count: 1 },
            { key: "VAL-02-cf_invalido", label: "b", count: 1200 },
            { key: "VAL-03-cf_mancante", label: "c", count: 3 },
            { key: "VAL-04-comune_invalido", label: "d", count: 4 },
            { key: "VAL-05-particella_assente", label: "e", count: 5 },
            { key: "VAL-06-imponibile", label: "f", count: 6 },
          ],
        },
        distretti: [
          buildDistretto({ distretto_id: "d-small", num_distretto: "3", nome_distretto: null, totale_particelle: 5 }),
          buildDistretto({
            distretto_id: "d-error",
            num_distretto: "8",
            nome_distretto: "Terralba",
            anomalie_error: 1,
            totale_anomalie_aperte: 4,
            totale_particelle: 10,
            importo_totale: 2_500,
          }),
          buildDistretto({
            distretto_id: "d-warn",
            num_distretto: "11",
            nome_distretto: "Arborea",
            totale_anomalie_aperte: 7,
            totale_particelle: 20,
          }),
        ],
      }),
    );

    render(<CatastoDashboardPage />);

    await waitFor(() => expect(screen.getByText("Distretto 8")).toBeInTheDocument());

    expect(statusBadge()).toHaveTextContent("Da verificare");
    expect(statusBadge().className).toContain("bg-rose-100");

    const anomalieCard = getStatCard("Anomalie aperte");
    expect(within(anomalieCard).getByText("25")).toBeInTheDocument();
    expect(within(anomalieCard).getByText("2 error · 3 warning")).toBeInTheDocument();
    expect(anomalieCard.className).toContain("bg-rose-50");

    expect(getStatCard("CF mancanti").className).toContain("bg-amber-50");
    expect(getStatCard("CF invalidi").className).toContain("bg-rose-50");
    expect(getStatCard("Senza titolare").className).toContain("bg-amber-50");
    expect(getStatCard("Righe anomale").className).toContain("bg-amber-50");
    expect(getStatCard("Falliti").className).toContain("bg-rose-50");

    // Percentuali con totale 0 restano a 0%.
    expect(screen.getAllByText("0 · 0%")).toHaveLength(2);
    expect(screen.getByText("3000 · 0%")).toBeInTheDocument();

    // Solo le prime 5 tipologie, con descrizioni leggibili.
    expect(screen.getByText("La superficie irrigabile risulta superiore alla superficie catastale.")).toBeInTheDocument();
    expect(screen.getByText("Il codice fiscale o la partita IVA non supera i controlli formali.")).toBeInTheDocument();
    expect(screen.getByText("Manca il codice fiscale o la partita IVA sulla riga importata.")).toBeInTheDocument();
    expect(screen.getByText("Il comune della riga ruolo non coincide con un comune valido del riferimento GAIA.")).toBeInTheDocument();
    expect(screen.getByText("La particella indicata non trova un match nell'anagrafica catastale corrente.")).toBeInTheDocument();
    expect(screen.queryByText("VAL-06-imponibile")).not.toBeInTheDocument();
    expect(screen.getByText("1200")).toBeInTheDocument();
    expect(screen.queryByText(/Nessuna anomalia aperta/)).not.toBeInTheDocument();

    expect(screen.getByText("manuale.csv")).toBeInTheDocument();
    expect(screen.getByText("— · anno —")).toBeInTheDocument();

    // Ordinamento: errori > anomalie aperte > volume.
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getByText(/^Distretto /).textContent)).toEqual(["Distretto 8", "Distretto 11", "Distretto 3"]);
    expect(within(rows[0]).getByText("4").className).toContain("bg-rose-50");
    expect(within(rows[0]).getByText(/2500\s€/)).toBeInTheDocument();
    expect(within(rows[1]).getByText("7").className).toContain("bg-amber-50");
    expect(within(rows[2]).getByText("0").className).toContain("bg-emerald-50");
    expect(within(rows[2]).getByText("—")).toBeInTheDocument();

    // Apertura modale con descrizione del distretto.
    fireEvent.click(rows[0]);
    const dialog = screen.getByRole("dialog", { name: "Distretto 8" });
    expect(within(dialog).getByTestId("modal-href")).toHaveTextContent("/catasto/distretti/d-error");
    expect(within(dialog).getByTestId("modal-description")).toHaveTextContent("Terralba");
    fireEvent.click(within(dialog).getByRole("button", { name: "Chiudi modale" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Distretto senza nome: descrizione di fallback.
    fireEvent.click(rows[2]);
    expect(screen.getByRole("dialog", { name: "Distretto 3" })).toBeInTheDocument();
    expect(screen.getByTestId("modal-description")).toHaveTextContent("Dettaglio distretto aperto dalla dashboard Catasto.");
  });

  test("descrive le tipologie di anomalia rimanenti e il fallback generico", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({
        anomalie: {
          aperte: 3,
          error: 0,
          warning: 3,
          info: 0,
          by_tipo: [
            { key: "VAL-06-imponibile", label: "f", count: 1 },
            { key: "VAL-07-importi", label: "g", count: 1 },
            { key: "ALTRO", label: "h", count: 1 },
          ],
        },
      }),
    );

    render(<CatastoDashboardPage />);

    await waitFor(() => expect(screen.getByText("VAL-07-importi")).toBeInTheDocument());
    expect(
      screen.getByText("L'importo imponibile non torna con il calcolo basato su superficie irrigabile e indice spese fisse."),
    ).toBeInTheDocument();
    expect(screen.getByText("Gli importi del ruolo non coincidono con i calcoli attesi.")).toBeInTheDocument();
    expect(screen.getByText("Anomalia dati da verificare nel workflow Catasto.")).toBeInTheDocument();
    // Solo warning: card anomalie in tono warning, stato operativo.
    expect(getStatCard("Anomalie aperte").className).toContain("bg-amber-50");
    expect(statusBadge()).toHaveTextContent("Operativo");
  });

  test("con import in corso mostra lo stato warning", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({
        imports: {
          latest_import: null,
          latest_completed: null,
          processing_batch: 1,
          failed_batch: 0,
          completed_batch: 0,
          latest_imported_anno: 2024,
        },
      }),
    );

    render(<CatastoDashboardPage />);

    await waitFor(() => expect(statusBadge()).toHaveTextContent("Import in corso"));
    expect(statusBadge().className).toContain("bg-amber-100");
    expect(getStatCard("In corso").className).toContain("bg-amber-50");
  });

  test("con anomalie error ma nessun batch fallito lo stato è da verificare", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({ anomalie: { aperte: 1, error: 1, warning: 0, info: 0, by_tipo: [] } }),
    );

    render(<CatastoDashboardPage />);

    await waitFor(() => expect(statusBadge()).toHaveTextContent("Da verificare"));
  });

  test("senza import completati e senza problemi lo stato resta in attesa dati", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({
        anno: null,
        imports: {
          latest_import: null,
          latest_completed: null,
          processing_batch: 0,
          failed_batch: 0,
          completed_batch: 0,
          latest_imported_anno: null,
        },
      }),
    );

    render(<CatastoDashboardPage />);

    await waitFor(() => expect(mocks.catastoGetDashboardSummary).toHaveBeenCalled());
    await waitFor(() => expect(within(getStatCard("Particelle correnti")).getByText("12.000")).toBeInTheDocument());
    expect(statusBadge()).toHaveTextContent("In attesa dati");
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(within(getStatCard("Particelle a ruolo")).getByText("Anno — · 3000 particelle")).toBeInTheDocument();
  });

  test("il cambio anno ricarica il riepilogo e 'Ultimo caricato' torna all'anno di default", async () => {
    const current = new Date().getFullYear();
    mocks.catastoGetDashboardSummary.mockImplementation(async (_token: string, params?: { anno?: number }) =>
      buildSummary({ anno: params?.anno ?? 2025 }),
    );

    render(<CatastoDashboardPage />);

    const select = screen.getByRole("combobox");
    await waitFor(() => expect(select).toHaveValue("2025"));

    fireEvent.change(select, { target: { value: String(current - 1) } });
    await waitFor(() => expect(mocks.catastoGetDashboardSummary).toHaveBeenLastCalledWith("token", { anno: current - 1 }));
    await waitFor(() => expect(select).toHaveValue(String(current - 1)));

    fireEvent.change(select, { target: { value: "" } });
    await waitFor(() => expect(mocks.catastoGetDashboardSummary).toHaveBeenLastCalledWith("token", { anno: undefined }));
    await waitFor(() => expect(select).toHaveValue("2025"));
    expect(mocks.catastoGetDashboardSummary).toHaveBeenCalledTimes(3);
  });

  test("mostra il banner di errore con il messaggio del backend", async () => {
    mocks.catastoGetDashboardSummary.mockRejectedValue(new Error("Servizio non disponibile"));

    render(<CatastoDashboardPage />);

    expect(await screen.findByText("Errore caricamento")).toBeInTheDocument();
    expect(screen.getByText("Servizio non disponibile")).toBeInTheDocument();
    expect(statusBadge()).toHaveTextContent("In attesa dati");
    expect(within(getStatCard("Particelle correnti")).getByText("0")).toBeInTheDocument();
    expect(screen.getByText("Nessuna anomalia aperta per l'anno selezionato.")).toBeInTheDocument();
  });

  test("usa un messaggio di fallback se l'errore non è un Error", async () => {
    mocks.catastoGetDashboardSummary.mockRejectedValue("boom");

    render(<CatastoDashboardPage />);

    expect(await screen.findByText("Errore caricamento dashboard Catasto")).toBeInTheDocument();
  });

  test("un ricaricamento riuscito dopo un errore rimuove il banner", async () => {
    const current = new Date().getFullYear();
    mocks.catastoGetDashboardSummary.mockRejectedValueOnce(new Error("Timeout")).mockResolvedValueOnce(buildSummary({ anno: current }));

    render(<CatastoDashboardPage />);

    expect(await screen.findByText("Timeout")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: String(current) } });
    await waitFor(() => expect(screen.queryByText("Errore caricamento")).not.toBeInTheDocument());
    expect(within(getStatCard("Particelle correnti")).getByText("12.000")).toBeInTheDocument();
  });

  test("segnala il disallineamento AdE con banner e popup chiudibile", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({
        ade_alignment: {
          checked: true,
          has_disallineamenti: true,
          staged_particelle: 15_000,
          nuove_in_ade: 1_234,
          geometrie_variate: 56,
          mancanti_in_ade: 0,
          latest_fetched_at: "2025-03-12T09:05:00",
          message: "Disallineato",
        },
      }),
    );

    render(<CatastoDashboardPage />);

    expect(await screen.findByText("Disallineamento particelle AdE")).toBeInTheDocument();
    const expectedDateTime = new Date("2025-03-12T09:05:00").toLocaleString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    expect(
      screen.getByText((_, node) =>
        node?.tagName !== "BODY" &&
        Boolean(node?.textContent?.startsWith("Sono presenti differenze")) &&
        Boolean(node?.textContent?.includes(`1234 nuove in AdE e 56 geometrie variate. Ultimo controllo: ${expectedDateTime}.`)) &&
        !Array.from(node?.children ?? []).some((child) => child.textContent?.startsWith("Sono presenti differenze")),
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("Particelle AdE non allineate")).toBeInTheDocument();
    expect(within(getStatCard("Nuove AdE")).getByText("1234")).toBeInTheDocument();
    expect(within(getStatCard("Geometrie")).getByText("56")).toBeInTheDocument();
    expect(within(getStatCard("Staging")).getByText("15.000")).toBeInTheDocument();
    expect(screen.getByText(`Ultimo download AdE: ${expectedDateTime}`)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Apri GIS" })).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Ricordamelo dopo" }));

    expect(screen.queryByText("Particelle AdE non allineate")).not.toBeInTheDocument();
    // Il banner informativo resta visibile anche dopo la chiusura del popup.
    expect(screen.getByText("Disallineamento particelle AdE")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Apri GIS" })).toHaveLength(1);
  });

  test("popup AdE senza data di download mostra il trattino", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({
        ade_alignment: {
          checked: true,
          has_disallineamenti: true,
          staged_particelle: 1,
          nuove_in_ade: 1,
          geometrie_variate: 0,
          mancanti_in_ade: 0,
          latest_fetched_at: null,
          message: "",
        },
      }),
    );

    render(<CatastoDashboardPage />);

    expect(await screen.findByText("Ultimo download AdE: —")).toBeInTheDocument();
  });

  test("mostra al massimo 10 distretti", async () => {
    mocks.catastoGetDashboardSummary.mockResolvedValue(
      buildSummary({
        distretti: Array.from({ length: 12 }, (_, index) =>
          buildDistretto({ distretto_id: `d-${index}`, num_distretto: String(index + 1), totale_particelle: index }),
        ),
      }),
    );

    render(<CatastoDashboardPage />);

    await waitFor(() => expect(screen.getByText("Distretto 12")).toBeInTheDocument());
    expect(screen.getAllByRole("row")).toHaveLength(11);
    expect(screen.queryByText("Distretto 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Distretto 2")).not.toBeInTheDocument();
  });
});
