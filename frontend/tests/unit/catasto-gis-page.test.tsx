import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });

const mocks = vi.hoisted(() => ({
  whiteProps: {} as ComponentProps<typeof import("@/components/catasto/gis/WhiteCompanyReportsPanel").default>,
  districtProps: {} as ComponentProps<typeof import("@/components/catasto/gis/DistrettiPanel").default>,
  archiveProps: {} as ComponentProps<typeof import("@/components/catasto/gis/ArchiveList").default>,
  mapProps: {} as Record<string, unknown>,
  detailMatch: undefined as unknown,
  duiProps: {} as { error?: string | null },
  mapLifecycle: { mounts: 0, unmounts: 0 },
  mapLoader: null as null | (() => Promise<unknown>),
  mapLoading: null as null | (() => ReactNode),
  getStoredAccessToken: vi.fn(),
  runSelection: vi.fn(),
  clearSelection: vi.fn(),
  selectionResult: {
    particelle: [{ id: "parcel-1", foglio: "1", particella: "10" }],
    n_particelle: 1,
    truncated: false,
  } as unknown,
  selectionError: null as string | null,
  capacitasGetRptCertificatoLink: vi.fn(),
  catastoGetDistrettoGeojson: vi.fn(),
  catastoGisGetAdeAlignmentReport: vi.fn(),
  catastoGisGetDui2026DomandaDetail: vi.fn(),
  catastoGisGetDui2026LatestLayer: vi.fn(),
  catastoGisGetWhiteCompanyReportLayer: vi.fn(),
  catastoGisGetLatestAdeWfsRunStatus: vi.fn(),
  catastoGisGetAdeWfsRunStatus: vi.fn(),
  catastoGisCreateSavedSelection: vi.fn(),
  catastoGisDeleteSavedSelection: vi.fn(),
  catastoGisExport: vi.fn(),
  catastoGisGetSavedSelection: vi.fn(),
  catastoGisListSavedSelections: vi.fn(),
  catastoGisResolveRefs: vi.fn(),
  catastoGisUpdateSavedSelection: vi.fn(),
  catastoRefreshDeliveryPointsGisCache: vi.fn(),
  catastoListDistretti: vi.fn(),
  searchAnagraficaSubjects: vi.fn(),
  storeGisTileRevision: vi.fn(),
  xlsxRead: vi.fn(),
  sheetToJson: vi.fn(),
}));

const richParticella = {
  id: "parcel-1",
  cfm: "A001-1-10",
  nome_comune: "Marrubiu",
  cod_comune_capacitas: "001",
  codice_catastale: "A001",
  foglio: "1",
  particella: "10",
  subalterno: "2",
  num_distretto: "1",
  nome_distretto: "Nord",
  superficie_mq: 1234,
  superficie_grafica_mq: 1200,
  source_type: "catasto",
  is_current: true,
  suppressed: false,
  missing_reason: null,
  missing_fields: [],
  ha_ruolo: true,
  ha_ruolo_inferito: false,
  n_anomalie_aperte: 1,
  anomalie_aperte: [{ id: "anom-1", tipo: "chiave", severita: "warning", descrizione: "Verifica chiave" }],
  titolare: {
    cco: "123",
    subject_id: "subject-1",
    subject_display_name: "Mario Rossi",
    denominazione: "Rossi Mario",
    codice_fiscale: "RSSMRA80A01H501U",
    partita_iva: null,
  },
  ruolo_summary: {
    source_mode: "exact",
    anno_tributario_richiesto: 2025,
    anno_tributario_latest: 2025,
    n_righe: 1,
    n_subalterni: 1,
    source_note: "Fonte ruolo",
    sup_irrigata_ha_totale: 1.2,
    importo_totale_euro: 20,
    importo_manut_euro_totale: 5,
    importo_irrig_euro_totale: 10,
    importo_ist_euro_totale: 5,
    items: [{ anno_tributario: 2025, subalterno: "2", codice_partita: "P1", coltura: "Mais", sup_irrigata_ha: 1.2, importo_totale_euro: 20 }],
  },
  swapped_capacitas: {
    source_codice_catastale: "B002",
    source_comune_nome: "Terralba",
    source_foglio: "2",
    source_particella: "20",
    source_subalterno: "3",
  },
};

const incompleteParticella = {
  ...richParticella,
  id: "parcel-incomplete",
  cfm: null,
  codice_catastale: null,
  foglio: null,
  particella: null,
  subalterno: null,
  superficie_mq: null,
  suppressed: true,
  is_current: false,
  missing_reason: "Chiave incompleta",
  missing_fields: ["foglio", "particella"],
  ha_ruolo: false,
  ha_ruolo_inferito: true,
  n_anomalie_aperte: 0,
  anomalie_aperte: [],
  titolare: {
    cco: null,
    subject_id: null,
    subject_display_name: null,
    denominazione: "Impresa Alfa",
    codice_fiscale: " ALF 001 ",
    partita_iva: null,
  },
  ruolo_summary: {
    source_mode: "subject_comune_fallback",
    anno_tributario_richiesto: 2025,
    anno_tributario_latest: 2024,
    n_righe: 2,
    n_subalterni: 0,
    source_note: null,
    importo_manut_euro_totale: null,
    importo_irrig_euro_totale: null,
    importo_ist_euro_totale: null,
    items: [],
  },
  swapped_capacitas: null,
};

vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>, options: { loading: () => ReactNode }) => {
    mocks.mapLoader = loader;
    mocks.mapLoading = options.loading;
    return function MockMap(props: Record<string, unknown>) {
    mocks.mapProps = props;
    useEffect(() => {
      mocks.mapLifecycle.mounts += 1;
      return () => { mocks.mapLifecycle.unmounts += 1; };
    }, []);
    const call = (name: string, value: unknown) => () => void (props[name] as (arg: unknown) => unknown)(value);
    return (
      <div data-testid="map">
        <button onClick={call("onGeometryDrawn", { type: "Polygon", coordinates: [] })}>Map draw</button>
        <button onClick={() => void (props.onSelectionCleared as () => unknown)()}>Map clear</button>
        <button onClick={call("onParticellaClick", richParticella)}>Map parcel rich</button>
        <button onClick={call("onParticellaClick", incompleteParticella)}>Map parcel incomplete</button>
        <button onClick={call("onParticellaClick", null)}>Map parcel clear</button>
        <button onClick={call("onDeliveryPointClick", { id: "pdc-1", punto_consegna_code: "PDC-1", distretto_code: "1", has_meter: true, linked_meter_readings_count: 0, source_dataset: "PdC", source_file: "pdc.shp", source_updated_at: "2026-01-01", source_x: 9, source_y: 39 })}>Map delivery</button>
        <button onClick={call("onOverlayFeatureClick", { layer_key: "whitecompany-reports", properties: { id: "white-1", report_number: "W-1", title: "Perdita", status: "open", tipologia: "guasto", operatore: "Mario", area_code: "A", description: "Descrizione", assigned_responsibles: "Tecnico", created_at: "2026-08-01" } })}>Map white</button>
        <button onClick={call("onOverlayFeatureClick", { layer_key: "dui-2026-live", properties: { domanda_irrigua: "DUI-1", __overlayColor: "#123456", coltura: "Mais", sup_grafica_mq: 1000, contatore: "Si", telerilev: "No", codice_fiscale: "CF", tipo_domanda: "A", data_domanda: "2026-01-01" } })}>Map dui</button>
        <button onClick={call("onOverlayFeatureClick", { layer_key: "other", properties: {} })}>Map other</button>
      </div>
    );
    };
  },
}));

vi.mock("@/components/catasto/gis/TerritorioMapExperience", () => ({ default: () => <div>Territory map adapter</div> }));

vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: ({ children, title }: { children: ReactNode; title: string }) => <main><h1>{title}</h1>{children}</main>,
}));
vi.mock("@/components/catasto/gis/DrawingTools", () => ({
  default: ({ onDrawPolygon, onClearDrawing }: { onDrawPolygon: () => void; onClearDrawing: () => void }) => <div><button onClick={onDrawPolygon}>Draw polygon</button><button onClick={onClearDrawing}>Clear drawing</button></div>,
}));
vi.mock("@/components/catasto/gis/AnalysisPanel", () => ({
  default: ({ onExport }: { onExport: (format: "geojson" | "csv" | "xlsx") => void }) => <div><button onClick={() => onExport("geojson")}>Export geojson</button><button onClick={() => onExport("csv")}>Export csv</button><button onClick={() => onExport("xlsx")}>Export xlsx</button></div>,
}));
vi.mock("@/components/catasto/gis/SelectionPanel", () => ({ default: () => <div>Selection panel</div> }));
// Keep the real panels while exposing their current event contract for fail-closed tests.
vi.mock("@/components/catasto/gis/WhiteCompanyReportsPanel", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/catasto/gis/WhiteCompanyReportsPanel")>();
  return { ...original, default: (props: typeof mocks.whiteProps) => { mocks.whiteProps = props; return <original.default {...props} />; } };
});
vi.mock("@/components/catasto/gis/DistrettiPanel", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/catasto/gis/DistrettiPanel")>();
  return { ...original, default: (props: typeof mocks.districtProps) => { mocks.districtProps = props; return <original.default {...props} />; } };
});
vi.mock("@/components/catasto/gis/ArchiveList", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/catasto/gis/ArchiveList")>();
  return { ...original, default: (props: typeof mocks.archiveProps) => { mocks.archiveProps = props; return <original.default {...props} />; } };
});
vi.mock("@/components/catasto/gis/Dui2026LivePanel", () => ({
  Dui2026LivePanel: (props: { onToggleVisible: () => void; error?: string | null }) => {
    mocks.duiProps = props;
    return <button onClick={props.onToggleVisible}>Toggle DUI</button>;
  },
}));
vi.mock("@/components/catasto/anagrafica/ParticellaDetailDialog", () => ({
  ParticellaDetailDialog: ({ open, match, onClose }: { open: boolean; match: unknown; onClose: () => void }) => {
    mocks.detailMatch = match;
    return open ? <div role="dialog">Parcel detail<button onClick={onClose}>Close parcel detail</button></div> : null;
  },
}));
vi.mock("@/components/catasto/catasto-anomalia-explainer", () => ({ CatastoAnomaliaExplainer: ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => open ? <div>Explain anomaly<button onClick={() => onOpenChange(true)}>Keep anomaly open</button><button onClick={() => onOpenChange(false)}>Close anomaly</button></div> : null }));
vi.mock("@/components/utenze/utenze-subject-quick-view-dialog", () => ({ UtenzeSubjectQuickViewDialog: ({ subjectId, onClose }: { subjectId: string; onClose: () => void }) => <div role="dialog">Subject {subjectId}<button onClick={onClose}>Close subject</button></div> }));

vi.mock("@/hooks/useGisSelection", () => ({ useGisSelection: () => ({ result: mocks.selectionResult, isLoading: false, error: mocks.selectionError, runSelection: mocks.runSelection, clearSelection: mocks.clearSelection }) }));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));
vi.mock("@/lib/api", () => ({ searchAnagraficaSubjects: mocks.searchAnagraficaSubjects }));
vi.mock("@/lib/catasto-anomalie", () => ({ describeCatastoAnomalia: () => "Descrizione anomalia" }));
vi.mock("@/lib/catasto-gis-cache", () => ({ storeGisTileRevision: mocks.storeGisTileRevision }));
vi.mock("@/lib/api/catasto", () => ({
  capacitasGetRptCertificatoLink: mocks.capacitasGetRptCertificatoLink,
  catastoGetDistrettoGeojson: mocks.catastoGetDistrettoGeojson,
  catastoGisGetAdeAlignmentReport: mocks.catastoGisGetAdeAlignmentReport,
  catastoGisGetDui2026DomandaDetail: mocks.catastoGisGetDui2026DomandaDetail,
  catastoGisGetDui2026LatestLayer: mocks.catastoGisGetDui2026LatestLayer,
  catastoGisGetWhiteCompanyReportLayer: mocks.catastoGisGetWhiteCompanyReportLayer,
  catastoGisGetLatestAdeWfsRunStatus: mocks.catastoGisGetLatestAdeWfsRunStatus,
  catastoGisGetAdeWfsRunStatus: mocks.catastoGisGetAdeWfsRunStatus,
  catastoGisCreateSavedSelection: mocks.catastoGisCreateSavedSelection,
  catastoGisDeleteSavedSelection: mocks.catastoGisDeleteSavedSelection,
  catastoGisExport: mocks.catastoGisExport,
  catastoGisGetSavedSelection: mocks.catastoGisGetSavedSelection,
  catastoGisListSavedSelections: mocks.catastoGisListSavedSelections,
  catastoGisResolveRefs: mocks.catastoGisResolveRefs,
  catastoGisUpdateSavedSelection: mocks.catastoGisUpdateSavedSelection,
  catastoRefreshDeliveryPointsGisCache: mocks.catastoRefreshDeliveryPointsGisCache,
  catastoListDistretti: mocks.catastoListDistretti,
}));
vi.mock("xlsx", () => ({ read: mocks.xlsxRead, utils: { sheet_to_json: mocks.sheetToJson } }));

