import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CalcoloPage from "@/app/ruolo/calcolo-gaia/page";
import ScostamentiPage from "@/app/ruolo/controlli-capacitas/page";

const mocks = vi.hoisted(() => ({
  token: vi.fn(), stats: vi.fn(), calculation: vi.fn(), check: vi.fn(), comuni: vi.fn(), detail: vi.fn(),
  avvisi: vi.fn(), subjects: vi.fn(), notices: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));
vi.mock("@/lib/api", () => ({ searchUtenzeSubjects: mocks.subjects, getUtenzeSubjectPaymentNotices: mocks.notices }));
vi.mock("@/lib/ruolo-api", () => ({
  getRuoloStats: mocks.stats, getRuoloGaiaCalculation: mocks.calculation, getRuoloCapacitasCheck: mocks.check,
  getRuoloCapacitasCheckComuni: mocks.comuni, getRuoloCapacitasCalculationDetail: mocks.detail, listAvvisi: mocks.avvisi,
  buildRuoloGaiaCalculationExportUrl: (anno: number) => `/calcolo.csv?anno=${anno}`,
  buildRuoloCapacitasCheckExportUrl: (anno: number) => `/scostamenti.csv?anno=${anno}`,
  formatRuoloCapacitasCheckStatus: (status: string) => status,
  getRuoloCapacitasCheckStatusBadgeClassName: () => "",
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title, requiredSection, topbarActions }: {
    children: ReactNode; title: string; requiredSection: string; topbarActions?: ReactNode;
  }) => <main data-section={requiredSection}><h1>{title}</h1>{topbarActions}{children}</main>,
}));
vi.mock("@/components/ruolo/capacitas-calculation-modal", () => ({
  RuoloCapacitasCalculationModal: ({ open, item, detail, loading, error, onClose }: {
    open: boolean; item: { tax_code: string } | null; detail: unknown; loading: boolean; error: string | null; onClose: () => void;
  }) => open ? (
    <div role="dialog" aria-label="Calcolo">
      {item?.tax_code} {loading ? "attesa" : error ?? (detail ? "dettaglio pronto" : "")}
      <button onClick={onClose}>Chiudi calcolo</button>
    </div>
  ) : null,
}));

const CF = "RSSMRA80A01H501Z";
const amounts = {
  ruolo_0648: 1, gaia_0648: 1, excel_0648: 1, delta_0648: 0, delta_gaia_excel_0648: 0,
  ruolo_0985: 1, gaia_0985: 1, excel_0985: 1, delta_0985: 0, delta_gaia_excel_0985: 0,
  ruolo_totale_confrontabile: 2, gaia_totale_confrontabile: 2, excel_totale_confrontabile: 2,
  delta_totale_confrontabile: 0, delta_gaia_excel_totale_confrontabile: 0,
};

function position(tax_code: string, overrides: Record<string, unknown> = {}) {
  return {
    ...amounts, tax_code, ruolo_display_name: null, capacitas_display_name: null, status: "amount_mismatch",
    diagnosis: "problema_ruolo", anomalous_rows_count: 0, clean_rows_count: 1, anomaly_gap_share: 0, anomaly_driven_case: false,
    ...overrides,
  };
}

function calculated(tax_code: string, overrides: Record<string, unknown> = {}) {
  return {
    ...position(tax_code), display_name: null, rows_count: 1, comuni_count: 1, total_sup_irrigabile_mq: 10,
    gaia_total: 2, excel_total: 2, gap_excel_gaia_total: 0, delta_ruolo_gaia_totale: 0, ...overrides,
  };
}

const calculationSummary = {
  positions: 3, anomalous_positions: 1, anomaly_driven_positions: 0, positions_missing_tax_code: 0, mismatch_positions: 0,
  total_sup_irrigabile_mq: 10, gaia_totale_confrontabile: 2, ruolo_totale_confrontabile: 2, excel_totale_confrontabile: 2,
  gap_excel_gaia_totale: 0, delta_ruolo_gaia_totale: 0,
};
const checkSummary = {
  ...amounts, ruolo_positions: 3, capacitas_positions: 3, matched_positions: 3, only_in_ruolo: 0, only_in_capacitas: 0,
  ruolo_positions_missing_tax_code: 0, capacitas_positions_missing_tax_code: 0, mismatch_positions: 0,
  delta_totale_0648: 0, delta_totale_0985: 0, ruolo_totale_0668: 0,
  diagnosis_ruolo_count: 0, diagnosis_gaia_count: 0, diagnosis_excel_count: 0,
};

function years(...values: number[]) {
  return { items: values.map((anno_tributario) => ({ anno_tributario })) };
}

function visit(search: string) {
  window.history.replaceState(null, "", `/ruolo/calcolo-gaia${search}`);
}

function click(name: string) {
  fireEvent.click(screen.getAllByRole("button", { name })[0]);
}

