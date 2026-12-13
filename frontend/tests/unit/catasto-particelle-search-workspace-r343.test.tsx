import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ParticelleSearchWorkspace } from "@/components/catasto/particelle-search-workspace";
import type { CatAnagraficaMatch, CatParticella } from "@/types/catasto";

const apiMocks = vi.hoisted(() => ({ catastoListParticelle: vi.fn() }));
const authMocks = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));

vi.mock("@/lib/api/catasto", () => apiMocks);
vi.mock("@/lib/auth", () => authMocks);
vi.mock("@/components/catasto/anagrafica/ParticellaDetailDialog", () => ({
  ParticellaDetailDialog: ({
    open,
    match,
    onClose,
  }: {
    open: boolean;
    match: CatAnagraficaMatch | null;
    onClose: () => void;
  }) => (
    <div data-testid="detail-dialog" data-open={String(open)}>
      {match ? <pre data-testid="detail-match">{JSON.stringify(match)}</pre> : null}
      <button type="button" onClick={onClose}>
        Chiudi dettaglio
      </button>
    </div>
  ),
}));

function particella(overrides: Partial<CatParticella> = {}): CatParticella {
  return {
    comune_id: "c1",
    id: "p1",
    national_code: null,
    cod_comune_capacitas: 165,
    codice_catastale: "G286",
    nome_comune: "Palmas Arborea",
    sezione_catastale: null,
    foglio: "5",
    particella: "120",
    subalterno: null,
    cfm: null,
    superficie_mq: "25000",
    superficie_grafica_mq: "12345",
    num_distretto: "08",
    nome_distretto: "Distretto 8",
    source_type: "capacitas",
    capacitas_last_sync_at: null,
    capacitas_last_sync_status: null,
    capacitas_last_sync_error: null,
    capacitas_last_sync_job_id: null,
    valid_from: "2026-01-01",
    valid_to: null,
    is_current: true,
    suppressed: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ha_anagrafica: true,
    utenza_cf: "RSSMRA80A01H501T",
    utenza_denominazione: "Rossi Mario",
    indice_key: null,
    indice_label: null,
    indice_hectares_reference: null,
    indice_irriguo_coltura: null,
    indice_irriguo_gruppo_coltura: null,
    indice_irriguo_anno_riferimento: null,
    swapped_capacitas: null,
    ...overrides,
  };
}

function lastCallFilters(): Record<string, unknown> {
  const calls = apiMocks.catastoListParticelle.mock.calls;
  return calls[calls.length - 1][1] as Record<string, unknown>;
}

async function waitForIdle(count: number): Promise<void> {
  await waitFor(() => expect(screen.getByText(`${count} righe (max 200)`)).toBeInTheDocument());
}

function anagraficaToggle(): HTMLInputElement {
  return screen.getByLabelText("Visualizza solo particelle con anagrafica") as HTMLInputElement;
}

function ruoloToggle(): HTMLInputElement {
  return screen.getByLabelText("Visualizza solo particelle a ruolo") as HTMLInputElement;
}

function toggleBadge(input: HTMLInputElement): HTMLElement {
  const label = input.closest("label") as HTMLElement;
  return within(label).getByText(/^(Attivo|Off)$/);
}

const writeText = vi.fn();

