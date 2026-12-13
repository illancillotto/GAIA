import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ParticellaDetailDialog } from "@/components/catasto/anagrafica/ParticellaDetailDialog";
import type {
  CatAnagraficaMatch,
  CatParticellaConsorzio,
  CatParticellaDetail,
  CatUtenzaIrrigua,
  GeoJSONFeature,
} from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  searchAnagraficaSubjects: vi.fn(),
  capacitasGetRptCertificatoLink: vi.fn(),
  catastoGetParticella: vi.fn(),
  catastoGetParticellaConsorzio: vi.fn(),
  catastoGetParticellaGeojson: vi.fn(),
  catastoGetParticellaUtenze: vi.fn(),
  catastoSyncParticellaCapacitas: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));
vi.mock("@/lib/api", () => ({ searchAnagraficaSubjects: mocks.searchAnagraficaSubjects }));
vi.mock("@/lib/api/catasto", () => ({
  capacitasGetRptCertificatoLink: mocks.capacitasGetRptCertificatoLink,
  catastoGetParticella: mocks.catastoGetParticella,
  catastoGetParticellaConsorzio: mocks.catastoGetParticellaConsorzio,
  catastoGetParticellaGeojson: mocks.catastoGetParticellaGeojson,
  catastoGetParticellaUtenze: mocks.catastoGetParticellaUtenze,
  catastoSyncParticellaCapacitas: mocks.catastoSyncParticellaCapacitas,
}));
vi.mock("@/components/catasto/gis/ParticellaGisDialog", () => ({
  ParticellaGisDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? (
      <div data-testid="gis-dialog">
        <button type="button" onClick={onClose}>
          Chiudi GIS
        </button>
      </div>
    ) : null,
}));
vi.mock("@/components/utenze/utenze-subject-quick-view-dialog", () => ({
  UtenzeSubjectQuickViewDialog: ({
    subjectId,
    subjectLabel,
    onClose,
  }: {
    subjectId: string;
    subjectLabel: string | null;
    onClose: () => void;
  }) => (
    <div data-testid="subject-quick-view">
      {subjectId}|{subjectLabel ?? "null"}
      <button type="button" onClick={onClose}>
        Chiudi soggetto
      </button>
    </div>
  ),
}));

function makeMatch(overrides: Partial<CatAnagraficaMatch> = {}): CatAnagraficaMatch {
  return {
    particella_id: "p-1",
    unit_id: null,
    comune_id: null,
    comune: "Arborea",
    cod_comune_capacitas: 165,
    codice_catastale: "A357",
    foglio: "12",
    particella: "34",
    subalterno: "5",
    num_distretto: "8",
    nome_distretto: null,
    superficie_mq: "25000",
    superficie_grafica_mq: "12000",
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
    ...overrides,
  };
}

function makeParticella(overrides: Record<string, unknown> = {}): CatParticellaDetail {
  return {
    fuori_distretto: false,
    capacitas_last_sync_at: null,
    capacitas_last_sync_status: null,
    capacitas_last_sync_error: null,
    superficie_grafica_mq: null,
    indice_irriguo_coltura: null,
    indice_irriguo_finale: null,
    indice_irriguo_importo_stimato: null,
    indice_irriguo_sup_irrigata_ha: null,
    indice_irriguo_base: null,
    indice_irriguo_moltiplicatore: null,
    indice_irriguo_euro_mc: null,
    indice_irriguo_anno_riferimento: null,
    source_type: null,
    ...overrides,
  } as unknown as CatParticellaDetail;
}

function makeUtenza(overrides: Record<string, unknown> = {}): CatUtenzaIrrigua {
  return {
    id: "u-1",
    anno_campagna: 2025,
    cco: null,
    cod_frazione: null,
    codice_fiscale: null,
    subject_id: null,
    subject_display_name: null,
    denominazione: null,
    importo_0648: null,
    importo_0985: null,
    ...overrides,
  } as unknown as CatUtenzaIrrigua;
}

function makeOccupancy(overrides: Record<string, unknown> = {}) {
  return {
    utenza_id: "u-1",
    cco: "000000123",
    com: "165",
    pvc: "095",
    fra: "3",
    ccs: "00012",
    is_current: false,
    valid_from: null,
    updated_at: null,
    ...overrides,
  };
}

function makeUnit(overrides: Record<string, unknown> = {}) {
  return {
    id: "unit-1",
    foglio: "12",
    particella: "34",
    subalterno: null,
    comune_label: null,
    cod_comune_capacitas: null,
    source_comune_resolved_label: null,
    source_comune_label: null,
    source_cod_comune_capacitas: null,
    comune_resolution_mode: null,
    source_codice_catastale: null,
    occupancies: [],
    intestatari_proprietari: [],
    ...overrides,
  };
}

function makeConsorzio(units: unknown[]): CatParticellaConsorzio {
  return { units } as unknown as CatParticellaConsorzio;
}