beforeEach(() => {
  vi.resetAllMocks();
  visit("");
  mocks.token.mockReturnValue("token");
  mocks.stats.mockResolvedValue(years(2024, 2025));
  mocks.calculation.mockResolvedValue({ summary: calculationSummary, items: [calculated(CF)] });
  mocks.check.mockResolvedValue({ summary: checkSummary, items: [position(CF)] });
  mocks.comuni.mockResolvedValue({ items: [] });
  mocks.detail.mockResolvedValue({ rows: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
  visit("");
});

describe.each([
  ["Calcolo per soggetto", CalcoloPage, "/calcolo.csv", "ruolo.stats", () => mocks.calculation],
  ["Scostamenti da verificare", ScostamentiPage, "/scostamenti.csv", "ruolo.dashboard", () => mocks.check],
] as const)("sezione unica, scheda %s", (label, Page, csv, section, loader) => {
  test("shares title, guide, tabs and year", async () => {
    render(<Page />);
    expect(await screen.findByText(CF, { selector: ".text-xs" })).toBeVisible();

    expect(screen.getByRole("main")).toHaveAttribute("data-section", section);
    expect(screen.getByRole("heading", { name: "Calcolo e scostamenti" })).toBeVisible();
    expect(screen.getByText("Come leggere il confronto")).toBeVisible();
    const tabs = within(screen.getByRole("navigation", { name: "Sezioni calcolo e scostamenti" }));
    expect(tabs.getByRole("link", { current: "page" })).toHaveTextContent(label);
    expect(tabs.getByRole("link", { name: "Calcolo per soggetto" })).toHaveAttribute("href", "/ruolo/calcolo-gaia?anno=2025");
    expect(screen.getByRole("link", { name: "Esporta CSV" })).toHaveAttribute("href", `${csv}?anno=2025&token=token`);

    fireEvent.change(screen.getByLabelText("Anno tributario"), { target: { value: "2024" } });
    await waitFor(() => expect(loader().mock.lastCall?.[1]).toBe(2024));
    expect(tabs.getByRole("link", { name: "Scostamenti da verificare" })).toHaveAttribute("href", "/ruolo/controlli-capacitas?anno=2024");
    await screen.findByText(CF, { selector: ".text-xs" });
  });

  test.each([["?anno=2024", 2024], ["?anno=1999", 2025]])("opens %s on %i", async (search, anno) => {
    visit(search);
    render(<Page />);
    await waitFor(() => expect(loader()).toHaveBeenCalled());
    expect(loader().mock.calls.map((call) => call[1])).toEqual([anno]);
    await screen.findByText(CF, { selector: ".text-xs" });
  });

  test("opens and closes the calculation detail, with its errors", async () => {
    render(<Page />);
    await screen.findByText(CF, { selector: ".text-xs" });
    click("Apri calcolo");
    expect(await screen.findByText(/dettaglio pronto/)).toBeVisible();
    click("Chiudi calcolo");
    expect(screen.queryByRole("dialog")).toBeNull();

    mocks.detail.mockRejectedValueOnce(new Error("dettaglio rotto")).mockRejectedValueOnce("ko");
    click("Apri calcolo");
    expect(await screen.findByText(/dettaglio rotto/)).toBeVisible();
    click("Apri calcolo");
    expect(await screen.findByText(/Errore caricamento dettaglio calcolo/)).toBeVisible();
  });

  test("ignores the detail request once the year is cleared", async () => {
    render(<Page />);
    await screen.findByText(CF, { selector: ".text-xs" });
    fireEvent.change(screen.getByLabelText("Anno tributario"), { target: { value: "" } });
    await waitFor(() => expect(screen.queryByRole("link", { name: "Esporta CSV" })).toBeNull());
    for (const button of screen.queryAllByRole("button", { name: "Apri calcolo" })) fireEvent.click(button);
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  test.each([[new Error("servizio fermo"), /servizio fermo/], ["ko", /Errore/]])("reports loading failures: %s", async (failure, message) => {
    loader().mockRejectedValue(failure);
    const { unmount } = render(<Page />);
    expect(await screen.findByText(message)).toBeVisible();
    unmount();

    mocks.stats.mockRejectedValue(failure);
    render(<Page />);
    await waitFor(() => expect(mocks.stats).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/^Caricamento/)).toBeNull());
    expect(screen.getByText(message)).toBeVisible();
  });

  test("handles no years and no session", async () => {
    mocks.stats.mockResolvedValue(years());
    const { unmount } = render(<Page />);
    expect((await screen.findAllByText(/^Nessuna annualita/))[0]).toBeVisible();
    expect(loader()).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Calcolo per soggetto" })).toHaveAttribute("href", "/ruolo/calcolo-gaia");
    unmount();

    mocks.stats.mockClear();
    mocks.token.mockReturnValue(null);
    render(<Page />);
    expect(mocks.stats).not.toHaveBeenCalled();
  });
});

describe("calcolo per soggetto", () => {
  test("filters by tax code and anomalies", async () => {
    mocks.calculation.mockResolvedValue({
      summary: { ...calculationSummary, anomaly_driven_positions: 1, gap_excel_gaia_totale: 1, delta_ruolo_gaia_totale: 1 },
      items: [
        calculated(CF, { display_name: "ROSSI MARIO", anomaly_driven_case: true, anomalous_rows_count: 2, anomaly_gap_share: 98 }),
        calculated("B", { anomalous_rows_count: 3, anomaly_gap_share: 12.5 }),
      ],
    });
    render(<CalcoloPage />);
    expect(await screen.findByText("2 righe anomale spiegano il 98% del gap.")).toBeVisible();
    expect(screen.getByText("3 righe anomale, copertura gap 12,5%.")).toBeVisible();

    mocks.calculation.mockResolvedValue({ summary: calculationSummary, items: [] });
    fireEvent.change(screen.getByLabelText("CF / P.IVA"), { target: { value: ` ${CF} ` } });
    expect(await screen.findByText(/Non risultano posizioni calcolabili/)).toBeVisible();
    fireEvent.click(screen.getByLabelText("Solo guidati da anomalie"));
    expect(await screen.findByText(/Nessuna posizione guidata da anomalie/)).toBeVisible();
    expect(mocks.calculation).toHaveBeenLastCalledWith("token", 2025, { limit: 200, taxCode: CF, anomalousOnly: true });
  });
});

describe("scostamenti da verificare", () => {
  async function open(...items: ReturnType<typeof position>[]) {
    if (items.length) mocks.check.mockResolvedValue({ summary: checkSummary, items });
    render(<ScostamentiPage />);
    await screen.findByText("Mismatch per CF/P.IVA");
  }

  /** Gli errori sostituiscono la tabella: ogni caso riparte da una pagina nuova. */
  async function expectFailure(button: string, message: string | RegExp) {
    const { unmount } = render(<ScostamentiPage />);
    await screen.findByText("Mismatch per CF/P.IVA");
    click(button);
    expect(await screen.findByText(message)).toBeVisible();
    unmount();
  }

  test("filters positions by anomaly and diagnosis", async () => {
    mocks.check.mockResolvedValue({
      summary: {
        ...checkSummary, mismatch_positions: 3, only_in_ruolo: 1, only_in_capacitas: 1,
        delta_totale_0648: 1, delta_totale_0985: 1, delta_gaia_excel_totale_confrontabile: 1,
      },
      items: [
        position("A", { ruolo_display_name: "ALFA", anomaly_driven_case: true, anomalous_rows_count: 2, anomaly_gap_share: 97 }),
        position("B", { capacitas_display_name: "BETA", diagnosis: "problema_ricalcolo_gaia", anomalous_rows_count: 1, anomaly_gap_share: 10 }),
        position("C"),
      ],
    });
    await open();
    expect(screen.getByText("Mostriamo 3 mismatch per chiave fiscale.")).toBeVisible();

    fireEvent.change(screen.getByLabelText("Diagnosi"), { target: { value: "problema_ricalcolo_gaia" } });
    expect(screen.getByText("BETA")).toBeVisible();
    expect(screen.queryByText("ALFA")).toBeNull();
    fireEvent.click(screen.getByLabelText("Solo guidati da anomalie"));
    expect(screen.getByText("Nessun caso guidato da anomalie")).toBeVisible();
  });

  test("opens the notices of a comune", async () => {
    mocks.comuni.mockResolvedValue({ items: [
      { ...amounts, comune_nome: "SAN VERO", source_comuni_ruolo: ["FRAZIONE*SAN VERO"], source_comuni_capacitas: ["San Vero"] },
      { ...amounts, comune_nome: "CABRAS" },
    ] });
    await open();
    expect(screen.getByText("Ruolo: FRAZIONE*SAN VERO")).toBeInTheDocument();
    expect(screen.getByText("Capacitas: San Vero")).toBeInTheDocument();
    click("Apri avvisi");
    expect(screen.getByTitle("Avvisi del comune in verifica")).toHaveAttribute(
      "src", "/ruolo/avvisi?anno=2025&comune=SAN+VERO&focus=mismatch&embedded=1",
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTitle("Avvisi del comune in verifica")).toBeNull();
  });

  test("opens the notice list when a subject has several notices", async () => {
    mocks.avvisi.mockResolvedValue({ items: [{ id: "1" }, { id: "2" }] });
    await open();
    click("Apri avviso");
    expect(await screen.findByTitle("Avvisi collegati allo scostamento")).toBeInTheDocument();
  });

  test("opens the only notice of a subject", async () => {
    mocks.avvisi.mockResolvedValue({ items: [{ id: "1", codice_cnc: "X" }] });
    await open();
    click("Apri avviso");
    expect(await screen.findByTitle("Dettaglio avviso")).toHaveAttribute("src", "/ruolo/avvisi/1?embedded=1");
  });

  test("reports notice lookup failures", async () => {
    mocks.avvisi.mockResolvedValueOnce({ items: [] }).mockRejectedValueOnce(new Error("avvisi fermi")).mockRejectedValueOnce("ko");
    await expectFailure("Apri avviso", `Nessun avviso trovato per ${CF} nell'annualita 2025.`);
    await expectFailure("Apri avviso", "avvisi fermi");
    await expectFailure("Apri avviso", "Errore apertura avviso");
  });

  test.each([
    [{ id: "s1", codice_fiscale: CF.toLowerCase(), display_name: "ROSSI" }, "Scheda GAIA per ROSSI."],
    [{ id: "s1", partita_iva: CF }, `Scheda GAIA per ${CF}.`],
  ])("opens the matching subject", async (subject, description) => {
    mocks.subjects.mockResolvedValue({ items: [subject, { id: "other" }] });
    await open();
    click("Apri soggetto");
    expect(await screen.findByTitle("Dettaglio soggetto")).toHaveAttribute("src", "/utenze/s1?embedded=1");
    expect(screen.getByText(description)).toBeInTheDocument();
  });

  test("reports subject lookup failures", async () => {
    const match = { id: "s1", codice_fiscale: CF };
    mocks.subjects.mockResolvedValueOnce({ items: [match, match] }).mockResolvedValueOnce({ items: [] })
      .mockRejectedValueOnce(new Error("utenze ferme")).mockRejectedValueOnce("ko");
    await expectFailure("Apri soggetto", /Trovati piu soggetti GAIA/);
    await expectFailure("Apri soggetto", `Nessun soggetto GAIA trovato per ${CF}.`);
    await expectFailure("Apri soggetto", "utenze ferme");
    await expectFailure("Apri soggetto", "Errore ricerca soggetto");
  });

  test.each([
    [[{ anno: "2024", detail_url: "https://old" }, { anno: "2025", detail_url: "https://year" }], "https://year"],
    [[{ anno: "2025", detail_url: null }, { anno: "2024", detail_url: "https://old" }], "https://old"],
  ])("opens the Capacitas role, preferring the selected year", async (notices, url) => {
    const openWindow = vi.spyOn(window, "open").mockReturnValue(null);
    mocks.subjects.mockResolvedValue({ items: [{ id: "s1", partita_iva: CF }] });
    mocks.notices.mockResolvedValue(notices);
    await open();
    click("Apri ruolo Capacitas");
    await waitFor(() => expect(openWindow).toHaveBeenCalledWith(url, "_blank", "noopener,noreferrer"));
  });

  test("reports Capacitas role failures", async () => {
    mocks.subjects.mockResolvedValueOnce({ items: [{ id: "x" }] }).mockResolvedValueOnce({ items: [{ id: "s1", codice_fiscale: CF }] })
      .mockRejectedValueOnce(new Error("utenze ferme")).mockRejectedValueOnce("ko");
    mocks.notices.mockResolvedValue([]);
    await expectFailure("Apri ruolo Capacitas", /Impossibile risolvere un soggetto GAIA univoco/);
    await expectFailure("Apri ruolo Capacitas", /Nessun link ruolo Capacitas disponibile/);
    await expectFailure("Apri ruolo Capacitas", "utenze ferme");
    await expectFailure("Apri ruolo Capacitas", "Errore apertura ruolo Capacitas");
  });

  test("offers the alternatives when the subject is missing from the role", async () => {
    await open(position(CF, { status: "only_in_capacitas" }));
    click("Apri avviso");
    expect(screen.getByText("Nessun avviso ruolo in GAIA")).toBeVisible();
    click("Chiudi");
    expect(screen.queryByText("Nessun avviso ruolo in GAIA")).toBeNull();

    click("Apri avviso");
    click("Apri anagrafica Capacitas");
    expect(screen.getByTitle("Anagrafica Capacitas")).toHaveAttribute("src", "/elaborazioni/capacitas?section=storico&embedded=1");
    fireEvent.keyDown(window, { key: "Escape" });

    mocks.subjects.mockResolvedValue({ items: [{ id: "s1", codice_fiscale: CF }] });
    click("Apri avviso");
    click("Apri soggetto GAIA");
    expect(await screen.findByTitle("Dettaglio soggetto")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });

    mocks.notices.mockResolvedValue([]);
    click("Apri avviso");
    click("Apri ruolo Capacitas");
    expect(await screen.findByText(/Nessun link ruolo Capacitas disponibile/)).toBeVisible();
  });
});