beforeEach(() => {
  apiMocks.catastoListParticelle.mockReset();
  authMocks.getStoredAccessToken.mockReset();
  authMocks.getStoredAccessToken.mockReturnValue("token");
  writeText.mockReset();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ParticelleSearchWorkspace", () => {
  test("skips loading without a token and shows the anagrafica empty state", () => {
    authMocks.getStoredAccessToken.mockReturnValue(null);
    render(<ParticelleSearchWorkspace />);

    expect(apiMocks.catastoListParticelle).not.toHaveBeenCalled();
    expect(screen.getByText("0 righe (max 200)")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Non ci sono particelle con anagrafica per i filtri correnti. Disattiva il filtro se vuoi vedere anche le particelle senza anagrafica collegata.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("I filtri attuali sono applicati su particelle correnti (`is_current=true`).")).toBeInTheDocument();
    expect(screen.getByTestId("detail-dialog")).toHaveAttribute("data-open", "false");
    expect(screen.queryByTestId("detail-match")).not.toBeInTheDocument();
  });

  test("loads with default filters, shows loading state, then renders rows", async () => {
    let resolveLoad!: (value: CatParticella[]) => void;
    apiMocks.catastoListParticelle.mockReturnValueOnce(new Promise((resolve) => (resolveLoad = resolve)));
    render(<ParticelleSearchWorkspace />);

    expect(apiMocks.catastoListParticelle).toHaveBeenCalledWith("token", {
      comune: undefined,
      codiceCatastale: undefined,
      nomeComune: undefined,
      foglio: undefined,
      particella: undefined,
      distretto: undefined,
      cf: undefined,
      search: undefined,
      soloConAnagrafica: true,
      soloARuolo: false,
      limit: 200,
    });
    expect(screen.getByRole("button", { name: "Ricerca…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();
    expect(screen.getAllByText("Caricamento…")).toHaveLength(2);
    expect(toggleBadge(anagraficaToggle())).toHaveTextContent("Attivo");
    expect(toggleBadge(anagraficaToggle())).toHaveClass("bg-[#1D4E35]");
    expect(toggleBadge(ruoloToggle())).toHaveTextContent("Off");
    expect(toggleBadge(ruoloToggle())).toHaveClass("ring-gray-200");

    await act(async () => {
      resolveLoad([particella()]);
    });
    await waitForIdle(1);

    expect(screen.getByRole("button", { name: "Applica filtri" })).toBeEnabled();
    expect(screen.getByText("Palmas Arborea")).toBeInTheDocument();
    expect(screen.getByText("Codice Capacitas 165")).toBeInTheDocument();
    expect(screen.getByText("Fg.5 Part.120")).toBeInTheDocument();
    expect(screen.getByText("08")).toBeInTheDocument();
    expect(screen.getByText("2,50 ha")).toBeInTheDocument();
    expect(screen.getByText("1,23 ha")).toBeInTheDocument();
    expect(screen.getByText("RSSMRA80A01H501T")).toBeInTheDocument();
    expect(screen.getByText("Rossi Mario")).toBeInTheDocument();
  });

  test("renders fallbacks for missing values and rows without anagrafica", async () => {
    apiMocks.catastoListParticelle.mockResolvedValueOnce([
      particella({
        id: "p2",
        nome_comune: null,
        subalterno: "3",
        num_distretto: null,
        superficie_mq: null,
        superficie_grafica_mq: null,
        utenza_cf: null,
        utenza_denominazione: null,
      }),
      particella({
        id: "p3",
        foglio: "7",
        ha_anagrafica: false,
        utenza_cf: null,
        superficie_mq: 50000 as unknown as string,
        superficie_grafica_mq: "abc",
      }),
      particella({ id: "p4", foglio: "9", ha_anagrafica: false, utenza_cf: "00588230953" }),
    ]);
    render(<ParticelleSearchWorkspace />);
    await waitForIdle(3);

    expect(screen.getByText("Fg.5 Part.120 Sub.3")).toBeInTheDocument();
    expect(screen.getAllByText("165")).toHaveLength(1);
    expect(screen.getByText("5,00 ha")).toBeInTheDocument();
    expect(screen.getByText("0,00 ha")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(5);
    expect(screen.getByText("00588230953")).toHaveClass("text-[#9f1239]");
    expect(screen.getAllByText("Senza anagrafica")).toHaveLength(3);
    expect(screen.getAllByText("Particella trovata, ma senza anagrafica collegata.")).toHaveLength(2);
  });

  test("parses comune and CF filters and keeps the distretto value unchanged on submit", async () => {
    apiMocks.catastoListParticelle.mockResolvedValue([]);
    render(<ParticelleSearchWorkspace />);
    await waitForIdle(0);

    const cases: Array<[string, string, Record<string, unknown>]> = [
      ["165", "RSSMRA80A01H501T", { comune: 165, cf: "RSSMRA80A01H501T" }],
      ["g286", "rssmra80a01h501t", { codiceCatastale: "G286", cf: "RSSMRA80A01H501T" }],
      [" Palmas Arborea ", "00588230953", { nomeComune: "Palmas Arborea", cf: "00588230953" }],
      ["   ", " Rossi ", { search: "Rossi" }],
    ];
    fireEvent.change(screen.getByPlaceholderText("Es. 5"), { target: { value: "5" } });
    fireEvent.change(screen.getByPlaceholderText("Es. 120"), { target: { value: "120" } });
    fireEvent.change(screen.getByPlaceholderText("Es. 10"), { target: { value: "08" } });
    for (const [comune, cfIntestatario, expected] of cases) {
      fireEvent.change(
        screen.getByPlaceholderText("Nome (es. Palmas Arborea), cod. Capacitas (es. 165) o Belfiore (es. G286)"),
        { target: { value: comune } },
      );
      fireEvent.change(
        screen.getByPlaceholderText("CF/P.IVA (es. RSSMRA80A01H501T o 00588230953) o nome (es. Rossi)"),
        { target: { value: cfIntestatario } },
      );
      fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
      await waitForIdle(0);
      expect(lastCallFilters()).toEqual({
        comune: undefined,
        codiceCatastale: undefined,
        nomeComune: undefined,
        cf: undefined,
        search: undefined,
        ...expected,
        foglio: "5",
        particella: "120",
        distretto: "08",
        soloConAnagrafica: true,
        soloARuolo: false,
        limit: 200,
      });
    }
  });

  test("toggles apply immediately and update empty-state descriptions; reset restores defaults", async () => {
    apiMocks.catastoListParticelle.mockResolvedValue([]);
    render(<ParticelleSearchWorkspace />);
    await waitForIdle(0);
    expect(within(anagraficaToggle().closest("label") as HTMLElement).getByText("Solo particelle con anagrafica")).toBeInTheDocument();
    expect(
      screen.getByText(
        "All'apertura mostra solo le particelle che hanno anagrafica. Se cerchi una particella specifica, la vedi comunque anche se manca l'anagrafica.",
      ),
    ).toBeInTheDocument();
    expect(within(ruoloToggle().closest("label") as HTMLElement).getByText("Solo particelle a ruolo")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Mostra solo le particelle collegate al ruolo consortile. Se per i filtri attivi non esistono righe nell'anno piu recente, usa automaticamente l'anno precedente.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(ruoloToggle());
    await waitForIdle(0);
    expect(lastCallFilters()).toMatchObject({ soloConAnagrafica: true, soloARuolo: true });
    expect(ruoloToggle()).toBeChecked();
    expect(toggleBadge(ruoloToggle())).toHaveTextContent("Attivo");
    expect(
      screen.getByText(
        "Non ci sono particelle collegate al ruolo per i filtri correnti. Se il risultato resta vuoto anche senza altri filtri, verifica che l'archivio Ruolo sia stato importato e collegato al Catasto.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(ruoloToggle());
    await waitForIdle(0);
    fireEvent.click(anagraficaToggle());
    await waitForIdle(0);
    expect(lastCallFilters()).toMatchObject({ soloConAnagrafica: false, soloARuolo: false });
    expect(anagraficaToggle()).not.toBeChecked();
    expect(toggleBadge(anagraficaToggle())).toHaveTextContent("Off");
    expect(screen.getByText("Non ci sono particelle che corrispondono ai filtri correnti.")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Es. 10"), { target: { value: "08" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitForIdle(0);
    expect(lastCallFilters()).toMatchObject({ distretto: undefined, soloConAnagrafica: true, soloARuolo: false });
    expect(screen.getByPlaceholderText("Es. 10")).toHaveValue("");
    expect(anagraficaToggle()).toBeChecked();
  });

  test("ruolo-only mode hides the ruolo toggle and resets to ruolo filters", async () => {
    apiMocks.catastoListParticelle.mockResolvedValue([]);
    render(<ParticelleSearchWorkspace mode="ruolo-only" />);
    await waitForIdle(0);

    expect(lastCallFilters()).toMatchObject({ soloConAnagrafica: false, soloARuolo: true });
    expect(screen.queryByLabelText("Visualizza solo particelle a ruolo")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "La ricerca e limitata alle particelle correnti collegate al ruolo consortile (`is_current=true`, `solo_a_ruolo=true`).",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Non ci sono particelle a ruolo per i filtri correnti. Se il risultato resta vuoto anche senza altri filtri, verifica che l'archivio Ruolo sia stato importato e collegato al Catasto.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(anagraficaToggle());
    await waitForIdle(0);
    expect(lastCallFilters()).toMatchObject({ soloConAnagrafica: true, soloARuolo: true });

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitForIdle(0);
    expect(lastCallFilters()).toMatchObject({ soloConAnagrafica: false, soloARuolo: true });
  });

  test("shows API errors, with a fallback for non-Error rejections, and clears them on success", async () => {
    apiMocks.catastoListParticelle
      .mockRejectedValueOnce(new Error("Backend non raggiungibile"))
      .mockRejectedValueOnce("boom")
      .mockResolvedValueOnce([]);
    render(<ParticelleSearchWorkspace />);
    await waitForIdle(0);
    expect(screen.getByText("Errore caricamento")).toBeInTheDocument();
    expect(screen.getByText("Backend non raggiungibile")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
    await waitForIdle(0);
    expect(screen.getByText("Errore caricamento particelle")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Applica filtri" }));
    await waitForIdle(0);
    expect(screen.queryByText("Errore caricamento")).not.toBeInTheDocument();
  });

  test("copies references, highlights the copied row and resets the highlight after the timeout", async () => {
    const timeoutCallbacks: Array<() => void> = [];
    const realSetTimeout = window.setTimeout.bind(window);
    vi.spyOn(window, "setTimeout").mockImplementation(((handler: () => void, delay?: number) => {
      if (delay === 2000) {
        timeoutCallbacks.push(handler);
        return 0;
      }
      return realSetTimeout(handler, delay);
    }) as typeof window.setTimeout);
    writeText.mockResolvedValue(undefined);
    apiMocks.catastoListParticelle.mockResolvedValueOnce([
      particella({ id: "p1", subalterno: "2" }),
      particella({ id: "p2", foglio: "6", nome_comune: null }),
      particella({
        id: "p3",
        foglio: null as unknown as string,
        particella: null as unknown as string,
        nome_comune: null,
        codice_catastale: null,
        cod_comune_capacitas: null as unknown as number,
      }),
    ]);
    render(<ParticelleSearchWorkspace />);
    await waitForIdle(3);

    const copyButtons = screen.getAllByRole("button", { name: "Copia" });
    await act(async () => {
      fireEvent.click(copyButtons[0]);
    });
    expect(writeText).toHaveBeenLastCalledWith("Palmas Arborea - Foglio 5 - Particella 120 - Sub 2");
    expect(screen.getAllByRole("button", { name: "Copia" })[0]).toHaveClass("bg-[#1D4E35]");
    expect(screen.getByTestId("detail-dialog")).toHaveAttribute("data-open", "false");

    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Copia" })[1]);
    });
    expect(writeText).toHaveBeenLastCalledWith("G286 - Foglio 6 - Particella 120");
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Copia" })[2]);
    });
    expect(writeText).toHaveBeenLastCalledWith("Foglio — - Particella —");

    act(() => timeoutCallbacks[0]());
    expect(screen.getAllByRole("button", { name: "Copia" })[2]).toHaveClass("bg-[#1D4E35]");
    act(() => timeoutCallbacks[2]());
    expect(screen.getAllByRole("button", { name: "Copia" })[2]).not.toHaveClass("bg-[#1D4E35]");
  });

  test("reports clipboard failures", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    apiMocks.catastoListParticelle.mockResolvedValueOnce([particella()]);
    render(<ParticelleSearchWorkspace />);
    await waitForIdle(1);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copia" }));
    });
    expect(screen.getByText("Copia negli appunti non riuscita.")).toBeInTheDocument();
  });

  test("opens and closes the detail dialog with the mapped particella", async () => {
    apiMocks.catastoListParticelle.mockResolvedValueOnce([particella({ subalterno: "4" })]);
    render(<ParticelleSearchWorkspace />);
    await waitForIdle(1);

    fireEvent.click(screen.getByText("Palmas Arborea"));
    expect(screen.getByTestId("detail-dialog")).toHaveAttribute("data-open", "true");
    expect(JSON.parse(screen.getByTestId("detail-match").textContent ?? "{}")).toEqual({
      particella_id: "p1",
      unit_id: null,
      comune_id: "c1",
      comune: "Palmas Arborea",
      cod_comune_capacitas: 165,
      codice_catastale: "G286",
      foglio: "5",
      particella: "120",
      subalterno: "4",
      num_distretto: "08",
      nome_distretto: "Distretto 8",
      superficie_mq: "25000",
      superficie_grafica_mq: "12345",
      presente_in_catasto_consorzio: false,
      utenza_latest: null,
      cert_com: null,
      cert_pvc: null,
      cert_fra: null,
      cert_ccs: null,
      stato_ruolo: null,
      stato_cnc: null,
      intestatari: [],
      anomalie_count: 0,
      anomalie_top: [],
      note: null,
    });

    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio" }));
    expect(screen.getByTestId("detail-dialog")).toHaveAttribute("data-open", "false");
  });
});