function geojsonWith(properties: Record<string, unknown> | null): GeoJSONFeature {
  return { type: "Feature", geometry: null, properties } as unknown as GeoJSONFeature;
}

type LoadData = {
  particella?: CatParticellaDetail;
  consorzio?: CatParticellaConsorzio | null;
  utenze?: CatUtenzaIrrigua[];
  geojson?: GeoJSONFeature | null;
};

function mockLoad(data: LoadData = {}) {
  mocks.catastoGetParticella.mockResolvedValue(data.particella ?? makeParticella());
  mocks.catastoGetParticellaConsorzio.mockResolvedValue(data.consorzio === undefined ? makeConsorzio([]) : data.consorzio);
  mocks.catastoGetParticellaUtenze.mockResolvedValue(data.utenze ?? []);
  mocks.catastoGetParticellaGeojson.mockResolvedValue(data.geojson === undefined ? null : data.geojson);
}

function renderDialog(match: CatAnagraficaMatch | null = makeMatch(), open = true) {
  const onClose = vi.fn();
  const view = render(<ParticellaDetailDialog open={open} match={match} onClose={onClose} />);
  return { ...view, onClose };
}

async function renderLoaded(data: LoadData = {}, match: CatAnagraficaMatch = makeMatch()) {
  mockLoad(data);
  const view = renderDialog(match);
  await waitFor(() => expect(mocks.catastoGetParticellaGeojson).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryAllByText("Caricamento…")).toHaveLength(0));
  return view;
}