import CatastoGisPage from "@/app/catasto/gis/page";

const featureCollection = { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [9, 39] }, properties: {} }] };
const savedSummary = { id: "saved-1", name: "Archivio", color: "#10B981", n_particelle: 1, n_with_geometry: 1 };
const adeRun = { run_id: "run-12345678", status: "completed", tiles: 1, tiles_completed: 1, features: 1, with_geometry: 1, progress_phase: "completed", progress_percent: 100, progress_message: null, error: null, started_at: "2026-01-01", completed_at: "2026-01-01" };
const adeReport = { run_id: adeRun.run_id, completed_at: "2026-01-01", geometry_threshold_m: 1, counters: { allineate: 1, nuove_in_ade: 0, geometrie_variate: 0, mancanti_in_ade: 0 }, samples: [], geojson: featureCollection };
const whiteLayer = { stats: { total: 1, mapped: 1, unmapped: 0, truncated: false }, tipologie: ["guasto"], operatori: ["Mario"], geojson: featureCollection };

describe("CatastoGisPage", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.duiProps = {};
    mocks.selectionResult = { particelle: [{ id: "parcel-1", foglio: "1", particella: "10" }], n_particelle: 1, truncated: false };
    mocks.selectionError = null;
    window.history.replaceState({}, "", "/catasto/gis");
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGisListSavedSelections.mockResolvedValue([savedSummary]);
    mocks.catastoListDistretti.mockResolvedValue([{ id: "d2", num_distretto: "2", nome_distretto: "Sud" }, { id: "d1", num_distretto: "1", nome_distretto: "Nord" }]);
    mocks.catastoGisGetLatestAdeWfsRunStatus.mockResolvedValue(adeRun);
    mocks.catastoGisGetAdeAlignmentReport.mockResolvedValue(adeReport);
    mocks.catastoGisGetDui2026LatestLayer.mockResolvedValue({ geojson: featureCollection, stats: {} });
    mocks.catastoGisGetWhiteCompanyReportLayer.mockResolvedValue(whiteLayer);
    mocks.catastoGisGetDui2026DomandaDetail.mockResolvedValue({ domanda_irrigua: "DUI-1", intestatario: "Azienda", coltura: "Mais", sup_grafica_mq_totale: 1000, contatore: "Si", telerilev: "No", codice_fiscale: "CF", tipo_domanda: "A", data_domanda: "2026-01-01", telefono: "123", n_poligoni: 1, in_ruolo_2025: true, ruolo_summary: { n_righe: 1, n_subalterni: 1, source_note: "Nota", sup_irrigata_ha_totale: 1, importo_totale_euro: 20, importo_manut_euro_totale: 5, importo_irrig_euro_totale: 10, importo_ist_euro_totale: 5, items: [{ anno_tributario: 2025, foglio: "1", particella: "10", subalterno: "2", sup_irrigata_ha: 1, importo_totale_euro: 20 }] } });
    mocks.catastoGetDistrettoGeojson.mockResolvedValue(featureCollection.features[0]);
    mocks.catastoRefreshDeliveryPointsGisCache.mockResolvedValue({ tile_revision: "rev-1", martin_restarted: true, restart_error: null });
    mocks.catastoGisExport.mockResolvedValue(new Blob(["data"]));
    mocks.capacitasGetRptCertificatoLink.mockResolvedValue({ url: "https://capacitas.test" });
    mocks.searchAnagraficaSubjects.mockResolvedValue({ items: [{ id: "subject-resolved", codice_fiscale: "ALF001", partita_iva: null, display_name: "Impresa Alfa" }] });
    mocks.xlsxRead.mockReturnValue({ SheetNames: ["Foglio1"], Sheets: { Foglio1: {} } });
    mocks.sheetToJson.mockReturnValue([{ Comune: "Marrubiu", Foglio: "1", Particella: "10", Subalterno: "2" }]);
    mocks.catastoGisResolveRefs.mockResolvedValue({ processed: 1, found: 1, not_found: 0, multiple: 0, invalid: 0, results: [{ esito: "FOUND", particella_id: "parcel-1", row_index: 2, comune_input: "Marrubiu", sezione_input: null, foglio_input: "1", particella_input: "10", sub_input: "2" }], geojson: featureCollection });
    mocks.catastoGisGetSavedSelection.mockResolvedValue({ ...savedSummary, source_filename: "file.xlsx", geojson: featureCollection, import_summary: null });
    mocks.catastoGisCreateSavedSelection.mockResolvedValue({ ...savedSummary, geojson: featureCollection });
    mocks.catastoGisUpdateSavedSelection.mockResolvedValue(savedSummary);
    mocks.catastoGisDeleteSavedSelection.mockResolvedValue(undefined);
    vi.spyOn(window, "open").mockImplementation(() => null);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  });

  test("exercises the primary map, popup and tool workflows", async () => {
    render(<CatastoGisPage />);

    expect(await screen.findByRole("heading", { name: "GIS" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.catastoGisGetWhiteCompanyReportLayer).toHaveBeenCalled());
    expect(screen.getByText("Selection panel")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Map draw"));
    await waitFor(() => expect(mocks.runSelection).toHaveBeenCalled());
    fireEvent.click(screen.getAllByText("Clear drawing")[0]);
    expect(mocks.clearSelection).toHaveBeenCalled();

    fireEvent.click(screen.getByText("Map parcel rich"));
    expect(await screen.findByText("A001-1-10")).toBeInTheDocument();
    expect(document.querySelector("#gis-particella-interrogation")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apri dettaglio particella" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Parcel detail");
    fireEvent.click(screen.getByText("Close parcel detail"));
    fireEvent.click(screen.getByRole("button", { name: "RSSMRA80A01H501U" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Subject subject-1");
    fireEvent.click(screen.getByText("Close subject"));
    fireEvent.click(screen.getByRole("button", { name: /Apri intestatario su Capacitas/i }));
    await waitFor(() => expect(window.open).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /Approfondisci come e stato determinato/i }));
    expect(screen.getByText("Approfondimento ruolo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi approfondimento ruolo" }));
    fireEvent.click(screen.getByRole("button", { name: "Approfondisci" }));
    expect(screen.getByText("Explain anomaly")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Keep anomaly open"));
    expect(screen.getByText("Explain anomaly")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Close anomaly"));

    fireEvent.click(screen.getByText("Map parcel incomplete"));
    expect(await screen.findByText("Particella GIS incompleta")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ALF 001" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("subject-resolved");
    fireEvent.click(screen.getByText("Close subject"));
    fireEvent.click(screen.getByText("Map parcel clear"));

    fireEvent.click(screen.getByText("Map delivery"));
    expect(await screen.findByText("Punto di attacco PDC-1")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Map white"));
    expect(await screen.findByText("Perdita")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Map dui"));
    expect(await screen.findByText("Azienda")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Map other"));

    fireEvent.click(screen.getByRole("button", { name: /Distretto 1/i }));
    await waitFor(() => expect(mocks.catastoGetDistrettoGeojson).toHaveBeenCalledWith("token", "d1"));
    const allButtons = screen.getAllByRole("button", { name: "Tutti" });
    fireEvent.click(allButtons[allButtons.length - 1]);
    fireEvent.change(screen.getByLabelText("Cerca distretto"), { target: { value: "sud" } });
    expect(screen.getByRole("button", { name: /Distretto 2/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Aggiorna cache" })[0]);
    await waitFor(() => expect(mocks.storeGisTileRevision).toHaveBeenCalledWith("rev-1"));
    fireEvent.click(screen.getByText("Export geojson"));
    await waitFor(() => expect(mocks.catastoGisExport).toHaveBeenCalledWith("token", ["parcel-1"], "geojson"));

    fireEvent.click(screen.getByRole("button", { name: /Vista/ }));
    expect(screen.getByText("Vista estesa GIS")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Vista estesa GIS")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Apri Console GIS" }));
    expect(screen.getByRole("button", { name: "Chiudi strumenti GIS" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi strumenti GIS" }));
    expect(screen.getByRole("button", { name: "Apri Console GIS" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Apri Console GIS" }));
    fireEvent.click(screen.getByText("Draw polygon"));
    expect(screen.getByRole("button", { name: "Apri Console GIS" })).toHaveAttribute("aria-expanded", "false");
  });

  test("imports, edits, persists and removes workspace layers", async () => {
    render(<CatastoGisPage />);
    await screen.findByRole("heading", { name: "GIS" });

    const file = { name: "selezione.xlsx", arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) } as unknown as File;
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    expect((await screen.findAllByText("selezione.xlsx")).length).toBeGreaterThan(0);
    expect(screen.getByText("Bozza")).toBeInTheDocument();
    const nameInput = screen.getByPlaceholderText("Nome layer");
    fireEvent.change(nameInput, { target: { value: "Layer importato" } });
    const colorInput = document.querySelector('input[title="Colore layer"]') as HTMLInputElement;
    fireEvent.change(colorInput, { target: { value: "#123456" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Riempimento" })[0]);
    const sliders = screen.getAllByRole("slider");
    fireEvent.change(sliders[2], { target: { value: "75" } });
    fireEvent.click(screen.getByRole("button", { name: "Centra" }));
    fireEvent.click(screen.getByRole("button", { name: "Salva permanentemente" }));
    await waitFor(() => expect(mocks.catastoGisCreateSavedSelection).toHaveBeenCalled());

    expect(await screen.findByText("Salvato")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Nome layer"), { target: { value: "Layer aggiornato" } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna metadati salvati" }));
    await waitFor(() => expect(mocks.catastoGisUpdateSavedSelection).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Rimuovi dalla mappa" }));

    fireEvent.click(screen.getByRole("button", { name: "Aggiungi in mappa" }));
    await waitFor(() => expect(mocks.catastoGisGetSavedSelection).toHaveBeenCalledWith("token", "saved-1"));
    fireEvent.click(screen.getByRole("button", { name: "Porta in primo piano" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Riempimento" }).at(-1)!);
    const archiveSlider = screen.getAllByRole("slider").at(-1)!;
    fireEvent.change(archiveSlider, { target: { value: "65" } });
    fireEvent.blur(document.querySelector('input[title="Modifica colore"]') as HTMLInputElement, { target: { value: "#ABCDEF" } });
    fireEvent.click(screen.getByRole("button", { name: "Rimuovi" }));
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(mocks.catastoGisDeleteSavedSelection).toHaveBeenCalledWith("token", "saved-1"));
  });

  test("renders the workspace layer fill toggle as on until an imported layer explicitly disables it", async () => {
    render(<CatastoGisPage />);
    await screen.findByRole("heading", { name: "GIS" });
    const file = { name: "riempimento.xlsx", arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) } as unknown as File;
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
    expect((await screen.findAllByText("riempimento.xlsx")).length).toBeGreaterThan(0);
    const toggleBase = "mb-2.5 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-all";
    const expectFill = (enabled: boolean) => {
      const toggle = screen.getAllByRole("button", { name: "Riempimento" })[0];
      expect(toggle.className).toBe(`${toggleBase} ${enabled ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-white text-gray-500 hover:border-emerald-100 hover:text-emerald-700"}`);
      expect(toggle.firstElementChild?.className).toBe(`h-1.5 w-1.5 rounded-full transition-colors ${enabled ? "bg-emerald-400" : "bg-gray-300"}`);
      expect(toggle.textContent).toBe("Riempimento");
    };
    const importedLayerFill = () => (mocks.mapProps.overlayLayers as Array<{ source_filename?: string; showFill?: boolean }>).find((layer) => layer.source_filename === "riempimento.xlsx")?.showFill;
    expect(importedLayerFill()).toBeUndefined();
    expectFill(true);
    fireEvent.click(screen.getAllByRole("button", { name: "Riempimento" })[0]);
    expect(importedLayerFill()).toBe(false);
    expectFill(false);
    fireEvent.click(screen.getAllByRole("button", { name: "Riempimento" })[0]);
    expect(importedLayerFill()).toBe(true);
    expectFill(true);
  });

  test("governs a missing session and empty selection without calling protected APIs", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    mocks.selectionResult = { particelle: [], n_particelle: 0, truncated: false };
    render(<CatastoGisPage />);
    await screen.findByRole("heading", { name: "GIS" });

    fireEvent.click(screen.getAllByRole("button", { name: "Aggiorna cache" })[0]);
    expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Export csv"));
    expect(mocks.catastoGisExport).not.toHaveBeenCalled();

    const file = { name: "vuoto.xlsx", arrayBuffer: vi.fn() } as unknown as File;
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
    expect(await screen.findByText("Sessione non disponibile. Accedi di nuovo.")).toBeInTheDocument();
    expect(file.arrayBuffer).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Map dui"));
    expect(mocks.catastoGisGetDui2026DomandaDetail).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Map parcel incomplete"));
    fireEvent.click(screen.getByRole("button", { name: "ALF 001" }));
    expect(await screen.findByText("Nessun soggetto GAIA collegato a questo identificativo fiscale.")).toBeInTheDocument();
  });

  test("surfaces degraded bootstrap and action failures", async () => {
    mocks.catastoGisListSavedSelections.mockRejectedValueOnce("archive down");
    mocks.catastoGisGetLatestAdeWfsRunStatus.mockRejectedValueOnce("ade down");
    mocks.catastoGisGetDui2026LatestLayer.mockRejectedValueOnce("dui down");
    mocks.catastoGisGetWhiteCompanyReportLayer.mockRejectedValueOnce("white down");
    render(<CatastoGisPage />);
    expect(await screen.findByText("Caricamento layer WhiteCompany fallito")).toBeInTheDocument();

    mocks.catastoGetDistrettoGeojson.mockRejectedValueOnce("focus down");
    fireEvent.click(screen.getByRole("button", { name: /Distretto 1/i }));
    expect(await screen.findByText("Impossibile centrare il distretto selezionato")).toBeInTheDocument();

    mocks.catastoRefreshDeliveryPointsGisCache.mockRejectedValueOnce("cache down");
    fireEvent.click(screen.getAllByRole("button", { name: "Aggiorna cache" })[0]);
    expect(await screen.findByText("Errore aggiornamento cache GIS.")).toBeInTheDocument();

    mocks.catastoGisExport.mockRejectedValueOnce("export down");
    fireEvent.click(screen.getByText("Export xlsx"));
    expect(await screen.findByText("Export fallito")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Export geojson"));
    await waitFor(() => expect(mocks.catastoGisExport).toHaveBeenCalledTimes(2));

    mocks.capacitasGetRptCertificatoLink.mockRejectedValueOnce("capacitas down");
    fireEvent.click(screen.getByText("Map parcel rich"));
    fireEvent.click(screen.getByRole("button", { name: /Apri intestatario su Capacitas/i }));
    expect(await screen.findByText("Errore generazione link Capacitas")).toBeInTheDocument();

    mocks.searchAnagraficaSubjects.mockRejectedValueOnce("subjects down");
    fireEvent.click(screen.getByText("Map parcel incomplete"));
    fireEvent.click(screen.getByRole("button", { name: "ALF 001" }));
    expect(await screen.findByText("Errore apertura dettaglio soggetto")).toBeInTheDocument();

    mocks.catastoGisGetDui2026DomandaDetail.mockRejectedValueOnce("detail down");
    fireEvent.click(screen.getByText("Map dui"));
    expect(await screen.findByText("Caricamento dettaglio DUI 2026 fallito")).toBeInTheDocument();
  });

  test("keeps layer controls synchronized across normal and expanded consoles", async () => {
    render(<CatastoGisPage />);
    await waitFor(() => expect(mocks.catastoListDistretti).toHaveBeenCalled());
    expect(mocks.mapProps.mapLayers).toMatchObject({ showParticelleFill: false });
    expect(screen.getByRole("button", { name: "Riempimento particelle" })).toHaveAttribute("aria-pressed", "false");
    for (const name of ["Distretti", "Aree colorate", "Riempimento particelle", "Punti consegna", "Evidenzia sel."]) {
      fireEvent.click(screen.getByRole("button", { name, exact: true }));
    }
    fireEvent.change(screen.getByRole("slider", { name: "Opacità aree distretto" }), { target: { value: "0.2" } });
    fireEvent.change(screen.getByRole("slider", { name: "Opacità particelle" }), { target: { value: "0.8" } });
    expect(mocks.mapProps.mapLayers).toMatchObject({ showDistretti: false, showDistrettiFill: true, showParticelleFill: true, showDeliveryPoints: false, highlightSelected: false, distrettiOpacity: 0.2, particelleOpacity: 0.8 });
    fireEvent.click(screen.getByRole("button", { name: "Sfondo mappa" }));
    fireEvent.click(screen.getByRole("button", { name: "Vista satellitare", exact: true }));
    expect(mocks.mapProps.basemap).toBe("satellite");
    for (const name of ["A ruolo", "Ruolo inferito", "Tutte"]) fireEvent.click(screen.getByRole("button", { name, exact: true }));
    expect(mocks.mapProps.mapLayers).toMatchObject({ particelleQuickFilter: "all" });
    fireEvent.click(screen.getByRole("button", { name: "Vista estesa" }));
    expect(screen.getByRole("button", { name: "Aree colorate" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(window, { key: "a" });
    expect(screen.getByText("Vista estesa GIS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi", exact: true }));
  });

  test("renders incomplete, historical and inferred parcel records without inventing missing data", async () => {
    render(<CatastoGisPage />);
    const variants = [
      { ...incompleteParticella, nome_comune: null, cod_comune_capacitas: null, num_distretto: null, nome_distretto: null, superficie_grafica_mq: null, source_type: null, missing_reason: null, missing_fields: [], n_anomalie_aperte: null, ha_ruolo_inferito: false, ruolo_summary: null, titolare: null, suppressed: false },
      { ...richParticella, cfm: null, nome_comune: null, subalterno: null, superficie_mq: null, ha_ruolo: false, ha_ruolo_inferito: false, ruolo_summary: null, swapped_capacitas: { source_codice_catastale: "X", source_comune_nome: null, source_foglio: null, source_particella: null, source_subalterno: null }, titolare: { codice_fiscale: null, partita_iva: "PIVA", denominazione: "Impresa", cco: null } },
      { ...incompleteParticella, codice_catastale: "A001", foglio: "1", particella: "", ha_ruolo: true, titolare: { subject_display_name: " ", denominazione: " ", codice_fiscale: " ", partita_iva: null }, swapped_capacitas: {}, ruolo_summary: { ...incompleteParticella.ruolo_summary, anno_tributario_richiesto: null } },
      { ...richParticella, cfm: null, foglio: "", nome_comune: null, codice_catastale: null, titolare: { subject_display_name: "Nome", subject_id: "subject-1" }, ruolo_summary: { ...richParticella.ruolo_summary, items: [{ anno_tributario: 2025, codice_partita: "P", codice_cnc: "C", subalterno: null, coltura: null }] } },
    ];
    for (const parcel of variants) {
      await act(async () => { (mocks.mapProps.onParticellaClick as (value: unknown) => void)(parcel); });
      const close = screen.getByRole("button", { name: "Chiudi dettaglio particella GIS" });
      expect(close).toBeInTheDocument();
      expect(close.closest(".pointer-events-none")).toHaveClass("sm:right-16", "sm:top-3");
      fireEvent.mouseDown(close.parentElement!);
      fireEvent.click(close.parentElement!);
      fireEvent.click(close);
      expect(screen.queryByRole("button", { name: "Chiudi dettaglio particella GIS" })).not.toBeInTheDocument();
    }
  });

  test("supports sparse DUI and delivery-point source records and popup dismissal", async () => {
    render(<CatastoGisPage />);
    await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
    for (const properties of [{}, { domanda_irrigua: 42, intestatario: "Fonte GIS", in_ruolo_2025: true }, { domanda_irrigua: "  " }]) {
      mocks.catastoGisGetDui2026DomandaDetail.mockResolvedValueOnce({ ruolo_summary: { n_righe: 1, n_subalterni: 0, items: [{ codice_partita: "P", codice_cnc: "C", subalterno: null, coltura: null }] } });
      await act(async () => { await (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => Promise<void>)({ layer_key: "dui-2026-live", properties }); });
      const close = screen.getByRole("button", { name: "Chiudi dettaglio domanda DUI 2026" });
      fireEvent.mouseDown(close.parentElement!);
      fireEvent.click(close.parentElement!);
      fireEvent.click(close);
      expect(screen.queryByRole("button", { name: "Chiudi dettaglio domanda DUI 2026" })).not.toBeInTheDocument();
    }
    await act(async () => { (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => void)(null); });
    const point = { id: "pdc-2", punto_consegna_code: "PDC-2", has_meter: false, linked_meter_readings_count: 3, tipologia: "Punto", tipo: "T", cod_cont: "C", photo_ref: "Foto", source_payload_json: { source: "INAZ" } };
    await act(async () => { (mocks.mapProps.onDeliveryPointClick as (value: unknown) => void)(point); });
    expect(screen.getByText(/"source": "INAZ"/)).toBeInTheDocument();
    const close = screen.getByRole("button", { name: "Chiudi dettaglio punto di consegna" });
    fireEvent.mouseDown(close.parentElement!);
    fireEvent.click(close.parentElement!);
    fireEvent.click(close);
    expect(screen.queryByText("Punto di attacco PDC-2")).not.toBeInTheDocument();
  });

  test("loads the map adapter lazily and renders its loading placeholder", async () => {
    expect(await mocks.mapLoader!()).toHaveProperty("default");
    render(<>{mocks.mapLoading!()}</>);
    expect(screen.getByText("Caricamento GIS...")).toBeInTheDocument();
  });

  test("handles sparse WhiteCompany properties and closes without propagating clicks", async () => {
    render(<CatastoGisPage />);
    for (const properties of [{}, { id: 3, external_code: 42, title: " ", created_at: null }]) {
      await act(async () => { (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => void)({ layer_key: "whitecompany-reports", properties }); });
      expect(screen.getByRole("heading", { name: "Segnalazione WhiteCompany" })).toBeInTheDocument();
      const close = screen.getByRole("button", { name: "Chiudi dettaglio segnalazione WhiteCompany" });
      fireEvent.click(close.parentElement!);
      fireEvent.mouseDown(close.parentElement!);
      fireEvent.click(close);
      expect(screen.queryByRole("heading", { name: "Segnalazione WhiteCompany" })).not.toBeInTheDocument();
    }
  });

  test("resolves PIVA owners, ambiguous and unmatched fiscal identifiers", async () => {
    render(<CatastoGisPage />);
    const parcel = { ...richParticella, titolare: { denominazione: "Impresa", partita_iva: "PIVA", codice_fiscale: null, source: "intestatario", titoli: "Proprietario" } };
    await act(async () => { (mocks.mapProps.onParticellaClick as (value: unknown) => void)(parcel); });
    for (const [items, expected] of [
      [[{ id: "resolved", partita_iva: "PIVA", display_name: null }], "Subject resolved"],
      [[{ id: "a", partita_iva: "PIVA" }, { id: "b", codice_fiscale: "PIVA" }], "Identificatore fiscale associato a più soggetti GAIA."],
      [[{ id: "a", codice_fiscale: "DIFFERENTE" }], "Nessun soggetto GAIA trovato"],
    ] as const) {
      mocks.searchAnagraficaSubjects.mockResolvedValueOnce({ items });
      fireEvent.click(screen.getByRole("button", { name: "PIVA" }));
      expect(await screen.findByText(new RegExp(expected))).toBeInTheDocument();
      const close = screen.queryByText("Close subject");
      if (close) fireEvent.click(close);
    }
    mocks.searchAnagraficaSubjects.mockRejectedValueOnce(new Error("Ricerca fallita"));
    fireEvent.click(screen.getByRole("button", { name: "PIVA" }));
    expect(await screen.findByText("Ricerca fallita")).toBeInTheDocument();
  });

  test("renders selected parcel summaries in expanded view and toggles live DUI", async () => {
    mocks.selectionResult = { particelle: [
      { id: "a", nome_comune: "Comune", foglio: "1", particella: "2", subalterno: "3", superficie_mq: 100, ha_anomalie: true },
      { id: "b", superficie_grafica_mq: 50 }, { id: "c" },
    ], n_particelle: 3 };
    render(<CatastoGisPage />);
    await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
    fireEvent.click(screen.getByText("Toggle DUI"));
    expect(mocks.mapProps.mapLayers).toMatchObject({ showDui2026: true });
    fireEvent.click(screen.getByRole("button", { name: "Vista estesa" }));
    fireEvent.click(screen.getByText("Draw polygon"));
    fireEvent.click(screen.getByText("Map draw"));
    expect(await screen.findByText("Particelle Selezionate (3)")).toBeInTheDocument();
    expect(screen.getByText("100 mq")).toBeInTheDocument();
    expect(screen.getByText("50 mq")).toBeInTheDocument();
    expect(screen.getByText("Area ND")).toBeInTheDocument();
  });

  test.each([
    ["a null selection result", null],
    ["an empty selection result", { particelle: [], n_particelle: 0, truncated: false }],
  ])("hides the expanded selected-parcel list for %s and before any drawing", async (_label, selectionResult) => {
    mocks.selectionResult = selectionResult;
    render(<CatastoGisPage />);
    await screen.findByRole("heading", { name: "GIS" });
    fireEvent.click(screen.getByRole("button", { name: "Vista estesa" }));
    expect(screen.queryByText(/Particelle Selezionate/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Map draw"));
    await waitFor(() => expect(mocks.runSelection).toHaveBeenCalled());
    expect(screen.queryByText(/Particelle Selezionate/)).not.toBeInTheDocument();
  });

  test("shows the expanded selected-parcel list only after a drawing with parcels", async () => {
    render(<CatastoGisPage />);
    await screen.findByRole("heading", { name: "GIS" });
    fireEvent.click(screen.getByRole("button", { name: "Vista estesa" }));
    expect(screen.queryByText(/Particelle Selezionate/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Map draw"));
    expect(await screen.findByText("Particelle Selezionate (1)")).toBeInTheDocument();
    fireEvent.click(screen.getAllByText("Clear drawing")[0]);
    await waitFor(() => expect(screen.queryByText(/Particelle Selezionate/)).not.toBeInTheDocument());
  });

  test.each([new Error("Errore rete"), "offline"])("surfaces archive and import failures: %s", async (failure) => {
    render(<CatastoGisPage />);
    await waitFor(() => expect(mocks.catastoGisListSavedSelections).toHaveBeenCalled());
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    const file = { name: "test.xlsx", arrayBuffer: vi.fn().mockRejectedValue(failure) } as unknown as File;
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText(failure instanceof Error ? failure.message : "Import Excel fallito")).toBeInTheDocument();
    mocks.catastoGisGetSavedSelection.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi in mappa" }));
    expect(await screen.findByText(failure instanceof Error ? failure.message : "Caricamento layer fallito")).toBeInTheDocument();
    mocks.catastoGisDeleteSavedSelection.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(mocks.catastoGisDeleteSavedSelection).toHaveBeenCalled());
    expect(await screen.findByText(failure instanceof Error ? failure.message : "Eliminazione layer fallita")).toBeInTheDocument();
    mocks.catastoGisUpdateSavedSelection.mockRejectedValueOnce(failure);
    fireEvent.blur(document.querySelector('input[title="Modifica colore"]') as HTMLInputElement, { target: { value: "#112233" } });
    await waitFor(() => expect(mocks.catastoGisUpdateSavedSelection).toHaveBeenCalled());
    expect(await screen.findByText(failure instanceof Error ? failure.message : "Aggiornamento colore fallito")).toBeInTheDocument();
  });

  test("preserves nullish Excel aliases, falsy values and first-sheet resolution", async () => {
    const firstSheet = { first: true };
    mocks.xlsxRead.mockReturnValue({
      SheetNames: ["First", "Second"],
      Sheets: { First: firstSheet, Second: { ignored: true } },
    });
    mocks.sheetToJson.mockReturnValue([
      {
        comune: 0, Comune: "ignored", COMUNE: "ignored",
        sezione: false, Sezione: "ignored",
        foglio: "", Foglio: "ignored",
        particella: "  ", Particella: "ignored",
        sub: null, Sub: undefined, SUB: 0, subalterno: "ignored",
      },
      {
        comune: null, Comune: "  Titlecase  ", COMUNE: "ignored",
        sezione: undefined, Sezione: null, SEZIONE: " Uppercase ",
        foglio: null, Foglio: undefined, FOGLIO: 9,
        particella: undefined, Particella: false,
        sub: undefined, Sub: null, SUB: null, subalterno: "", Subalterno: "ignored",
      },
      { Subalterno: " final ", COMUNE: "UPPER" },
      {},
    ]);
    render(<CatastoGisPage />);
    const file = { name: "aliases.xlsx", arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) } as unknown as File;
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(mocks.catastoGisResolveRefs).toHaveBeenCalledWith("token", [
      { row_index: 2, comune: "0", sezione: "false", foglio: null, particella: null, sub: "0" },
      { row_index: 3, comune: "Titlecase", sezione: "Uppercase", foglio: "9", particella: "false", sub: null },
      { row_index: 4, comune: "UPPER", sezione: null, foglio: null, particella: null, sub: "final" },
      { row_index: 5, comune: null, sezione: null, foglio: null, particella: null, sub: null },
    ], { includeGeometry: true }));
    expect(mocks.sheetToJson).toHaveBeenCalledWith(firstSheet, { defval: null });
  });

  test("limits Excel references to 5000 rows and preserves their spreadsheet indices", async () => {
    mocks.sheetToJson.mockReturnValue(Array.from({ length: 5002 }, (_, index) => ({
      Comune: "Marrubiu", Foglio: "1", Particella: index,
    })));
    render(<CatastoGisPage />);
    const file = { name: "large.xlsx", arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) } as unknown as File;
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(mocks.catastoGisResolveRefs).toHaveBeenCalled());
    const references = mocks.catastoGisResolveRefs.mock.calls[0][1] as Array<{ row_index: number; particella: string }>;
    expect(references).toHaveLength(5000);
    expect(references[0]).toMatchObject({ row_index: 2, particella: "0" });
    expect(references[4999]).toMatchObject({ row_index: 5001, particella: "4999" });
    expect(mocks.catastoGisResolveRefs.mock.calls[0][2]).toEqual({ includeGeometry: true });
  });

  test("reads Excel aliases lazily and stops at the first non-nullish value", async () => {
    const reads: string[] = [];
    const row = new Proxy({ comune: 0, foglio: "1", particella: "2" }, {
      get(target, key) {
        reads.push(String(key));
        return Reflect.get(target, key);
      },
    });
    mocks.sheetToJson.mockReturnValue([row]);
    render(<CatastoGisPage />);
    const file = { name: "ordered.xlsx", arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) } as unknown as File;
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await waitFor(() => expect(mocks.catastoGisResolveRefs).toHaveBeenCalled());
    expect(reads).toEqual(["comune", "sezione", "Sezione", "SEZIONE", "foglio", "particella", "sub", "Sub", "SUB", "subalterno", "Subalterno"]);
  });

  test("imports alternate Excel headings and reports unmatched, ambiguous and geometry-free rows", async () => {
    render(<CatastoGisPage />);
    mocks.sheetToJson.mockReturnValue([
      { COMUNE: "A", FOGLIO: "1", PARTICELLA: "2", SEZIONE: "B", SUB: "3" },
      { comune: "A", foglio: "1", particella: "2", sezione: "", sub: " " },
      { Comune: "A", Foglio: "1", Particella: "2", Sezione: "B", Sub: "4" },
      { subalterno: "5" }, {},
    ]);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = { name: "test.xlsx", arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) } as unknown as File;
    for (const result of [
      { processed: 5, found: 0, not_found: 5, multiple: 0, invalid: 0, results: [], geojson: null },
      { processed: 5, found: 1, not_found: 4, multiple: 0, invalid: 0, results: [{ esito: "FOUND", particella_id: "a" }], geojson: { type: "FeatureCollection", features: [{ type: "Feature", geometry: null }] } },
      { processed: 5, found: 2, not_found: 1, multiple: 1, invalid: 1, results: [{ esito: "NOT_FOUND" }, { esito: "FOUND", particella_id: "a" }], geojson: featureCollection },
      { processed: 5, found: 4, not_found: 0, multiple: 1, invalid: 0, results: [], geojson: featureCollection },
      { processed: 5, found: 4, not_found: 1, multiple: 0, invalid: 0, results: [], geojson: featureCollection },
    ]) {
      mocks.catastoGisResolveRefs.mockResolvedValueOnce(result);
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => expect(screen.queryByText("Caricamento…")).not.toBeInTheDocument());
      if (!result.found) expect(screen.getByText("Nessuna particella trovata su 5 righe.")).toBeInTheDocument();
      else expect(screen.getAllByText(/Bozza/).length).toBeGreaterThan(0);
    }
    expect(mocks.catastoGisResolveRefs).toHaveBeenCalledWith("token", expect.arrayContaining([expect.objectContaining({ comune: "A", foglio: "1", particella: "2", sub: null })]), { includeGeometry: true });
    const checkboxes = screen.getAllByRole("checkbox", { name: "Visibile" });
    fireEvent.click(checkboxes[1]);
    expect(checkboxes[1]).not.toBeChecked();
    fireEvent.click(checkboxes[1]);
    expect(checkboxes[1]).toBeChecked();
    fireEvent.change(screen.getAllByPlaceholderText("Nome layer")[1], { target: { value: " " } });
    fireEvent.click(screen.getAllByRole("button", { name: "Salva permanentemente" }).find((button) => !(button as HTMLButtonElement).disabled)!);
    expect(await screen.findByText("Inserisci un nome per salvare il layer.")).toBeInTheDocument();
  });

  test("autoloads a saved selection once and keeps archive controls effective before and after loading", async () => {
    window.history.replaceState({}, "", "/catasto/gis?selection=saved-1");
    mocks.catastoGisGetSavedSelection.mockResolvedValue({ ...savedSummary, geojson: null, import_summary: {} });
    render(<CatastoGisPage />);
    expect(await screen.findByText("Layer caricato: Archivio.")).toBeInTheDocument();
    expect(mocks.catastoGisGetSavedSelection).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Rimuovi" }));
    fireEvent.click(screen.getByRole("button", { name: "Riempimento" }));
    await waitFor(() => expect(mocks.catastoGisGetSavedSelection).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Rimuovi" }));
    fireEvent.change(screen.getAllByRole("slider").at(-1)!, { target: { value: "30" } });
    await waitFor(() => expect(mocks.catastoGisGetSavedSelection).toHaveBeenCalledTimes(3));
    fireEvent.blur(document.querySelector('input[title="Modifica colore"]') as HTMLInputElement, { target: { value: "#112233" } });
    await waitFor(() => expect(mocks.catastoGisUpdateSavedSelection).toHaveBeenCalled());
    expect(mocks.mapProps.overlayLayers).toEqual(expect.arrayContaining([expect.objectContaining({ color: "#112233", opacity: 0.3 })]));
    fireEvent.click(screen.getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(screen.queryByPlaceholderText("Nome layer")).not.toBeInTheDocument());
  });

  test.each([new Error("Servizio indisponibile"), "offline"])("preserves error feedback across bootstrap and metadata actions: %s", async (failure) => {
    mocks.catastoListDistretti.mockRejectedValueOnce(failure);
    mocks.catastoGisListSavedSelections.mockRejectedValueOnce(failure);
    mocks.catastoGisGetDui2026LatestLayer.mockRejectedValueOnce(failure);
    mocks.catastoGisGetWhiteCompanyReportLayer.mockRejectedValueOnce(failure);
    render(<CatastoGisPage />);
    await waitFor(() => expect(mocks.catastoGisGetWhiteCompanyReportLayer).toHaveBeenCalled());
    mocks.catastoRefreshDeliveryPointsGisCache.mockResolvedValueOnce({ tile_revision: "rev-2", martin_restarted: false, restart_error: "Martin fermo" });
    fireEvent.click(screen.getAllByRole("button", { name: "Aggiorna cache" })[0]);
    expect(await screen.findByText(/Cache aggiornata, Martin non riavviato/)).toBeInTheDocument();
    mocks.catastoRefreshDeliveryPointsGisCache.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getAllByRole("button", { name: "Aggiorna cache" })[0]);
    await waitFor(() => expect(mocks.catastoRefreshDeliveryPointsGisCache).toHaveBeenCalledTimes(2));
    mocks.catastoGisExport.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByText("Export csv"));
    await waitFor(() => expect(mocks.catastoGisExport).toHaveBeenCalled());
    fireEvent.click(screen.getByText("Export geojson"));
    await waitFor(() => expect(mocks.catastoGisExport).toHaveBeenCalledTimes(2));
    const file = { name: "test.xlsx", arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) } as unknown as File;
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await screen.findByText("Bozza");
    mocks.catastoGisCreateSavedSelection.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByRole("button", { name: "Salva permanentemente" }));
    expect((await screen.findAllByText(failure instanceof Error ? failure.message : "Salvataggio layer fallito")).length).toBeGreaterThan(0);
    mocks.catastoGisCreateSavedSelection.mockResolvedValueOnce({ ...savedSummary, geojson: null });
    fireEvent.click(screen.getByRole("button", { name: "Salva permanentemente" }));
    await screen.findByText("Salvato");
    fireEvent.change(screen.getByPlaceholderText("Nome layer"), { target: { value: "" } });
    mocks.catastoGisUpdateSavedSelection.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna metadati salvati" }));
    expect((await screen.findAllByText(failure instanceof Error ? failure.message : "Aggiornamento layer fallito")).length).toBeGreaterThan(0);
    expect(mocks.catastoGisUpdateSavedSelection).toHaveBeenCalledWith("token", "saved-1", expect.objectContaining({ name: undefined }));
    mocks.capacitasGetRptCertificatoLink.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByText("Map parcel rich"));
    fireEvent.click(screen.getByRole("button", { name: /Apri intestatario su Capacitas/i }));
    await waitFor(() => expect(mocks.capacitasGetRptCertificatoLink).toHaveBeenCalled());
    mocks.catastoGisGetDui2026DomandaDetail.mockRejectedValueOnce(failure);
    fireEvent.click(screen.getByText("Map dui"));
    await waitFor(() => expect(mocks.catastoGisGetDui2026DomandaDetail).toHaveBeenCalled());
  });

  test("clears district search, expands its list and toggles its parcel detail", async () => {
    mocks.catastoListDistretti.mockResolvedValue([{ id: "a", num_distretto: "A" }, { id: "b", num_distretto: "B" }]);
    render(<CatastoGisPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Distretto A/ }));
    await waitFor(() => expect(mocks.catastoGetDistrettoGeojson).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Mostra riempimento particelle" }));
    expect(mocks.mapProps.mapLayers).toMatchObject({ showParticelleFill: true });
    fireEvent.click(screen.getByRole("button", { name: /Distretti irrigui/ }));
    fireEvent.click(screen.getByRole("button", { name: /Distretti irrigui/ }));
    fireEvent.change(screen.getByPlaceholderText("Cerca per numero o nome"), { target: { value: "B" } });
    fireEvent.click(screen.getByRole("button", { name: "Pulisci filtro distretti" }));
    expect(screen.getByPlaceholderText("Cerca per numero o nome")).toHaveValue("");
  });

  test("dismisses parcel help and delivery-point overlays through their backdrop", async () => {
    render(<CatastoGisPage />);
    fireEvent.click(screen.getByText("Map parcel rich"));
    fireEvent.click(screen.getByRole("button", { name: /Approfondisci come e stato determinato/ }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi", exact: true }));
    expect(screen.queryByText("Approfondimento ruolo")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Map delivery"));
    const close = screen.getByRole("button", { name: "Chiudi dettaglio punto di consegna" });
    fireEvent.click(close.closest(".absolute.inset-0")!);
    expect(screen.queryByRole("button", { name: "Chiudi dettaglio punto di consegna" })).not.toBeInTheDocument();
  });

  test.each([null, { type: "FeatureCollection", features: [] }, { type: "FeatureCollection", features: [
    { ...featureCollection.features[0], properties: { category: "geometrie_variate", geometry_source: "gaia", particella_id: "p1" } },
    { ...featureCollection.features[0], properties: { category: "nuove_in_ade" } },
    { ...featureCollection.features[0], properties: { category: "unknown" } },
    { ...featureCollection.features[0], properties: null },
  ] }])("handles completed AdE previews with absent or mixed geometries", async (geojson) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.catastoGisGetLatestAdeWfsRunStatus.mockResolvedValue({ ...adeRun, status: "queued" });
    mocks.catastoGisGetAdeWfsRunStatus.mockResolvedValue(adeRun);
    mocks.catastoGisGetAdeAlignmentReport.mockResolvedValue({ ...adeReport, geojson });
    const view = render(<CatastoGisPage />);
    await screen.findByText("In coda");
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi in mappa" }));
    await screen.findByText("Layer caricato: Archivio.");
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(screen.getByText(/Run comprensorio AdE completato/)).toBeInTheDocument();
    const layers = mocks.mapProps.overlayLayers as Array<{ layer_key: string; geojson: { features: Array<{ properties: { __overlayColor: string } }> } }>;
    expect(layers.some((layer) => layer.layer_key.startsWith("ade-preview"))).toBe(Boolean(geojson?.features.length));
    if (geojson?.features.length) expect(layers.find((layer) => layer.layer_key.startsWith("ade-preview"))!.geojson.features[0].properties.__overlayColor).toBe("#1D4ED8");
    view.unmount();
    vi.useRealTimers();
  });

  test.each(["failed", "failed-empty", "processing", "error", "string-error"])("handles AdE polling state %s", async (status) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.catastoGisGetLatestAdeWfsRunStatus.mockResolvedValue({ ...adeRun, status: "queued" });
    if (status === "error") mocks.catastoGisGetAdeWfsRunStatus.mockRejectedValue(new Error("Polling error"));
    else if (status === "string-error") mocks.catastoGisGetAdeWfsRunStatus.mockRejectedValue("offline");
    else mocks.catastoGisGetAdeWfsRunStatus.mockResolvedValue({ ...adeRun, status: status === "failed-empty" ? "failed" : status, error: status === "failed" ? "Run fallito" : null });
    const view = render(<CatastoGisPage />);
    await screen.findByText("In coda");
    await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(mocks.catastoGisGetAdeWfsRunStatus).toHaveBeenCalled();
    view.unmount();
    vi.useRealTimers();
  });

  test("polls an active AdE run to completion", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const queued = { ...adeRun, status: "queued", progress_phase: "queued", progress_percent: 0, completed_at: null };
    mocks.catastoGisGetLatestAdeWfsRunStatus.mockResolvedValueOnce(queued);
    mocks.catastoGisGetAdeWfsRunStatus.mockResolvedValueOnce(adeRun);
    render(<CatastoGisPage />);
    await screen.findByText("In coda");
    await vi.advanceTimersByTimeAsync(2500);
    await waitFor(() => expect(mocks.catastoGisGetAdeWfsRunStatus).toHaveBeenCalledWith("token", adeRun.run_id));
    expect(await screen.findByText(/Run comprensorio AdE completato/)).toBeInTheDocument();
    vi.useRealTimers();
  });

  test("keeps panel event boundaries fail-closed without a session or a loaded selection", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    mocks.selectionResult = null;
    render(<CatastoGisPage />);
    expect(screen.queryByText("Selection panel")).not.toBeInTheDocument();
    expect(mocks.mapProps.selectedIds).toEqual([]);
    await act(async () => {
      await mocks.whiteProps.onLoadLayer();
      mocks.districtProps.onSelectDistretto({ id: "d1", num_distretto: "1" } as never);
      mocks.archiveProps.onRemoveLoaded("missing");
    });
    expect(mocks.catastoGisGetWhiteCompanyReportLayer).not.toHaveBeenCalled();
    expect(mocks.catastoGetDistrettoGeojson).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Map parcel rich"));
    fireEvent.click(screen.getByRole("button", { name: /Apri intestatario su Capacitas/ }));
    expect(mocks.capacitasGetRptCertificatoLink).not.toHaveBeenCalled();
  });

  test("reports district request failures and incomplete owner identifiers", async () => {
    mocks.catastoGetDistrettoGeojson.mockRejectedValueOnce(new Error("Distretto non disponibile"));
    render(<CatastoGisPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Distretto 1/ }));
    expect(await screen.findByText("Distretto non disponibile")).toBeInTheDocument();
    await act(async () => {
      (mocks.mapProps.onParticellaClick as (value: unknown) => void)({ ...richParticella, titolare: { cco: " ", codice_fiscale: " ", denominazione: " ", subject_display_name: " " } });
    });
    fireEvent.click(screen.getByRole("button", { name: /Apri intestatario su Capacitas/ }));
    expect(mocks.capacitasGetRptCertificatoLink).not.toHaveBeenCalled();
    const fiscalButton = document.querySelector('button.font-mono');
    expect(fiscalButton).not.toBeNull();
    fireEvent.click(fiscalButton!);
    expect(await screen.findByText("Nessun soggetto GAIA collegato a questo identificativo fiscale.")).toBeInTheDocument();
    expect(mocks.searchAnagraficaSubjects).not.toHaveBeenCalled();
  });

  test("renders missing role identifiers, campaign anomalies and unreconciled owners", async () => {
    render(<CatastoGisPage />);
    await act(async () => {
      (mocks.mapProps.onParticellaClick as (value: unknown) => void)({
        ...richParticella, titolare: null,
        anomalie_aperte: [{ id: "campaign", tipo: "chiave", severita: "warning", descrizione: null, anno_campagna: 2025 }],
        ruolo_summary: { ...richParticella.ruolo_summary, items: [{ anno_tributario: 2025, domanda_irrigua: "D-12", subalterno: null, codice_partita: null }] },
      });
    });
    expect(screen.getByText("Anno ruolo 2025")).toBeInTheDocument();
    expect(screen.getByText("Particella a ruolo, ma titolare non ancora riconciliato nel GIS.")).toBeInTheDocument();
    expect(screen.getByText("Domanda D-12")).toBeInTheDocument();
    expect(screen.getByText("Sub ND")).toBeInTheDocument();
    expect(screen.getByText("chiave")).toBeInTheDocument();
    const detail = await mocks.catastoGisGetDui2026DomandaDetail();
    mocks.catastoGisGetDui2026DomandaDetail.mockResolvedValueOnce({ ...detail, ruolo_summary: { ...detail.ruolo_summary, items: [{ ...detail.ruolo_summary.items[0], coltura: "Riso" }] } });
    fireEvent.click(screen.getByText("Map dui"));
    expect(await screen.findByText(/Riso/)).toBeInTheDocument();
  });

  describe("R189 DUI 2026 popup characterization", () => {
    const openDui = async (properties: Record<string, unknown>) => {
      await act(async () => { await (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => Promise<void>)({ layer_key: "dui-2026-live", properties }); });
      const close = screen.getByRole("button", { name: "Chiudi dettaglio domanda DUI 2026" });
      const popup = close.closest(".pointer-events-none") as HTMLElement;
      return { close, popup };
    };

    test("renders the full DUI detail popup with ruolo summary", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
      const { popup } = await openDui({ domanda_irrigua: "DUI-1", __overlayColor: "#123456", coltura: "Mais" });
      expect(popup.className).toBe("pointer-events-none absolute inset-x-3 bottom-3 z-30 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-24 sm:w-[390px]");
      expect((popup.querySelector("span.rounded-full.h-3") as HTMLElement).style.backgroundColor).toBe("rgb(18, 52, 86)");
      expect(screen.getByText("In ruolo 2025").className).toContain("bg-emerald-100 text-emerald-700");
      expect(popup.textContent).toBe("DUI DUI-1In ruolo 2025AziendacloseColturaMaisSuperficie grafica1000 mqContatoreSiTelerilev.NoDati domandaCF: CFTipo: AData: 2026-01-01Poligoni: 1Telefono: 123Ruolo 20251 quote · 1 subNota1 ha irrigati20,00 €Manut.5,00 €Irrig.10,00 €Istr.5,00 €Sub 2Anno 2025Partita NDIrrigata: 1 haCatastale: -Totale: 20,00 €");
    });

    test("renders feature fallbacks while the detail is loading", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
      let resolveDetail: (value: unknown) => void = () => undefined;
      mocks.catastoGisGetDui2026DomandaDetail.mockReturnValueOnce(new Promise((resolve) => { resolveDetail = resolve; }));
      act(() => { void (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => Promise<void>)({ layer_key: "dui-2026-live", properties: { domanda_irrigua: "DUI-9", intestatario: "Fonte GIS", sup_grafica_mq: 2500, contatore: "No", telerilev: "Si", codice_fiscale: "CFX", tipo_domanda: "B", data_domanda: "2026-02-02" } }); });
      const popup = screen.getByRole("button", { name: "Chiudi dettaglio domanda DUI 2026" }).closest(".pointer-events-none") as HTMLElement;
      expect(screen.getByText("Non in ruolo 2025").className).toContain("bg-amber-100 text-amber-700");
      expect((popup.querySelector("span.rounded-full.h-3") as HTMLElement).style.backgroundColor).toBe("rgb(15, 118, 110)");
      expect(popup.textContent).toBe("DUI DUI-9Non in ruolo 2025Fonte GIScloseColtura-Superficie grafica2500 mqContatoreNoTelerilev.SiDati domandaCF: CFXTipo: BData: 2026-02-02Poligoni: 1Ruolo 2025Caricamento riepilogo ruolo…- irrigati-");
      await act(async () => { resolveDetail({ domanda_irrigua: "DUI-9", sup_grafica_mq_totale: null, ruolo_summary: null }); });
      expect(popup.textContent).toBe("DUI DUI-9Non in ruolo 2025Fonte GIScloseColtura-Superficie grafica2500 mqContatoreNoTelerilev.SiDati domandaCF: CFXTipo: BData: 2026-02-02Poligoni: 1Ruolo 2025Nessuna riga ruolo 2025 collegata- irrigati-");
    });

    test("falls back to feature properties when the detail lacks domanda and intestatario", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
      mocks.catastoGisGetDui2026DomandaDetail.mockResolvedValueOnce({ domanda_irrigua: null, intestatario: null, in_ruolo_2025: null, ruolo_summary: null });
      const { popup } = await openDui({ domanda_irrigua: "DUI-5", intestatario: "Fonte GIS", in_ruolo_2025: true });
      expect(mocks.catastoGisGetDui2026DomandaDetail).toHaveBeenCalledWith("token", "DUI-5");
      expect(screen.getByText("DUI DUI-5")).toBeInTheDocument();
      expect(screen.getByText("Fonte GIS")).toBeInTheDocument();
      expect(screen.getByText("In ruolo 2025").className).toContain("bg-emerald-100 text-emerald-700");
      expect(popup.textContent).toContain("Nessuna riga ruolo 2025 collegata");
    });

    test("renders sparse feature values without a detail request", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
      const { popup, close } = await openDui({ domanda_irrigua: " ", in_ruolo_2025: true });
      expect(mocks.catastoGisGetDui2026DomandaDetail).not.toHaveBeenCalled();
      expect(popup.textContent).toBe("DUI  In ruolo 2025Domanda irriguacloseColtura-Superficie grafica-Contatore-Telerilev.-Dati domandaCF: -Tipo: -Data: -Poligoni: 1Ruolo 2025Nessuna riga ruolo 2025 collegata- irrigati-");
      fireEvent.click(close);
      expect(screen.queryByRole("button", { name: "Chiudi dettaglio domanda DUI 2026" })).not.toBeInTheDocument();
    });
  });
  describe("R189 WhiteCompany popup characterization", () => {
    const openWhite = async (properties: Record<string, unknown>) => {
      await act(async () => { await (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => Promise<void>)({ layer_key: "whitecompany-reports", properties }); });
      const close = screen.getByRole("button", { name: "Chiudi dettaglio segnalazione WhiteCompany" });
      const popup = close.closest(".pointer-events-none") as HTMLElement;
      return popup;
    };

    test("renders every WhiteCompany report field and the detail link", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetWhiteCompanyReportLayer).toHaveBeenCalled());
      const popup = await openWhite({ id: " white-7 ", report_number: "W-7", external_code: "EXT-7", title: " Perdita condotta ", status: "closed", tipologia: "guasto", operatore: "Mario", area_code: "A1", description: "Descrizione lunga", assigned_responsibles: "Tecnico", created_at: "2026-08-01T10:30:00" });
      expect(popup.textContent).toBe("W-7closedPerdita condotta01/08/2026, 10:30 · guastocloseOperatoreMarioAreaA1DescrizioneDescrizione lungaResponsabili: TecnicoApri dettaglio segnalazione");
      expect(screen.getByRole("link", { name: "Apri dettaglio segnalazione" })).toHaveAttribute("href", "/operazioni/segnalazioni/white-7");
    });

    test("renders WhiteCompany fallbacks for sparse and blank properties", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetWhiteCompanyReportLayer).toHaveBeenCalled());
      let popup = await openWhite({ external_code: 42, title: "   ", description: null, area_code: "" });
      expect(popup.textContent).toBe("42openSegnalazione WhiteCompany- · Tipologia NDcloseOperatoreOperatore NDArea-");
      expect(screen.queryByRole("link", { name: "Apri dettaglio segnalazione" })).not.toBeInTheDocument();
      popup = await openWhite({});
      expect(popup.textContent).toBe("Segnalazione WhiteopenSegnalazione WhiteCompany- · Tipologia NDcloseOperatoreOperatore NDArea-");
    });
  });

  describe("R225 render condition characterization", () => {
    const banners = () => ({
      error: document.querySelector("div.top-\\[118px\\]"),
      info: document.querySelector("div.border-amber-200.bg-amber-50\\/95"),
    });
    const parcelPopup = () => screen.getByRole("button", { name: "Chiudi dettaglio particella GIS" }).closest("[data-gis-parcel-panel]") as HTMLElement;
    const openParcel = async (parcel: unknown) => {
      await act(async () => { (mocks.mapProps.onParticellaClick as (value: unknown) => void)(parcel); });
      return parcelPopup();
    };
    const roleBadge = (popup: HTMLElement) => popup.querySelector("p.truncate.text-sm")!.nextElementSibling as HTMLElement;

    test("shows the first available error before info and nothing otherwise", async () => {
      mocks.selectionError = "Selezione fallita";
      mocks.catastoListDistretti.mockRejectedValueOnce(new Error("Distretti giu"));
      const view = render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoListDistretti).toHaveBeenCalled());
      await waitFor(() => expect(banners().error?.textContent).toBe("Selezione fallita"));
      expect(banners().error?.className).toBe("absolute left-4 right-4 top-[118px] z-20 rounded-xl border border-red-200 bg-red-50/95 px-3 py-2 text-sm font-medium text-red-700 shadow-xl backdrop-blur lg:right-[452px]");
      expect(banners().info).toBeNull();
      view.unmount();

      mocks.selectionError = null;
      mocks.catastoListDistretti.mockRejectedValueOnce(new Error("Distretti giu"));
      const second = render(<CatastoGisPage />);
      await waitFor(() => expect(banners().error?.textContent).toBe("Distretti giu"));
      mocks.catastoGisExport.mockRejectedValueOnce(new Error("Export giu"));
      fireEvent.click(screen.getByText("Export csv"));
      await waitFor(() => expect(banners().error?.textContent).toBe("Export giu"));
      second.unmount();

      const third = render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetWhiteCompanyReportLayer).toHaveBeenCalled());
      expect(banners().error).toBeNull();
      expect(banners().info).toBeNull();
      fireEvent.click(screen.getAllByRole("button", { name: "Aggiorna cache" })[0]);
      await waitFor(() => expect(banners().info?.textContent).toBe("Cache GIS aggiornata e Martin riavviato. Le tile della mappa vengono ricaricate."));
      expect(banners().info?.className).toBe("absolute bottom-4 left-4 right-4 z-20 rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-2 text-sm font-medium text-amber-700 shadow-xl backdrop-blur lg:right-[452px]");
      expect(banners().error).toBeNull();
      third.unmount();
    });

    test("renders the expanded backdrop and header together, in order, only when expanded", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoListDistretti).toHaveBeenCalled());
      const frame = screen.getByTestId("map").closest(".gis-map-grid")!.firstElementChild as HTMLElement;
      expect(frame.className).toBe("h-full bg-[#101b17]");
      expect(Array.from(frame.children).map((child) => child.className)).toEqual(["h-full"]);
      fireEvent.click(screen.getByRole("button", { name: "Vista estesa" }));
      expect(frame.className).toBe("fixed inset-0 z-50 flex flex-col");
      const [backdrop, header, body] = Array.from(frame.children) as HTMLElement[];
      expect(frame.children).toHaveLength(3);
      expect(backdrop.className).toBe("absolute inset-0 bg-black/50");
      expect(header.textContent).toContain("Vista estesa GISPremi Esc per uscire");
      expect(header.querySelector("#gis-expanded-toolbar-tools")).not.toBeNull();
      expect(body.className).toBe("relative pointer-events-none flex min-h-0 flex-1 gap-3 p-3");
      fireEvent.click(backdrop);
      expect(frame.className).toBe("h-full bg-[#101b17]");
      expect(frame.children).toHaveLength(1);
    });

    test("keeps the same map instance mounted while opening and closing the expanded view", async () => {
      mocks.mapLifecycle.mounts = 0;
      mocks.mapLifecycle.unmounts = 0;
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoListDistretti).toHaveBeenCalled());
      const map = screen.getByTestId("map");
      expect(mocks.mapLifecycle).toEqual({ mounts: 1, unmounts: 0 });
      fireEvent.click(screen.getByRole("button", { name: "Vista estesa" }));
      expect(screen.getByText("Vista estesa GIS")).toBeInTheDocument();
      expect(screen.getByTestId("map")).toBe(map);
      fireEvent.click(screen.getByRole("button", { name: "Chiudi", exact: true }));
      expect(screen.queryByText("Vista estesa GIS")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Vista estesa" }));
      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => expect(screen.queryByText("Vista estesa GIS")).not.toBeInTheDocument());
      expect(screen.getByTestId("map")).toBe(map);
      expect(mocks.mapLifecycle).toEqual({ mounts: 1, unmounts: 0 });
    });

    test("renders both incomplete-key panels adjacent and in order only for incomplete keys", async () => {
      render(<CatastoGisPage />);
      let popup = await openParcel({ ...incompleteParticella, missing_fields: ["foglio"] });
      const record = Array.from(popup.querySelectorAll("div")).find((node) => node.textContent?.startsWith("Dati record cat_particella") && node.className.includes("border-fuchsia-200")) as HTMLElement;
      expect(record).toBeDefined();
      const warning = record.nextElementSibling as HTMLElement;
      expect(warning.className).toBe("mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-950");
      expect(warning.textContent).toBe("Record GIS incompletoQuesto poligono e presente nel layer GIS ma non ha ancora una chiave catastale completa.Ruolo, titolare, distretto e scheda particella possono risultare assenti o non riconciliati finche il record non viene riallineato.Campi mancanti: foglioSorgente: catastoRuolo: inferito");
      expect(record.previousElementSibling?.className).toBe("mt-3 grid grid-cols-2 gap-2 text-xs");
      popup = await openParcel(richParticella);
      expect(popup.textContent).not.toContain("Dati record cat_particella");
      expect(popup.textContent).not.toContain("Record GIS incompleto");
      expect(popup.querySelector(".border-fuchsia-200")).toBeNull();
    });

    test.each([
      ["catastale", { superficie_mq: 12345.5, superficie_grafica_mq: 1200 }, "Superficie", "12.345,5 mq"],
      ["grafica fallback", { superficie_mq: null, superficie_grafica_mq: 0 }, "Superficie grafica", "0 mq"],
      ["assente", { superficie_mq: undefined, superficie_grafica_mq: null }, "Superficie grafica", "- mq"],
    ])("renders the popup surface tile: %s", async (_name, surfaces, label, value) => {
      render(<CatastoGisPage />);
      const popup = await openParcel({ ...richParticella, ...surfaces });
      const labelNode = Array.from(popup.querySelectorAll("div.uppercase")).find((node) => node.textContent?.startsWith("Superficie")) as HTMLElement;
      expect(labelNode.textContent).toBe(label);
      expect(labelNode.nextElementSibling?.className).toBe("mt-1 font-semibold text-slate-800");
      expect(labelNode.nextElementSibling?.textContent).toBe(value);
    });

    test("labels the owner fiscal button with CF first, then P.IVA, and omits it otherwise", async () => {
      render(<CatastoGisPage />);
      const fiscalRow = (popup: HTMLElement) => popup.querySelector("div.mt-1.flex.flex-wrap.text-\\[11px\\]") as HTMLElement;
      const base = { denominazione: "Impresa", cco: null, subject_id: "subject-9", titoli: "Proprietario" };
      let popup = await openParcel({ ...richParticella, titolare: { ...base, codice_fiscale: "CF123", partita_iva: "PIVA9" } });
      expect(fiscalRow(popup).textContent).toBe("CF CF123Proprietario");
      expect(fiscalRow(popup).children).toHaveLength(2);
      expect(fiscalRow(popup).querySelectorAll("button")).toHaveLength(1);
      popup = await openParcel({ ...richParticella, titolare: { ...base, codice_fiscale: "", partita_iva: "PIVA9" } });
      expect(fiscalRow(popup).textContent).toBe("P.IVA PIVA9Proprietario");
      expect(fiscalRow(popup).children).toHaveLength(2);
      popup = await openParcel({ ...richParticella, titolare: { ...base, codice_fiscale: null, partita_iva: null, titoli: null } });
      expect(fiscalRow(popup).textContent).toBe("");
      expect(fiscalRow(popup).children).toHaveLength(0);
      let resolveSearch: (value: unknown) => void = () => undefined;
      mocks.searchAnagraficaSubjects.mockReturnValueOnce(new Promise((resolve) => { resolveSearch = resolve; }));
      popup = await openParcel({ ...richParticella, titolare: { denominazione: "Impresa", codice_fiscale: null, partita_iva: "PIVA9" } });
      fireEvent.click(screen.getByRole("button", { name: "PIVA9" }));
      expect(fiscalRow(popup).textContent).toBe("P.IVA Apertura...");
      expect(screen.getByRole("button", { name: "Apertura..." })).toBeDisabled();
      await act(async () => { resolveSearch({ items: [] }); });
      expect(fiscalRow(popup).textContent).toBe("P.IVA PIVA9");
    });

    test("derives the inferred role badge from a non-exact source mode", async () => {
      render(<CatastoGisPage />);
      const parcel = { ...richParticella, ha_ruolo: false, ha_ruolo_inferito: false, titolare: null };
      const cases: Array<[unknown, string, string]> = [
        [{ ...richParticella.ruolo_summary, source_mode: "subject_comune_fallback" }, "Ruolo inferito", "Particella a ruolo, ma titolare non ancora riconciliato nel GIS."],
        [{ ...richParticella.ruolo_summary, source_mode: "exact" }, "Fuori ruolo", "Nessun titolare collegato alla particella."],
        [{ ...richParticella.ruolo_summary, source_mode: undefined }, "Fuori ruolo", "Nessun titolare collegato alla particella."],
        [{ ...richParticella.ruolo_summary, source_mode: "" }, "Fuori ruolo", "Nessun titolare collegato alla particella."],
        [null, "Fuori ruolo", "Nessun titolare collegato alla particella."],
      ];
      for (const [summary, label, owner] of cases) {
        const popup = await openParcel({ ...parcel, ruolo_summary: summary });
        expect(roleBadge(popup).textContent).toBe(label);
        expect(roleBadge(popup).className).toBe(`rounded-full px-2 py-0.5 text-[10px] font-semibold ${label === "Ruolo inferito" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`);
        expect(popup.textContent).toContain(owner);
      }
      const inferred = await openParcel({ ...parcel, ha_ruolo_inferito: true, ruolo_summary: null });
      expect(roleBadge(inferred).textContent).toBe("Ruolo inferito");
      const exact = await openParcel({ ...parcel, ha_ruolo: true, ruolo_summary: { ...richParticella.ruolo_summary, source_mode: "subject_comune_fallback" } });
      expect(roleBadge(exact).textContent).toBe("A ruolo");
      expect(roleBadge(exact).className).toBe("rounded-full px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-700");
    });

    test("requests DUI details with the stringified, trimmed domanda identifier", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
      const click = async (properties: Record<string, unknown>) => {
        await act(async () => { await (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => Promise<void>)({ layer_key: "dui-2026-live", properties }); });
      };
      for (const [domanda, expected] of [[" DUI-3 ", "DUI-3"], [42, "42"], [0, "0"], [false, "false"]] as const) {
        mocks.catastoGisGetDui2026DomandaDetail.mockClear();
        await click({ domanda_irrigua: domanda });
        expect(mocks.catastoGisGetDui2026DomandaDetail).toHaveBeenCalledTimes(1);
        expect(mocks.catastoGisGetDui2026DomandaDetail).toHaveBeenCalledWith("token", expected);
      }
      for (const domanda of [null, undefined, "   "]) {
        mocks.catastoGisGetDui2026DomandaDetail.mockClear();
        await click({ domanda_irrigua: domanda });
        expect(mocks.catastoGisGetDui2026DomandaDetail).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Chiudi dettaglio domanda DUI 2026" })).toBeInTheDocument();
      }
    });
  });
  describe("H03 error fallback characterization", () => {
    const banner = () => document.querySelector("div.top-\\[118px\\]")?.textContent ?? null;
    const failures = [
      ["Error", (site: string) => new Error(`${site} boom`), (site: string) => `${site} boom`],
      ["non-Error", (site: string) => `${site} offline`, (_site: string, fallback: string) => fallback],
    ] as const;

    test.each(failures)("surfaces bootstrap failures with an %s rejection", async (_kind, reject, expected) => {
      mocks.catastoListDistretti.mockRejectedValueOnce(reject("distretti"));
      mocks.catastoGisGetDui2026LatestLayer.mockRejectedValueOnce(reject("dui-layer"));
      mocks.catastoGisGetWhiteCompanyReportLayer.mockRejectedValueOnce(reject("white"));
      render(<CatastoGisPage />);
      await waitFor(() => expect(banner()).toBe(expected("distretti", "Caricamento distretti fallito")));
      await waitFor(() => expect(mocks.duiProps.error).toBe(expected("dui-layer", "Caricamento layer DUI 2026 fallito")));
      await waitFor(() => expect(mocks.whiteProps.error).toBe(expected("white", "Caricamento layer WhiteCompany fallito")));
      expect(screen.getAllByText(expected("white", "Caricamento layer WhiteCompany fallito")).length).toBeGreaterThan(0);
    });

    test.each(failures)("surfaces action failures with an %s rejection", async (_kind, reject, expected) => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetWhiteCompanyReportLayer).toHaveBeenCalled());

      mocks.catastoGetDistrettoGeojson.mockRejectedValueOnce(reject("focus"));
      fireEvent.click(await screen.findByRole("button", { name: /Distretto 1/i }));
      await waitFor(() => expect(banner()).toBe(expected("focus", "Impossibile centrare il distretto selezionato")));

      mocks.catastoRefreshDeliveryPointsGisCache.mockRejectedValueOnce(reject("cache"));
      fireEvent.click(screen.getAllByRole("button", { name: "Aggiorna cache" })[0]);
      await waitFor(() => expect(banner()).toBe(expected("cache", "Errore aggiornamento cache GIS.")));

      mocks.capacitasGetRptCertificatoLink.mockRejectedValueOnce(reject("capacitas"));
      fireEvent.click(screen.getByText("Map parcel rich"));
      fireEvent.click(screen.getByRole("button", { name: /Apri intestatario su Capacitas/i }));
      await waitFor(() => expect(banner()).toBe(expected("capacitas", "Errore generazione link Capacitas")));

      mocks.searchAnagraficaSubjects.mockRejectedValueOnce(reject("subject"));
      fireEvent.click(screen.getByText("Map parcel incomplete"));
      fireEvent.click(screen.getByRole("button", { name: "ALF 001" }));
      expect(await screen.findByText(expected("subject", "Errore apertura dettaglio soggetto"))).toHaveClass("mt-2", "rounded-xl", "border-amber-200");

      mocks.catastoGisGetDui2026DomandaDetail.mockRejectedValueOnce(reject("dui-detail"));
      fireEvent.click(screen.getByText("Map dui"));
      await waitFor(() => expect(banner()).toBe(expected("dui-detail", "Caricamento dettaglio DUI 2026 fallito")));

      const file = { name: "h03.xlsx", arrayBuffer: vi.fn().mockRejectedValue(reject("import")) } as unknown as File;
      fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
      await waitFor(() => expect(banner()).toBe(expected("import", "Import Excel fallito")));

      mocks.catastoGisExport.mockRejectedValueOnce(reject("export"));
      fireEvent.click(screen.getByText("Export csv"));
      await waitFor(() => expect(banner()).toBe(expected("export", "Export fallito")));
    });

    test.each(failures)("surfaces AdE polling failures with an %s rejection", async (_kind, reject, expected) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      mocks.catastoGisGetLatestAdeWfsRunStatus.mockResolvedValue({ ...adeRun, status: "queued" });
      mocks.catastoGisGetAdeWfsRunStatus.mockRejectedValue(reject("polling"));
      const view = render(<CatastoGisPage />);
      await screen.findByText("In coda");
      await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
      await waitFor(() => expect(banner()).toBe(expected("polling", "Polling run AdE fallito.")));
      view.unmount();
      vi.useRealTimers();
    });
  });

  describe("H03b role item header and fiscal button characterization", () => {
    const roleItems = [
      { anno_tributario: 2025, subalterno: "2", coltura: "Mais", codice_partita: "P1" },
      { anno_tributario: 2024, subalterno: null, coltura: null, codice_partita: null },
      { anno_tributario: 2023, subalterno: "", coltura: "", codice_partita: "P3" },
    ];
    const headerHtml = (label: string, year: number) =>
      `<div class="flex items-center justify-between gap-2"><div class="font-semibold text-slate-800">${label}</div><div class="text-[11px] font-medium text-slate-500">Anno ${year}</div></div>`;
    const expectedHeaders = [headerHtml("Sub 2 · Mais", 2025), headerHtml("Sub ND", 2024), headerHtml("Sub ND", 2023)];
    const headers = (popup: HTMLElement) =>
      Array.from(popup.querySelectorAll("div.border-emerald-100.bg-white\\/90 > div.flex.items-center.justify-between")) as HTMLElement[];
    const textNodes = (header: HTMLElement) => Array.from(header.firstElementChild!.childNodes).map((node) => node.textContent);
    const fiscalClass = "font-mono font-semibold text-slate-800 underline underline-offset-2 disabled:cursor-wait disabled:no-underline disabled:opacity-70";

    test("renders identical role item headers in the parcel popup", async () => {
      render(<CatastoGisPage />);
      await act(async () => {
        (mocks.mapProps.onParticellaClick as (value: unknown) => void)({ ...richParticella, ruolo_summary: { ...richParticella.ruolo_summary, items: roleItems } });
      });
      const popup = screen.getByRole("button", { name: "Chiudi dettaglio particella GIS" }).closest("[data-gis-parcel-panel]") as HTMLElement;
      const found = headers(popup);
      expect(found.map((header) => header.outerHTML)).toEqual(expectedHeaders);
      expect(found.map(textNodes)).toEqual([["Sub 2", " · Mais"], ["Sub ND"], ["Sub ND"]]);
      expect(found.map((header) => header.parentElement!.children[1].textContent)).toEqual(["Domanda ND · Partita P1", "Domanda ND", "Domanda ND · Partita P3"]);
    });

    test("renders identical role item headers in the DUI popup", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
      const detail = await mocks.catastoGisGetDui2026DomandaDetail();
      mocks.catastoGisGetDui2026DomandaDetail.mockResolvedValueOnce({ ...detail, ruolo_summary: { ...detail.ruolo_summary, items: roleItems } });
      await act(async () => {
        await (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => Promise<void>)({ layer_key: "dui-2026-live", properties: { domanda_irrigua: "DUI-1" } });
      });
      const popup = screen.getByRole("button", { name: "Chiudi dettaglio domanda DUI 2026" }).closest(".pointer-events-none") as HTMLElement;
      const found = headers(popup);
      expect(found.map((header) => header.outerHTML)).toEqual(expectedHeaders);
      expect(found.map(textNodes)).toEqual([["Sub 2", " · Mais"], ["Sub ND"], ["Sub ND"]]);
      expect(found.map((header) => header.parentElement!.children[1].textContent)).toEqual(["Partita P1", "Partita ND", "Partita P3"]);
    });

    test.each([
      ["CF", { codice_fiscale: " ALF 001 ", partita_iva: "IGNORED" }, " ALF 001 ", "ALF001"],
      ["P.IVA", { codice_fiscale: null, partita_iva: "01234567890" }, "01234567890", "01234567890"],
    ])("renders the %s owner button with its busy state", async (label, fiscal, value, identifier) => {
      let resolveSearch: (value: unknown) => void = () => undefined;
      mocks.searchAnagraficaSubjects.mockReturnValueOnce(new Promise((resolve) => { resolveSearch = resolve; }));
      render(<CatastoGisPage />);
      await act(async () => {
        (mocks.mapProps.onParticellaClick as (value: unknown) => void)({ ...richParticella, titolare: { ...richParticella.titolare, subject_id: null, ...fiscal } });
      });
      const button = document.querySelector("button.font-mono") as HTMLButtonElement;
      expect(document.querySelectorAll("button.font-mono")).toHaveLength(1);
      expect(button.parentElement!.outerHTML).toBe(`<span>${label} <button type="button" class="${fiscalClass}">${value}</button></span>`);
      expect(Array.from(button.parentElement!.childNodes).map((node) => node.textContent)).toEqual([label, " ", value]);

      fireEvent.click(button);
      expect(mocks.searchAnagraficaSubjects).toHaveBeenCalledWith("token", identifier, 20);
      expect(button.parentElement!.outerHTML).toBe(`<span>${label} <button type="button" class="${fiscalClass}" disabled="">Apertura...</button></span>`);
      fireEvent.click(button);
      expect(mocks.searchAnagraficaSubjects).toHaveBeenCalledTimes(1);

      await act(async () => { resolveSearch({ items: [] }); });
      expect(button.parentElement!.outerHTML).toBe(`<span>${label} <button type="button" class="${fiscalClass}">${value}</button></span>`);
      expect(screen.getByText("Nessun soggetto GAIA trovato per questo identificatore fiscale.")).toBeInTheDocument();
    });

    test("renders no owner button without fiscal identifiers", async () => {
      render(<CatastoGisPage />);
      await act(async () => {
        (mocks.mapProps.onParticellaClick as (value: unknown) => void)({ ...richParticella, titolare: { ...richParticella.titolare, codice_fiscale: null, partita_iva: null, titoli: "Proprieta" } });
      });
      expect(document.querySelector("button.font-mono")).toBeNull();
      expect(screen.getByText("Proprieta")).toBeInTheDocument();
    });
  });

  describe("H03c DUI popup field fallback characterization", () => {
    const openDuiWith = async (detail: unknown, properties: Record<string, unknown>) => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
      mocks.catastoGisGetDui2026DomandaDetail.mockResolvedValueOnce(detail);
      await act(async () => {
        await (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => Promise<void>)({ layer_key: "dui-2026-live", properties: { domanda_irrigua: "DUI-7", ...properties } });
      });
      return screen.getByRole("button", { name: "Chiudi dettaglio domanda DUI 2026" }).closest(".pointer-events-none") as HTMLElement;
    };
    const tileValues = (popup: HTMLElement) =>
      Array.from(popup.querySelectorAll("div.grid-cols-2 > div > div.mt-1")).map((node) => node.outerHTML);
    const tile = (value: string) => `<div class="mt-1 font-semibold text-slate-800">${value}</div>`;
    const domandaRow = (popup: HTMLElement) => (popup.querySelector("div.border-cyan-100 > div.mt-2") as HTMLElement).innerHTML;
    const domandaHtml = (cf: string, tipo: string, data: string) =>
      `<span>CF: <span class="font-mono font-semibold">${cf}</span></span><span>Tipo: <span class="font-semibold">${tipo}</span></span>` +
      `<span>Data: <span class="font-semibold">${data}</span></span><span>Poligoni: <span class="font-semibold">1</span></span>`;

    test("keeps non-nullish detail values, including empty strings, over feature properties", async () => {
      const popup = await openDuiWith(
        { domanda_irrigua: "DUI-7", coltura: "", contatore: "CD", telerilev: "TD", codice_fiscale: "CFD", tipo_domanda: "", data_domanda: "2026-03-03", n_poligoni: 1, in_ruolo_2025: false, ruolo_summary: null },
        { coltura: "Fc", contatore: "Fk", telerilev: "Ft", codice_fiscale: "Fcf", tipo_domanda: "Ftd", data_domanda: "Fdd" },
      );
      expect(tileValues(popup)).toEqual([tile(""), tile("-"), tile("CD"), tile("TD")]);
      expect(domandaRow(popup)).toBe(domandaHtml("CFD", "", "2026-03-03"));
    });

    test("falls back to stringified feature properties, then to a dash, when detail values are nullish", async () => {
      const popup = await openDuiWith(
        { domanda_irrigua: "DUI-7", coltura: null, telerilev: null, codice_fiscale: null, tipo_domanda: null, n_poligoni: 1, in_ruolo_2025: false, ruolo_summary: null },
        { coltura: 0, contatore: false, telerilev: null, codice_fiscale: 12, tipo_domanda: "", data_domanda: undefined },
      );
      expect(tileValues(popup)).toEqual([tile("0"), tile("-"), tile("false"), tile("-")]);
      expect(domandaRow(popup)).toBe(domandaHtml("12", "", "-"));
    });

    test("uses stringified feature properties while no detail is loaded", async () => {
      const popup = await openDuiWith(null, { coltura: "Grano", contatore: 3, telerilev: true, codice_fiscale: "CFF", tipo_domanda: "T", data_domanda: "2026-04-04" });
      expect(tileValues(popup)).toEqual([tile("Grano"), tile("-"), tile("3"), tile("true")]);
      expect(domandaRow(popup)).toBe(domandaHtml("CFF", "T", "2026-04-04"));
    });
  });

  describe("H03d expanded layout classes characterization", () => {
    test("switches the four map layout classes together between normal and expanded view", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoListDistretti).toHaveBeenCalled());
      const mapFrame = screen.getByTestId("map").parentElement as HTMLElement;
      const body = mapFrame.parentElement as HTMLElement;
      const frame = body.parentElement as HTMLElement;
      const layoutClasses = () => [frame.className, body.className, mapFrame.className, mocks.mapProps.className];
      expect(frame.parentElement?.className).toBe("gis-map-grid min-h-0 flex-1 overflow-hidden");
      expect(layoutClasses()).toEqual(["h-full bg-[#101b17]", "h-full", "relative h-full", "min-h-0 rounded-none"]);
      fireEvent.click(screen.getByRole("button", { name: "Vista estesa" }));
      expect(layoutClasses()).toEqual([
        "fixed inset-0 z-50 flex flex-col",
        "relative pointer-events-none flex min-h-0 flex-1 gap-3 p-3",
        "pointer-events-auto relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5",
        "min-h-0 h-full rounded-2xl",
      ]);
      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => expect(frame.className).toBe("h-full bg-[#101b17]"));
      expect(layoutClasses()).toEqual(["h-full bg-[#101b17]", "h-full", "relative h-full", "min-h-0 rounded-none"]);
    });
  });

  describe("H03e DUI ruolo badge characterization", () => {
    test("renders the DUI header badge with the full classes and label for both in_ruolo_2025 states", async () => {
      render(<CatastoGisPage />);
      await waitFor(() => expect(mocks.catastoGisGetDui2026LatestLayer).toHaveBeenCalled());
      const openDui = async (properties: Record<string, unknown>, inRuolo: boolean | null) => {
        mocks.catastoGisGetDui2026DomandaDetail.mockResolvedValueOnce({ domanda_irrigua: null, intestatario: null, in_ruolo_2025: inRuolo, ruolo_summary: null });
        await act(async () => { await (mocks.mapProps.onOverlayFeatureClick as (value: unknown) => Promise<void>)({ layer_key: "dui-2026-live", properties }); });
      };
      const badgeOf = (label: string) => screen.getByText(label);
      await openDui({ domanda_irrigua: "DUI-7" }, true);
      expect(badgeOf("In ruolo 2025").tagName).toBe("SPAN");
      expect(badgeOf("In ruolo 2025").className).toBe("rounded-full px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-700");
      expect(badgeOf("In ruolo 2025").previousElementSibling?.textContent).toBe("DUI DUI-7");
      expect(screen.queryByText("Non in ruolo 2025")).not.toBeInTheDocument();
      await openDui({ domanda_irrigua: "DUI-8", in_ruolo_2025: true }, false);
      expect(badgeOf("Non in ruolo 2025").tagName).toBe("SPAN");
      expect(badgeOf("Non in ruolo 2025").className).toBe("rounded-full px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-700");
      expect(screen.queryByText("In ruolo 2025")).not.toBeInTheDocument();
      await openDui({ domanda_irrigua: "DUI-9" }, null);
      expect(badgeOf("Non in ruolo 2025").className).toBe("rounded-full px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-700");
    });
  });

  describe("H03f delivery point meter badge characterization", () => {
    test("renders the delivery point meter badge with the full classes and label for both has_meter states", async () => {
      render(<CatastoGisPage />);
      const meterBadge = () => screen.getByText("Distretto 7").previousElementSibling as HTMLElement;
      const point = { id: "pdc-3", punto_consegna_code: "PDC-3", distretto_code: "7", linked_meter_readings_count: 0, source_dataset: "PdC" };
      await act(async () => { (mocks.mapProps.onDeliveryPointClick as (value: unknown) => void)({ ...point, has_meter: true }); });
      expect(meterBadge().tagName).toBe("SPAN");
      expect(meterBadge().className).toBe("rounded-full px-2.5 py-1 text-[10px] font-semibold bg-emerald-100 text-emerald-700");
      expect(meterBadge().textContent).toBe("Con contatore");
      expect(meterBadge().previousElementSibling).toBeNull();
      await act(async () => { (mocks.mapProps.onDeliveryPointClick as (value: unknown) => void)({ ...point, has_meter: false }); });
      expect(meterBadge().tagName).toBe("SPAN");
      expect(meterBadge().className).toBe("rounded-full px-2.5 py-1 text-[10px] font-semibold bg-amber-100 text-amber-700");
      expect(meterBadge().textContent).toBe("Senza contatore");
    });
  });

  describe("H03g overlay layer persistence badge characterization", () => {
    test("renders the workspace layer badge with the full classes and label for draft and saved layers", async () => {
      render(<CatastoGisPage />);
      await screen.findByRole("heading", { name: "GIS" });
      const file = { name: "selezione.xlsx", arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) } as unknown as File;
      fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
      const draftBadge = await screen.findByText("Bozza");
      expect(draftBadge.tagName).toBe("SPAN");
      expect(draftBadge.className).toBe("rounded-full px-2 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-700");
      expect(draftBadge.textContent).toBe("Bozza");
      expect(screen.queryByText("Salvato")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Salva permanentemente" }));
      const savedBadge = await screen.findByText("Salvato");
      expect(savedBadge.tagName).toBe("SPAN");
      expect(savedBadge.className).toBe("rounded-full px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700");
      expect(savedBadge.textContent).toBe("Salvato");
      expect(screen.queryByText("Bozza")).not.toBeInTheDocument();
    });
  });

  describe("R575 popupToMatch characterization", () => {
    const MATCH_KEYS = [
      "particella_id", "unit_id", "comune_id", "comune", "cod_comune_capacitas", "codice_catastale", "foglio", "particella",
      "subalterno", "num_distretto", "nome_distretto", "superficie_mq", "superficie_grafica_mq", "presente_in_catasto_consorzio",
      "utenza_latest", "cert_com", "cert_pvc", "cert_fra", "cert_ccs", "stato_ruolo", "stato_cnc", "intestatari", "anomalie_count",
      "anomalie_top", "note",
    ];
    const constantFields = {
      unit_id: null, comune_id: null, presente_in_catasto_consorzio: false, utenza_latest: null, cert_com: null, cert_pvc: null,
      cert_fra: null, cert_ccs: null, stato_cnc: null, intestatari: [], note: null,
    };
    const minimalPopup = {
      id: "parcel-minimal", is_current: true, suppressed: false, missing_fields: [], n_anomalie_aperte: 3, ha_ruolo: false,
      ha_ruolo_inferito: false, anomalie_aperte: [],
    };
    const cases: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
      ["rich exact role", richParticella, {
        particella_id: "parcel-1", comune: "Marrubiu", cod_comune_capacitas: "001", codice_catastale: "A001", foglio: "1", particella: "10",
        subalterno: "2", num_distretto: "1", nome_distretto: "Nord", superficie_mq: "1234", superficie_grafica_mq: "1200",
        stato_ruolo: "a_ruolo", anomalie_count: 1, anomalie_top: [{ tipo: "chiave", count: 1 }],
      }],
      ["incomplete inferred role", incompleteParticella, {
        particella_id: "parcel-incomplete", comune: "Marrubiu", cod_comune_capacitas: "001", codice_catastale: null, foglio: "", particella: "",
        subalterno: null, num_distretto: "1", nome_distretto: "Nord", superficie_mq: null, superficie_grafica_mq: "1200",
        stato_ruolo: "ruolo_inferito", anomalie_count: 0, anomalie_top: [],
      }],
      ["optional fields omitted", minimalPopup, {
        particella_id: "parcel-minimal", comune: null, cod_comune_capacitas: null, codice_catastale: null, foglio: "", particella: "",
        subalterno: null, num_distretto: null, nome_distretto: null, superficie_mq: null, superficie_grafica_mq: null,
        stato_ruolo: null, anomalie_count: 3, anomalie_top: [],
      }],
      ["zero and empty values, both role flags, null anomaly count", {
        ...minimalPopup, nome_comune: "", cod_comune_capacitas: 0, codice_catastale: "", foglio: "", particella: "", subalterno: "",
        num_distretto: "", nome_distretto: "", superficie_mq: 0, superficie_grafica_mq: Number.NaN, ha_ruolo: true, ha_ruolo_inferito: true,
        n_anomalie_aperte: null,
        anomalie_aperte: [{ id: "a", tipo: "t1" }, { id: "b", tipo: "t1" }, { id: "c", tipo: "t2" }],
      }, {
        particella_id: "parcel-minimal", comune: "", cod_comune_capacitas: 0, codice_catastale: "", foglio: "", particella: "",
        subalterno: "", num_distretto: "", nome_distretto: "", superficie_mq: "0", superficie_grafica_mq: "NaN",
        stato_ruolo: "a_ruolo", anomalie_count: 0, anomalie_top: [{ tipo: "t1", count: 1 }, { tipo: "t1", count: 1 }, { tipo: "t2", count: 1 }],
      }],
      ["explicit nulls and undefined anomaly count", {
        ...minimalPopup, nome_comune: null, cod_comune_capacitas: null, codice_catastale: null, foglio: null, particella: null, subalterno: null,
        num_distretto: null, nome_distretto: null, superficie_mq: null, superficie_grafica_mq: undefined, ha_ruolo_inferito: true,
        n_anomalie_aperte: undefined,
      }, {
        particella_id: "parcel-minimal", comune: null, cod_comune_capacitas: null, codice_catastale: null, foglio: "", particella: "",
        subalterno: null, num_distretto: null, nome_distretto: null, superficie_mq: null, superficie_grafica_mq: null,
        stato_ruolo: "ruolo_inferito", anomalie_count: 0, anomalie_top: [],
      }],
      ["fractional and negative surfaces", { ...minimalPopup, superficie_mq: 12.5, superficie_grafica_mq: -3 }, {
        particella_id: "parcel-minimal", comune: null, cod_comune_capacitas: null, codice_catastale: null, foglio: "", particella: "",
        subalterno: null, num_distretto: null, nome_distretto: null, superficie_mq: "12.5", superficie_grafica_mq: "-3",
        stato_ruolo: null, anomalie_count: 3, anomalie_top: [],
      }],
    ];

    test.each(cases)("maps the %s popup to the detail match", async (_label, popup, expected) => {
      render(<CatastoGisPage />);
      await screen.findByRole("heading", { name: "GIS" });
      expect(mocks.detailMatch).toBeNull();
      await act(async () => {
        (mocks.mapProps.onParticellaClick as (value: unknown) => void)(popup);
      });
      expect(mocks.detailMatch).toStrictEqual({ ...constantFields, ...expected });
      expect(Object.keys(mocks.detailMatch as object)).toEqual(MATCH_KEYS);
      await act(async () => {
        (mocks.mapProps.onParticellaClick as (value: unknown) => void)(null);
      });
      expect(mocks.detailMatch).toBeNull();
    });
  });
});