function keyValue(label: string): string | null {
  const labelNode = screen.getByText(label, { selector: "span.uppercase" });
  return labelNode.nextElementSibling?.textContent ?? null;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStoredAccessToken.mockReturnValue("token");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ParticellaDetailDialog visibility and dismissal", () => {
  test("renders nothing when closed or without match", () => {
    mockLoad();
    const closed = renderDialog(makeMatch(), false);
    expect(closed.container).toBeEmptyDOMElement();
    closed.unmount();
    const empty = renderDialog(null, true);
    expect(empty.container).toBeEmptyDOMElement();
    expect(mocks.catastoGetParticella).not.toHaveBeenCalled();
  });

  test("closes on Escape, backdrop mousedown and Chiudi; ignores other keys and inner mousedown", async () => {
    const { onClose } = await renderLoaded();
    const dialog = screen.getByRole("dialog", { name: "Dettaglio Fg.12 Part.34 Sub.5" });
    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.mouseDown(screen.getByText("Dettaglio particella"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  test("does not load without token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    mockLoad();
    renderDialog(makeMatch({ subalterno: null }));
    expect(screen.getByRole("dialog", { name: "Dettaglio Fg.12 Part.34" })).toBeInTheDocument();
    expect(mocks.catastoGetParticella).not.toHaveBeenCalled();
    expect(screen.getByText("0 unità")).toBeInTheDocument();
    expect(screen.getByText("Nessuna utenza trovata per la particella.")).toBeInTheDocument();
  });

  test("closing resets the subject quick view and the GIS dialog", async () => {
    const match = makeMatch();
    const utenza = makeUtenza({ subject_id: "s-1", subject_display_name: "Mario Rossi", codice_fiscale: "RSSMRA" });
    const geojson = geojsonWith({ centroid: { type: "Point", coordinates: [8.5, 39.8] } });
    mockLoad({ utenze: [utenza], geojson });
    const onClose = vi.fn();
    const view = render(<ParticellaDetailDialog open match={match} onClose={onClose} />);
    await waitFor(() => expect(screen.getByText("1 righe")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^RSSMRA/ }));
    fireEvent.click(screen.getByRole("button", { name: "Apri GeoJSON" }));
    expect(screen.getByTestId("subject-quick-view")).toBeInTheDocument();
    expect(screen.getByTestId("gis-dialog")).toBeInTheDocument();
    view.rerender(<ParticellaDetailDialog open={false} match={match} onClose={onClose} />);
    view.rerender(<ParticellaDetailDialog open match={match} onClose={onClose} />);
    await waitFor(() => expect(screen.getByText("1 righe")).toBeInTheDocument());
    expect(screen.queryByTestId("subject-quick-view")).not.toBeInTheDocument();
    expect(screen.queryByTestId("gis-dialog")).not.toBeInTheDocument();
  });
});

describe("ParticellaDetailDialog loading", () => {
  test("renders empty fallbacks when particella values are missing", async () => {
    await renderLoaded(
      { particella: makeParticella() },
      makeMatch({ comune: null, cod_comune_capacitas: null, num_distretto: null, superficie_mq: null, superficie_grafica_mq: null }),
    );
    expect(screen.getByText("Comune —")).toBeInTheDocument();
    expect(screen.getByText("Capacitas —")).toBeInTheDocument();
    expect(screen.getByText("Distretto —")).toBeInTheDocument();
    expect(screen.queryByText("Fuori distretto", { selector: "span.rounded-full" })).not.toBeInTheDocument();
    expect(screen.getByText("Mai")).toBeInTheDocument();
    expect(keyValue("Sup. catastale")).toBe("—");
    expect(keyValue("Fuori distretto")).toBe("No");
    expect(keyValue("Tariffa finale")).toBe("— €/ha");
    expect(keyValue("Sup. irrigata ruolo")).toBe("—");
    expect(keyValue("Anno indice")).toBe("—");
    expect(keyValue("Tipo")).toBe("—");
    expect(keyValue("Latitudine")).toBe("—");
    expect(screen.getByText("Nessun intestatario disponibile nel dataset proprietari oggi collegato.")).toBeInTheDocument();
    expect(screen.getByText("Nessun dato consortile disponibile per questa particella.")).toBeInTheDocument();
  });

  test("renders particella details, summary and sync status", async () => {
    await renderLoaded({
      particella: makeParticella({
        fuori_distretto: true,
        capacitas_last_sync_at: "2026-01-02T10:00:00Z",
        capacitas_last_sync_status: "ok",
        capacitas_last_sync_error: "warning sync",
        superficie_grafica_mq: 30000,
        indice_irriguo_coltura: "Mais",
        indice_irriguo_finale: "12.5",
        indice_irriguo_importo_stimato: 99,
        indice_irriguo_sup_irrigata_ha: "1.2345",
        indice_irriguo_base: "abc",
        indice_irriguo_moltiplicatore: 1.1,
        indice_irriguo_euro_mc: "0.05",
        indice_irriguo_anno_riferimento: 2025,
        source_type: "shapefile",
      }),
      geojson: geojsonWith({ geometry_type: "MultiPolygon", centroid: { type: "Point", coordinates: ["8.5", 39.75] } }),
    });
    expect(screen.getByText("Fuori distretto", { selector: "span.rounded-full" })).toBeInTheDocument();
    expect(screen.getByText(new Date("2026-01-02T10:00:00Z").toLocaleString("it-IT"))).toBeInTheDocument();
    expect(screen.getByText("ok")).toBeInTheDocument();
    expect(screen.getByText("warning sync")).toBeInTheDocument();
    expect(keyValue("Sup. grafica")).toBe("3,00 ha");
    expect(keyValue("Sup. catastale")).toBe("2,50 ha");
    expect(keyValue("Fonte")).toBe("shapefile");
    expect(keyValue("Fuori distretto")).toBe("Sì");
    expect(keyValue("Coltura")).toBe("Mais");
    expect(keyValue("Sup. irrigata ruolo")).toBe("1,2345 ha");
    expect(keyValue("Tariffa base IB 1,00")).toBe("— €/ha");
    expect(keyValue("IB territoriale")).toBe("1,10");
    expect(keyValue("Tariffa finale")).toBe("12,50 €/ha");
    expect(keyValue("Tariffa contatore")).toBe("0,05 €/mc");
    expect(keyValue("Costo stimato")).toBe("99,00 €");
    expect(keyValue("Anno indice")).toBe("2025");
    expect(keyValue("Tipo")).toBe("MultiPolygon");
    expect(keyValue("Latitudine")).toBe("39,750000");
    expect(keyValue("Longitudine")).toBe("8,500000");
    expect(screen.getByText("Tariffa finale", { selector: "p" }).nextElementSibling).toHaveTextContent("12,50 €/ha");
    expect(screen.queryByText(/Centroid non disponibile/)).not.toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Visualizza su mappa" });
    expect(link).toHaveAttribute("href", "https://www.openstreetmap.org/?mlat=39.75&mlon=8.5#map=18/39.75/8.5");
    expect(link).toHaveAttribute("aria-disabled", "false");
    expect(fireEvent.click(link)).toBe(true);
  });

  test("renders invalid date, non numeric surface and missing summary values", async () => {
    await renderLoaded({
      particella: makeParticella({ capacitas_last_sync_at: "not-a-date", superficie_grafica_mq: "xyz", indice_irriguo_sup_irrigata_ha: "bad" }),
    });
    expect(screen.getByText("not-a-date")).toBeInTheDocument();
    expect(keyValue("Sup. grafica")).toBe("0,00 ha");
    expect(keyValue("Sup. irrigata ruolo")).toBe("—");
  });

  test("formats numeric irrigated surface", async () => {
    await renderLoaded({ particella: makeParticella({ indice_irriguo_sup_irrigata_ha: 2.5 }) });
    expect(keyValue("Sup. irrigata ruolo")).toBe("2,50 ha");
  });

  test.each([
    ["Error", new Error("boom"), "boom"],
    ["non Error", "nope", "Errore caricamento dettagli particella"],
  ])("shows load error for %s", async (_label, failure, message) => {
    mockLoad();
    mocks.catastoGetParticellaUtenze.mockRejectedValue(failure);
    renderDialog();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Errore")).toBeInTheDocument();
    expect(keyValue("Fuori distretto")).toBe("—");
  });

  test.each([
    ["null feature", null],
    ["no properties", geojsonWith(null)],
    ["missing centroid", geojsonWith({})],
    ["non object centroid", geojsonWith({ centroid: "x" })],
    ["centroid without type", geojsonWith({ centroid: { coordinates: [1, 2] } })],
    ["centroid without coordinates", geojsonWith({ centroid: { type: "Point" } })],
    ["non array coordinates", geojsonWith({ centroid: { type: "Point", coordinates: "1,2" } })],
    ["short coordinates", geojsonWith({ centroid: { type: "Point", coordinates: [1] } })],
    ["non finite lon", geojsonWith({ centroid: { type: "Point", coordinates: ["a", 2] } })],
    ["non finite lat", geojsonWith({ centroid: { type: "Point", coordinates: [1, "b"] } })],
  ])("treats %s as missing centroid", async (_label, geojson) => {
    await renderLoaded({ geojson });
    expect(keyValue("Latitudine")).toBe("—");
    expect(keyValue("Longitudine")).toBe("—");
    expect(screen.getByText("Centroid non disponibile (geometria assente o non calcolabile).")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Visualizza su mappa" });
    expect(link).toHaveAttribute("href", "#");
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(fireEvent.click(link)).toBe(false);
  });

  test("disables GeoJSON actions without geometry", async () => {
    await renderLoaded({ geojson: null });
    expect(screen.getByRole("button", { name: "Apri GeoJSON" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Scarica GeoJSON" })).toBeDisabled();
    const createObjectURL = vi.fn(() => "blob:none");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Apri GeoJSON" }));
    fireEvent.click(screen.getByRole("button", { name: "Scarica GeoJSON" }));
    expect(screen.queryByTestId("gis-dialog")).not.toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  test("opens the GIS dialog and downloads the GeoJSON", async () => {
    const geojson = geojsonWith({ centroid: { type: "Point", coordinates: [8.5, 39.8] } });
    await renderLoaded({ geojson }, makeMatch({ subalterno: null }));
    fireEvent.click(screen.getByRole("button", { name: "Apri GeoJSON" }));
    expect(screen.getByTestId("gis-dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi GIS" }));
    expect(screen.queryByTestId("gis-dialog")).not.toBeInTheDocument();

    const createObjectURL = vi.fn(() => "blob:geo");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const anchors: HTMLAnchorElement[] = [];
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      anchors.push(this);
    });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Scarica GeoJSON" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(anchors[0].download).toBe("particella-12-34.geojson");
    expect(anchors[0].href).toBe("blob:geo");
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:geo");
  });

  test("names the downloaded GeoJSON with subalterno", async () => {
    await renderLoaded({ geojson: geojsonWith({}) });
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
    const anchors: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      anchors.push(this);
    });
    fireEvent.click(screen.getByRole("button", { name: "Scarica GeoJSON" }));
    expect(anchors[0].download).toBe("particella-12-34-5.geojson");
  });
});

describe("ParticellaDetailDialog ownership and consorzio", () => {
  test("renders intestatari with naming fallbacks", async () => {
    const intestatari = [
      { id: "i1", denominazione: "Societa Agricola", ragione_sociale: null, cognome: null, nome: null, codice_fiscale: "01234567890" },
      { id: "i2", denominazione: null, ragione_sociale: "Ragione Srl", cognome: null, nome: null, codice_fiscale: null },
      { id: "i3", denominazione: null, ragione_sociale: null, cognome: "Rossi", nome: "Mario", codice_fiscale: null },
      { id: "i4", denominazione: null, ragione_sociale: null, cognome: null, nome: null, codice_fiscale: null },
      ...Array.from({ length: 8 }, (_, index) => ({
        id: `x${index}`,
        denominazione: `Extra ${index}`,
        ragione_sociale: null,
        cognome: null,
        nome: null,
        codice_fiscale: null,
      })),
    ];
    await renderLoaded({}, makeMatch({ intestatari: intestatari as unknown as CatAnagraficaMatch["intestatari"] }));
    expect(screen.getByText("Societa Agricola")).toBeInTheDocument();
    expect(screen.getByText("01234567890")).toBeInTheDocument();
    expect(screen.getByText("Ragione Srl")).toBeInTheDocument();
    expect(screen.getByText("Rossi Mario")).toBeInTheDocument();
    expect(screen.getAllByText("CF non disponibile")).toHaveLength(9);
    expect(screen.getByText("Extra 5")).toBeInTheDocument();
    expect(screen.queryByText("Extra 6")).not.toBeInTheDocument();
  });

  test("renders an intestatari list missing from the match as empty", async () => {
    await renderLoaded({}, makeMatch({ intestatari: undefined as unknown as CatAnagraficaMatch["intestatari"] }));
    expect(screen.getByText("Nessun intestatario disponibile nel dataset proprietari oggi collegato.")).toBeInTheDocument();
  });

  test("renders consorzio units, resolution labels and owners", async () => {
    const owners = [
      {
        id: "o1",
        denominazione: "Bianchi Luca",
        deceduto: true,
        codice_fiscale: "BNCLCU",
        titoli: "Proprieta 1/1",
        person: { cognome: "Bianchi", nome: "Luca", codice_fiscale: "BNCLCU" },
        person_snapshots: [{}, {}],
      },
      { id: "o2", denominazione: null, deceduto: false, codice_fiscale: null, titoli: null, person: null, person_snapshots: [] },
      ...Array.from({ length: 4 }, (_, index) => ({
        id: `ox${index}`,
        denominazione: `Owner ${index}`,
        deceduto: false,
        codice_fiscale: null,
        titoli: null,
        person: null,
        person_snapshots: [],
      })),
    ];
    const consorzio = makeConsorzio([
      makeUnit({
        id: "a",
        subalterno: "2",
        comune_label: "Arborea Reale",
        source_comune_resolved_label: "Terralba",
        comune_resolution_mode: "swapped_arborea_terralba",
        source_codice_catastale: "L122",
        occupancies: [makeOccupancy({ cco: "A1" }), makeOccupancy({ cco: null }), makeOccupancy({ cco: "A3" }), makeOccupancy({ cco: "A4" })],
        intestatari_proprietari: owners,
      }),
      makeUnit({ id: "b", foglio: null, particella: null, cod_comune_capacitas: 165, source_comune_label: "Src", comune_resolution_mode: "source_match" }),
      makeUnit({ id: "c", source_cod_comune_capacitas: 280, comune_resolution_mode: "resolved_from_particella" }),
      makeUnit({ id: "d", comune_resolution_mode: "source_only" }),
      makeUnit({ id: "e", comune_resolution_mode: "custom_mode" }),
      makeUnit({ id: "f", comune_resolution_mode: null }),
    ]);
    await renderLoaded({ consorzio });
    expect(screen.getByText("6 unità")).toBeInTheDocument();
    expect(screen.getByText("Unità 12/34/2")).toBeInTheDocument();
    expect(screen.getByText("Unità —/—")).toBeInTheDocument();
    expect(screen.getByText("Comune corretto da GAIA (Arborea/Terralba)")).toBeInTheDocument();
    expect(screen.getByText("Comune sorgente confermato")).toBeInTheDocument();
    expect(screen.getByText("Comune risolto dalla particella GAIA")).toBeInTheDocument();
    expect(screen.getByText("Solo sorgente Capacitas")).toBeInTheDocument();
    expect(screen.getByText("custom_mode")).toBeInTheDocument();
    expect(screen.getByText("Arborea Reale")).toBeInTheDocument();
    expect(screen.getByText("Terralba")).toBeInTheDocument();
    expect(screen.getByText("Src")).toBeInTheDocument();
    expect(screen.getByText("165", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("280")).toBeInTheDocument();
    expect(screen.getByText("L122")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("A1, —, A3")).toBeInTheDocument();
    expect(screen.getAllByText("CCO", { selector: "span" })).toHaveLength(1);
    expect(screen.getByText("Deceduto")).toBeInTheDocument();
    expect(screen.getByText("Proprieta 1/1")).toBeInTheDocument();
    expect(screen.getByText("Anagrafica GAIA corrente")).toBeInTheDocument();
    expect(screen.getByText("Bianchi Luca · BNCLCU")).toBeInTheDocument();
    expect(screen.getByText("Storico anagrafica: 2 snapshot")).toBeInTheDocument();
    expect(screen.getByText("Owner 2")).toBeInTheDocument();
    expect(screen.queryByText("Owner 3")).not.toBeInTheDocument();
    expect(screen.getAllByText("Nessun intestatario strutturato ancora disponibile.")).toHaveLength(5);
  });
});

describe("ParticellaDetailDialog utenze", () => {
  test("renders utenze rows with partita, subject labels and actions", async () => {
    const consorzio = makeConsorzio([
      makeUnit({
        occupancies: [
          makeOccupancy({ utenza_id: "u-1", fra: "7", ccs: "45", is_current: false, valid_from: "2024-01-01" }),
          makeOccupancy({ utenza_id: "u-1", fra: "2", ccs: "11", is_current: true }),
          makeOccupancy({ utenza_id: "u-1", fra: "9", ccs: "99", is_current: false, valid_from: "2025-01-01", updated_at: "2025-02-01" }),
          makeOccupancy({ utenza_id: "u-1", fra: "8", ccs: "88", is_current: false, valid_from: "2025-01-01", updated_at: null }),
          makeOccupancy({ utenza_id: "u-1", com: null }),
          makeOccupancy({ utenza_id: "u-1", pvc: null }),
          makeOccupancy({ utenza_id: "u-1", fra: null }),
          makeOccupancy({ utenza_id: "other" }),
        ],
      }),
      makeUnit({ id: "unit-2", occupancies: [makeOccupancy({ utenza_id: "u-4", ccs: null })] }),
      makeUnit({ id: "unit-3", occupancies: [makeOccupancy({ utenza_id: "u-5", ccs: "   " })] }),
    ]);
    const utenze = [
      makeUtenza({ id: "u-1", cco: "123", codice_fiscale: "rss mra 80", subject_id: "s-1", subject_display_name: "  Mario Rossi ", importo_0648: "10.00", importo_0985: "5.00" }),
      makeUtenza({ id: "u-2", anno_campagna: null, cco: "  ", codice_fiscale: null, denominazione: "Denominazione Utenza" }),
      makeUtenza({ id: "u-3", cco: "456", cod_frazione: "4", codice_fiscale: "   " }),
      makeUtenza({ id: "u-4", cco: "789", subject_display_name: "   ", denominazione: "   " }),
      makeUtenza({ id: "u-5", cco: "321" }),
    ];
    await renderLoaded({ consorzio, utenze });
    expect(screen.getByText("5 righe")).toBeInTheDocument();
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getByText("2025")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Partita 000000123/02/00011")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Mario Rossi")).toBeInTheDocument();
    expect(within(rows[0]).getByText("10.00")).toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: "Copia codice fiscale rss mra 80" })).toHaveAttribute("title", "Copia CF");
    expect(within(rows[0]).getByRole("button", { name: /Visualizza su Capacitas/ })).toBeInTheDocument();
    expect(within(rows[1]).getByText("Partita n/d")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Denominazione Utenza")).toBeInTheDocument();
    expect(within(rows[1]).getAllByRole("button").map((button) => button.textContent)).toEqual(["Visualizza su Capacitas"]);
    expect(within(rows[1]).getAllByText("—").length).toBeGreaterThan(0);
    expect(within(rows[2]).getByText("Partita 000000456/04/00000")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Apri dettaglio soggetto")).toBeInTheDocument();
    expect(within(rows[2]).queryByRole("button", { name: /Copia codice fiscale/ })).not.toBeInTheDocument();
    expect(within(rows[3]).getByText("Partita 000000789/03/00000")).toBeInTheDocument();
    expect(within(rows[3]).getByText("Nessun soggetto collegato")).toBeInTheDocument();
    expect(within(rows[4]).getByText("Partita 000000321")).toBeInTheDocument();
  });

  test("returns cco only when the frazione is missing", async () => {
    await renderLoaded({ consorzio: null, utenze: [makeUtenza({ cco: "12" })] });
    expect(screen.getByText("Partita 000000012")).toBeInTheDocument();
  });

  test("orders certificate candidates by current flag regardless of position", async () => {
    const consorzio = makeConsorzio([
      makeUnit({
        occupancies: [
          makeOccupancy({ utenza_id: "u-1", fra: "1", is_current: true }),
          makeOccupancy({ utenza_id: "u-1", fra: "2", is_current: false }),
          makeOccupancy({ utenza_id: "u-1", fra: "3", is_current: false, valid_from: "2020-01-01" }),
          makeOccupancy({ utenza_id: "u-1", fra: "4", is_current: false, valid_from: null, updated_at: null }),
          makeOccupancy({ utenza_id: "u-1", fra: "5", is_current: false, valid_from: null, updated_at: null }),
        ],
      }),
    ]);
    await renderLoaded({ consorzio, utenze: [makeUtenza({ cco: "1" })] });
    expect(screen.getByText("Partita 000000001/01/00012")).toBeInTheDocument();
  });

  test("opens the Capacitas certificate with the resolved context", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const consorzio = makeConsorzio([makeUnit({ occupancies: [makeOccupancy({ utenza_id: "u-1" })] })]);
    mocks.capacitasGetRptCertificatoLink.mockResolvedValue({ url: "https://capacitas/cert" });
    await renderLoaded({ consorzio, utenze: [makeUtenza({ cco: " 123 " })] });
    fireEvent.click(screen.getByRole("button", { name: /Visualizza su Capacitas/ }));
    await waitFor(() => expect(open).toHaveBeenCalledWith("https://capacitas/cert", "_blank", "noopener,noreferrer"));
    expect(mocks.capacitasGetRptCertificatoLink).toHaveBeenCalledWith("token", "123", { com: "165", pvc: "095", fra: "3", ccs: "00012" });
    expect(screen.getByRole("button", { name: /Visualizza su Capacitas/ })).not.toBeDisabled();
  });

  test("shows Apertura while the Capacitas link is pending and resolves empty context", async () => {
    vi.spyOn(window, "open").mockImplementation(() => null);
    let resolveLink: (value: { url: string }) => void = () => undefined;
    mocks.capacitasGetRptCertificatoLink.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLink = resolve;
        }),
    );
    await renderLoaded({ consorzio: null, utenze: [makeUtenza({ cco: "123" })] });
    fireEvent.click(screen.getByRole("button", { name: /Visualizza su Capacitas/ }));
    expect(await screen.findByRole("button", { name: /Apertura…/ })).toBeDisabled();
    expect(mocks.capacitasGetRptCertificatoLink).toHaveBeenCalledWith("token", "123", {});
    await act(async () => resolveLink({ url: "u" }));
    expect(screen.getByRole("button", { name: /Visualizza su Capacitas/ })).not.toBeDisabled();
  });

  test.each([
    ["Error", new Error("capacitas down"), "capacitas down"],
    ["non Error", 42, "Errore generazione link Capacitas"],
  ])("shows Capacitas link error for %s", async (_label, failure, message) => {
    mocks.capacitasGetRptCertificatoLink.mockRejectedValue(failure);
    await renderLoaded({ utenze: [makeUtenza({ cco: "123" })] });
    fireEvent.click(screen.getByRole("button", { name: /Visualizza su Capacitas/ }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  test("skips the Capacitas link without token or with blank cco", async () => {
    await renderLoaded({ utenze: [makeUtenza({ id: "u-1", cco: "123" }), makeUtenza({ id: "u-2", cco: "  " })] });
    const [first] = screen.getAllByRole("button", { name: /Visualizza su Capacitas/ });
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(first);
    mocks.getStoredAccessToken.mockReturnValue("token");
    fireEvent.click(screen.getAllByRole("button", { name: /Visualizza su Capacitas/ })[1]);
    expect(mocks.capacitasGetRptCertificatoLink).not.toHaveBeenCalled();
  });

  test("shows a dash for a linked subject without fiscal code", async () => {
    await renderLoaded({ utenze: [makeUtenza({ subject_id: "s-3", subject_display_name: "Linked" })] });
    const button = screen.getByRole("button", { name: /Linked/ });
    expect(button).toHaveTextContent("—Linked");
    expect(screen.queryByRole("button", { name: /Copia codice fiscale/ })).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.getByTestId("subject-quick-view")).toHaveTextContent("s-3|Linked");
  });

  test("opens the subject quick view directly and closes it", async () => {
    await renderLoaded({ utenze: [makeUtenza({ subject_id: "s-9", codice_fiscale: "CF9" })] });
    fireEvent.click(screen.getByRole("button", { name: /^CF9/ }));
    expect(screen.getByTestId("subject-quick-view")).toHaveTextContent("s-9|null");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi soggetto" }));
    expect(screen.queryByTestId("subject-quick-view")).not.toBeInTheDocument();
    expect(mocks.searchAnagraficaSubjects).not.toHaveBeenCalled();
  });

  test("reports missing subject when the identifier is blank or token missing", async () => {
    await renderLoaded({ utenze: [makeUtenza({ codice_fiscale: "   " }), makeUtenza({ id: "u-2", codice_fiscale: "CF2" })] });
    fireEvent.click(screen.getAllByRole("button", { name: /Apri dettaglio soggetto/ })[0]);
    expect(screen.getByText("Nessun soggetto GAIA collegato a questa utenza.")).toBeInTheDocument();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: /^CF2/ }));
    expect(screen.getByText("Nessun soggetto GAIA collegato a questa utenza.")).toBeInTheDocument();
    expect(mocks.searchAnagraficaSubjects).not.toHaveBeenCalled();
  });

  test("looks up a single subject by fiscal identifier", async () => {
    let resolveSearch: (value: unknown) => void = () => undefined;
    mocks.searchAnagraficaSubjects.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSearch = resolve;
        }),
    );
    await renderLoaded({ utenze: [makeUtenza({ codice_fiscale: "rss mra", denominazione: "Rossi" })] });
    fireEvent.click(screen.getByRole("button", { name: /^rss mra/ }));
    expect(await screen.findByText("Apertura…")).toBeInTheDocument();
    expect(mocks.searchAnagraficaSubjects).toHaveBeenCalledWith("token", "RSSMRA", 20);
    await act(async () =>
      resolveSearch({
        items: [
          { id: "x", codice_fiscale: "OTHER", partita_iva: null, display_name: "Altro" },
          { id: "s-1", codice_fiscale: "RSS MRA", partita_iva: null, display_name: null },
        ],
      }),
    );
    expect(screen.getByTestId("subject-quick-view")).toHaveTextContent("s-1|Rossi");
    expect(screen.queryByText("Apertura…")).not.toBeInTheDocument();
  });

  test("uses the subject display name and matches by partita IVA", async () => {
    mocks.searchAnagraficaSubjects.mockResolvedValue({
      items: [{ id: "s-2", codice_fiscale: null, partita_iva: "01234567890", display_name: "Azienda" }],
    });
    await renderLoaded({ utenze: [makeUtenza({ codice_fiscale: "01234567890" })] });
    fireEvent.click(screen.getByRole("button", { name: /^01234567890/ }));
    await waitFor(() => expect(screen.getByTestId("subject-quick-view")).toHaveTextContent("s-2|Azienda"));
  });

  test.each([
    [
      "multiple matches",
      () =>
        mocks.searchAnagraficaSubjects.mockResolvedValue({
          items: [
            { id: "a", codice_fiscale: "CF1", partita_iva: null, display_name: null },
            { id: "b", codice_fiscale: null, partita_iva: "CF1", display_name: null },
          ],
        }),
      "Identificatore fiscale associato a più soggetti GAIA. Apri la scheda utenze per disambiguare.",
    ],
    [
      "no match",
      () => mocks.searchAnagraficaSubjects.mockResolvedValue({ items: [] }),
      "Nessun soggetto GAIA trovato per questo identificatore fiscale.",
    ],
    ["Error", () => mocks.searchAnagraficaSubjects.mockRejectedValue(new Error("search failed")), "search failed"],
    ["non Error", () => mocks.searchAnagraficaSubjects.mockRejectedValue(null), "Errore apertura dettaglio soggetto"],
  ])("reports subject lookup outcome: %s", async (_label, arrange, message) => {
    arrange();
    await renderLoaded({ utenze: [makeUtenza({ codice_fiscale: "CF1" })] });
    fireEvent.click(screen.getByRole("button", { name: /^CF1/ }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByTestId("subject-quick-view")).not.toBeInTheDocument();
  });

  test("copies the fiscal identifier and resets the copied state", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await renderLoaded({ utenze: [makeUtenza({ id: "u-1", codice_fiscale: "rss mra" }), makeUtenza({ id: "u-2", codice_fiscale: "bnc" })] });
    vi.useFakeTimers();
    const copyFirst = screen.getByRole("button", { name: "Copia codice fiscale rss mra" });
    await act(async () => {
      fireEvent.click(copyFirst);
    });
    expect(writeText).toHaveBeenCalledWith("RSSMRA");
    expect(copyFirst).toHaveAttribute("title", "Copiato");
    const copySecond = screen.getByRole("button", { name: "Copia codice fiscale bnc" });
    await act(async () => {
      fireEvent.click(copySecond);
    });
    expect(copySecond).toHaveAttribute("title", "Copiato");
    expect(copyFirst).toHaveAttribute("title", "Copia CF");
    act(() => {
      vi.advanceTimersByTime(1800);
    });
    expect(copySecond).toHaveAttribute("title", "Copia CF");
  });

  test("reports clipboard failures", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    await renderLoaded({ utenze: [makeUtenza({ codice_fiscale: "CF1" })] });
    fireEvent.click(screen.getByRole("button", { name: "Copia codice fiscale CF1" }));
    expect(await screen.findByText("Impossibile copiare il codice fiscale negli appunti.")).toBeInTheDocument();
  });
});

describe("ParticellaDetailDialog Capacitas sync", () => {
  test("syncs, shows the message and reloads", async () => {
    let resolveSync: (value: unknown) => void = () => undefined;
    mocks.catastoSyncParticellaCapacitas.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSync = resolve;
        }),
    );
    await renderLoaded();
    expect(mocks.catastoGetParticella).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Sincronizza con Capacitas" }));
    expect(await screen.findByRole("button", { name: "Sincronizzazione…" })).toBeDisabled();
    expect(mocks.catastoSyncParticellaCapacitas).toHaveBeenCalledWith("token", "p-1");
    mocks.catastoGetParticella.mockResolvedValue(makeParticella({ source_type: "reloaded" }));
    await act(async () => resolveSync({ particella: makeParticella({ source_type: "synced" }), message: "Sync completata" }));
    await waitFor(() => expect(keyValue("Fonte")).toBe("reloaded"));
    expect(screen.getByText("Sync completata")).toBeInTheDocument();
    expect(mocks.catastoGetParticella).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Sincronizza con Capacitas" })).not.toBeDisabled();
  });

  test.each([
    ["Error", new Error("reload failed"), "reload failed"],
    ["non Error", undefined, "Errore caricamento dettagli particella"],
  ])("keeps synced data when reload fails with %s", async (_label, failure, message) => {
    mocks.catastoSyncParticellaCapacitas.mockResolvedValue({ particella: makeParticella({ source_type: "synced" }), message: "ok sync" });
    await renderLoaded();
    mocks.catastoGetParticellaGeojson.mockRejectedValue(failure);
    fireEvent.click(screen.getByRole("button", { name: "Sincronizza con Capacitas" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(keyValue("Fonte")).toBe("synced");
  });

  test("skips reload when the token disappears after sync", async () => {
    mocks.catastoSyncParticellaCapacitas.mockResolvedValue({ particella: makeParticella({ source_type: "synced" }), message: "ok" });
    await renderLoaded();
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Sincronizza con Capacitas" }));
    await waitFor(() => expect(keyValue("Fonte")).toBe("synced"));
    expect(mocks.catastoGetParticella).toHaveBeenCalledTimes(1);
  });

  test("skips sync without token", async () => {
    await renderLoaded();
    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Sincronizza con Capacitas" }));
    expect(mocks.catastoSyncParticellaCapacitas).not.toHaveBeenCalled();
  });

  test.each([
    ["Error", new Error("sync failed"), "sync failed"],
    ["non Error", { code: 1 }, "Errore sync particella Capacitas"],
  ])("shows sync error for %s", async (_label, failure, message) => {
    mocks.catastoSyncParticellaCapacitas.mockRejectedValue(failure);
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Sincronizza con Capacitas" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
