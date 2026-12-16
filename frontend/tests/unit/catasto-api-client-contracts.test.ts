import { beforeEach, describe, expect, test, vi } from "vitest";

const core = vi.hoisted(() => ({
  request: vi.fn(),
  requestBlob: vi.fn(),
  requestFormDataWithUploadProgress: vi.fn(),
}));

vi.mock("@/lib/api/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/core")>()),
  ...core,
}));

import * as api from "@/lib/api/catasto";

const T = "token";
const AUTH = { Authorization: "Bearer token" };
const FILE = new File(["x"], "dati.xlsx");
const onProgress = () => undefined;

type Transport = keyof typeof core;
type Case = [name: string, call: () => Promise<unknown>, url: string, method?: string, body?: unknown];

function lastUrl(transport: Transport): string {
  expect(core[transport]).toHaveBeenCalledTimes(1);
  return core[transport].mock.calls[0][0] as string;
}

beforeEach(() => {
  for (const mock of Object.values(core)) {
    mock.mockReset().mockResolvedValue({ ok: true });
  }
});

describe("collection endpoints registered with a trailing slash", () => {
  // Without the slash FastAPI answers 307 and, behind the TLS proxy, the redirect
  // target is http://: the browser blocks it and the page shows a network error.
  test.each<Case>([
    ["distretti", () => api.catastoListDistretti(T), "/catasto/distretti/"],
    ["schemi", () => api.catastoListSchemi(T), "/catasto/schemi/"],
    ["particelle", () => api.catastoListParticelle(T), "/catasto/particelle/"],
    ["anomalie", () => api.catastoListAnomalie(T), "/catasto/anomalie/"],
    [
      "particelle with every filter",
      () =>
        api.catastoListParticelle(T, {
          comune: 165, codiceCatastale: "G113", nomeComune: "Oristano", foglio: "5", particella: "120",
          distretto: "10", indice: "alto", anno: 2025, search: "a b", coltura: "mais", cf: "CF1",
          intestatario: "Rossi", haAnomalie: true, soloConAnagrafica: true, soloARuolo: true, limit: 200,
        }),
      "/catasto/particelle/?comune=165&codice_catastale=G113&nome_comune=Oristano&foglio=5&particella=120" +
        "&distretto=10&indice=alto&anno=2025&search=a+b&coltura=mais&cf=CF1&intestatario=Rossi" +
        "&ha_anomalie=true&solo_con_anagrafica=true&solo_a_ruolo=true&limit=200",
    ],
    [
      "particelle keeps explicit false flags and drops an invalid comune",
      () =>
        api.catastoListParticelle(T, {
          comune: Number.NaN, haAnomalie: false, soloConAnagrafica: false, soloARuolo: false,
        }),
      "/catasto/particelle/?ha_anomalie=false&solo_con_anagrafica=false&solo_a_ruolo=false",
    ],
    [
      "anomalie with every filter",
      () =>
        api.catastoListAnomalie(T, {
          tipo: "VAL", status: "aperta", severita: "error", anno: 2025, distretto: "8", q: "x",
          sortBy: "anno", sortDir: "asc", page: 2, pageSize: 50,
        }),
      "/catasto/anomalie/?tipo=VAL&status=aperta&severita=error&anno=2025&distretto=8&q=x" +
        "&sort_by=anno&sort_dir=asc&page=2&page_size=50",
    ],
  ])("%s", async (_name, call, url) => {
    await call();
    expect(lastUrl("request")).toBe(url);
    expect(core.request.mock.calls[0][1]).toEqual({ headers: AUTH });
  });
});

const WIZARD = { status: "aperta", anno: 2025, distretto: "8", page: 2, pageSize: 50 };
const WIZARD_QUERY = "?status=aperta&anno=2025&distretto=8&page=2&page_size=50";
const PAYLOAD = { campo: "valore" } as never;
const GEOMETRY = { type: "Point", coordinates: [8.5, 39.9] } as GeoJSON.Geometry;

describe("JSON endpoints", () => {
  test.each<Case>([
    ["gis select", () => api.catastoGisSelect(T, GEOMETRY), "/catasto/gis/select", "POST", { geometry: GEOMETRY }],
    ["gis search", () => api.catastoGisSearch(T, PAYLOAD), "/catasto/gis/search", "POST", PAYLOAD],
    ["gis popup", () => api.catastoGisGetPopup(T, "p"), "/catasto/gis/particella/p/popup"],
    ["gis delivery point", () => api.catastoGisGetDeliveryPointPopup(T, "d"), "/catasto/gis/delivery-points/d"],
    ["whitecompany layer", () => api.catastoGisGetWhiteCompanyReportLayer(T), "/catasto/gis/whitecompany-reports/layer"],
    [
      "whitecompany layer filters",
      () => api.catastoGisGetWhiteCompanyReportLayer(T, { dateFrom: "a", dateTo: "b", tipologia: "c", operatore: "d", limit: 5 }),
      "/catasto/gis/whitecompany-reports/layer?date_from=a&date_to=b&tipologia=c&operatore=d&limit=5",
    ],
    ["dui layer", () => api.catastoGisGetDui2026LatestLayer(T), "/catasto/gis/dui/latest-layer"],
    ["dui domanda", () => api.catastoGisGetDui2026DomandaDetail(T, "1/2"), "/catasto/gis/dui/domande/1%2F2"],
    ["ade sync", () => api.catastoGisSyncAdeWfsBbox(T, PAYLOAD), "/catasto/gis/ade-wfs/sync-bbox", "POST", PAYLOAD],
    ["ade sync async", () => api.catastoGisSyncAdeWfsBboxAsync(T, PAYLOAD), "/catasto/gis/ade-wfs/sync-bbox-async", "POST", PAYLOAD],
    ["ade run", () => api.catastoGisGetAdeWfsRunStatus(T, "r"), "/catasto/gis/ade-wfs/runs/r"],
    ["ade latest run", () => api.catastoGisGetLatestAdeWfsRunStatus(T), "/catasto/gis/ade-wfs/runs/latest"],
    ["ade run failed", () => api.catastoGisMarkAdeWfsRunFailed(T, "r"), "/catasto/gis/ade-wfs/runs/r/mark-failed", "POST"],
    ["ade report", () => api.catastoGisGetAdeAlignmentReport(T, "r"), "/catasto/gis/ade-wfs/alignment-report/r"],
    [
      "ade report threshold",
      () => api.catastoGisGetAdeAlignmentReport(T, "r", { geometryThresholdM: 0 }),
      "/catasto/gis/ade-wfs/alignment-report/r?geometry_threshold_m=0",
    ],
    ["ade preview", () => api.catastoGisPreviewAdeAlignmentApply(T, "r", PAYLOAD), "/catasto/gis/ade-wfs/alignment-apply-preview/r", "POST", PAYLOAD],
    ["ade apply", () => api.catastoGisApplyAdeAlignment(T, "r", PAYLOAD), "/catasto/gis/ade-wfs/alignment-apply/r", "POST", PAYLOAD],
    ["resolve refs", () => api.catastoGisResolveRefs(T, []), "/catasto/gis/resolve-refs", "POST", { items: [], include_geometry: true }],
    [
      "resolve refs without geometry",
      () => api.catastoGisResolveRefs(T, [], { includeGeometry: false }),
      "/catasto/gis/resolve-refs", "POST", { items: [], include_geometry: false },
    ],
    ["selections", () => api.catastoGisListSavedSelections(T), "/catasto/gis/saved-selections"],
    ["selection", () => api.catastoGisGetSavedSelection(T, "s"), "/catasto/gis/saved-selections/s"],
    ["selection create", () => api.catastoGisCreateSavedSelection(T, PAYLOAD), "/catasto/gis/saved-selections", "POST", PAYLOAD],
    ["selection update", () => api.catastoGisUpdateSavedSelection(T, "s", PAYLOAD), "/catasto/gis/saved-selections/s", "PATCH", PAYLOAD],
    ["selection delete", () => api.catastoGisDeleteSavedSelection(T, "s"), "/catasto/gis/saved-selections/s", "DELETE"],
    ["distretti excel layer", () => api.catastoCreateDistrettiExcelGisLayer(T, "b"), "/catasto/import/b/distretti-excel/gis-layer", "POST"],
    ["distretti excel analysis", () => api.catastoGetDistrettiExcelAnalysis(T, "b"), "/catasto/import/b/distretti-excel/analysis"],
    [
      "distretti excel analysis page",
      () => api.catastoGetDistrettiExcelAnalysis(T, "b", { tipo: "t", page: 2, pageSize: 50 }),
      "/catasto/import/b/distretti-excel/analysis?tipo=t&page=2&page_size=50",
    ],
    ["import status", () => api.catastoGetImportStatus(T, "b"), "/catasto/import/b/status"],
    ["import history", () => api.catastoGetImportHistory(T), "/catasto/import/history"],
    [
      "import history filters",
      () => api.catastoGetImportHistory(T, { status: "s", tipo: "t", limit: 5 }),
      "/catasto/import/history?status=s&tipo=t&limit=5",
    ],
    ["import summary", () => api.catastoGetImportSummary(T), "/catasto/import/summary"],
    ["import summary tipo", () => api.catastoGetImportSummary(T, { tipo: "t" }), "/catasto/import/summary?tipo=t"],
    ["import report", () => api.catastoGetImportReport(T, "b"), "/catasto/import/b/report"],
    [
      "import report page",
      () => api.catastoGetImportReport(T, "b", { tipo: "t", page: 2, pageSize: 50 }),
      "/catasto/import/b/report?tipo=t&page=2&page_size=50",
    ],
    ["reading imports", () => api.catastoListMeterReadingImports(T), "/catasto/meter-readings/imports"],
    ["reading import", () => api.catastoGetMeterReadingImport(T, "i"), "/catasto/meter-readings/imports/i"],
    ["readings", () => api.catastoListMeterReadings(T), "/catasto/meter-readings"],
    [
      "readings filters",
      () =>
        api.catastoListMeterReadings(T, {
          anno: 2025, distrettoId: "d", codiceFiscale: "cf", puntoConsegna: "pc", matricola: "m", subjectId: "s",
          hasWarnings: true, interventoDaEseguire: true, source: "x", recordTab: "meter",
          operationalFilter: "all", validationFilter: "valid", page: 1, pageSize: 20,
        }),
      "/catasto/meter-readings?anno=2025&distretto_id=d&codice_fiscale=cf&punto_consegna=pc&matricola=m" +
        "&subject_id=s&has_warnings=true&intervento_da_eseguire=true&source=x&record_tab=meter" +
        "&operational_filter=all&validation_filter=valid&page=1&page_size=20",
    ],
    ["reading", () => api.catastoGetMeterReading(T, "r"), "/catasto/meter-readings/r"],
    ["reading patch", () => api.catastoPatchMeterReading(T, "r", { note: "n" }), "/catasto/meter-readings/r", "PATCH", { note: "n" }],
    ["reading validate", () => api.catastoValidateMeterReading(T, "r"), "/catasto/meter-readings/r/validate", "POST", {}],
    [
      "reading validate note",
      () => api.catastoValidateMeterReading(T, "r", { change_note: "n" }),
      "/catasto/meter-readings/r/validate", "POST", { change_note: "n" },
    ],
    ["readings by subject", () => api.catastoGetMeterReadingsBySubject(T, "s"), "/catasto/meter-readings/by-subject/s"],
    ["delivery config", () => api.catastoGetDeliveryPointsImportConfig(T), "/catasto/delivery-points/import-config"],
    [
      "delivery config update",
      () => api.catastoUpdateDeliveryPointsImportConfig(T, { root_path: null }),
      "/catasto/delivery-points/import-config", "PATCH", { root_path: null },
    ],
    ["delivery import", () => api.catastoImportDeliveryPointsFromConfig(T), "/catasto/delivery-points/import-from-config", "POST"],
    ["delivery job", () => api.catastoGetDeliveryPointsImportJob(T, "j"), "/catasto/delivery-points/import-jobs/j"],
    ["delivery cache", () => api.catastoRefreshDeliveryPointsGisCache(T), "/catasto/delivery-points/gis-cache/refresh", "POST"],
    ["comuni export", () => api.catastoListComuniExport(T), "/catasto/elaborazioni-massive/particelle/comuni"],
    ["distretto", () => api.catastoGetDistretto(T, "d"), "/catasto/distretti/d"],
    ["distretto kpi", () => api.catastoGetDistrettoKpi(T, "d"), "/catasto/distretti/d/kpi"],
    ["distretto kpi anno", () => api.catastoGetDistrettoKpi(T, "d", 2025), "/catasto/distretti/d/kpi?anno=2025"],
    ["distretto geojson", () => api.catastoGetDistrettoGeojson(T, "d"), "/catasto/distretti/d/geojson"],
    ["dashboard", () => api.catastoGetDashboardSummary(T), "/catasto/dashboard/summary"],
    ["dashboard anno", () => api.catastoGetDashboardSummary(T, { anno: 2025 }), "/catasto/dashboard/summary?anno=2025"],
    ["dashboard ade", () => api.catastoGetDashboardAdeAlignment(T), "/catasto/dashboard/ade-alignment"],
    ["indici", () => api.catastoGetIndiciOverview(T), "/catasto/indici/overview"],
    ["indici anno", () => api.catastoGetIndiciOverview(T, 2025), "/catasto/indici/overview?anno=2025"],
    ["ruolo esclusi", () => api.catastoGetIndiciRuoloEsclusi(T), "/catasto/indici/ruolo-esclusi"],
    ["ruolo esclusi anno", () => api.catastoGetIndiciRuoloEsclusi(T, 2025), "/catasto/indici/ruolo-esclusi?anno=2025"],
    ["assegna distretto", () => api.catastoAssignIndiciRuoloEsclusoDistretto(T, PAYLOAD), "/catasto/indici/ruolo-esclusi/assegna-distretto", "POST", PAYLOAD],
    ["colture", () => api.catastoGetColtureOverview(T), "/catasto/colture/overview"],
    ["colture anno", () => api.catastoGetColtureOverview(T, 2025), "/catasto/colture/overview?anno=2025"],
    ["particella", () => api.catastoGetParticella(T, "p"), "/catasto/particelle/p"],
    [
      "particella sync",
      () => api.catastoSyncParticellaCapacitas(T, "p"),
      "/catasto/particelle/p/capacitas-sync", "POST", { credential_id: null, fetch_certificati: true, fetch_details: true },
    ],
    [
      "particella sync options",
      () => api.catastoSyncParticellaCapacitas(T, "p", { credentialId: 1, fetchCertificati: false, fetchDetails: false }),
      "/catasto/particelle/p/capacitas-sync", "POST", { credential_id: 1, fetch_certificati: false, fetch_details: false },
    ],
    ["particella consorzio", () => api.catastoGetParticellaConsorzio(T, "p"), "/catasto/particelle/p/consorzio"],
    ["particella geojson", () => api.catastoGetParticellaGeojson(T, "p"), "/catasto/particelle/p/geojson"],
    ["particella history", () => api.catastoGetParticellaHistory(T, "p"), "/catasto/particelle/p/history"],
    ["particella utenze", () => api.catastoGetParticellaUtenze(T, "p"), "/catasto/particelle/p/utenze"],
    ["particella utenze anno", () => api.catastoGetParticellaUtenze(T, "p", { anno: 2025 }), "/catasto/particelle/p/utenze?anno=2025"],
    ["particella anomalie", () => api.catastoGetParticellaAnomalie(T, "p"), "/catasto/particelle/p/anomalie"],
    ["particella anomalie anno", () => api.catastoGetParticellaAnomalie(T, "p", { anno: 2025 }), "/catasto/particelle/p/anomalie?anno=2025"],
    ["anomalia update", () => api.catastoUpdateAnomalia(T, "a", { status: "chiusa" }), "/catasto/anomalie/a", "PATCH", { status: "chiusa" }],
    ["domande", () => api.catastoListDomandeIrrigue(T), "/catasto/domande-irrigue"],
    [
      "domande filters",
      () => api.catastoListDomandeIrrigue(T, { anno: 2025, stato: "s", cco: "c", search: "x", limit: 5, offset: 10 }),
      "/catasto/domande-irrigue?anno=2025&stato=s&cco=c&search=x&limit=5&offset=10",
    ],
    ["domande summary", () => api.catastoGetDomandeIrrigueSummary(T), "/catasto/domande-irrigue/summary"],
    ["domande summary anno", () => api.catastoGetDomandeIrrigueSummary(T, { anno: 2025 }), "/catasto/domande-irrigue/summary?anno=2025"],
    ["domande ruolo", () => api.catastoGetDomandeIrrigueRuoloReconciliation(T), "/catasto/domande-irrigue/reconciliation/ruolo"],
    [
      "domande ruolo filters",
      () => api.catastoGetDomandeIrrigueRuoloReconciliation(T, { anno: 2025, limit: 5 }),
      "/catasto/domande-irrigue/reconciliation/ruolo?anno=2025&limit=5",
    ],
    ["anomalie summary", () => api.catastoGetAnomalieSummary(T), "/catasto/anomalie/summary"],
    [
      "anomalie summary filters",
      () => api.catastoGetAnomalieSummary(T, { status: "s", severita: "e", anno: 2025, distretto: "8" }),
      "/catasto/anomalie/summary?status=s&severita=e&anno=2025&distretto=8",
    ],
    ["ade scan summary", () => api.catastoGetAdeStatusScanSummary(T), "/catasto/anomalie/ade-scan/summary"],
    ["ade scan candidates", () => api.catastoGetAdeStatusScanCandidates(T), "/catasto/anomalie/ade-scan/candidates"],
    ["ade scan candidates limit", () => api.catastoGetAdeStatusScanCandidates(T, { limit: 5 }), "/catasto/anomalie/ade-scan/candidates?limit=5"],
    ["ade scan run", () => api.catastoRunAdeStatusScan(T, { limit: 5 }), "/catasto/anomalie/ade-scan/run", "POST", { limit: 5 }],
    ["wizard cf", () => api.catastoGetCfWizardItems(T), "/catasto/anomalie/wizard/cf/items"],
    ["wizard cf filters", () => api.catastoGetCfWizardItems(T, WIZARD), `/catasto/anomalie/wizard/cf/items${WIZARD_QUERY}`],
    ["wizard cf apply", () => api.catastoApplyCfWizard(T, []), "/catasto/anomalie/wizard/cf/apply", "POST", { items: [] }],
    ["wizard comune", () => api.catastoGetComuneWizardItems(T), "/catasto/anomalie/wizard/comune/items"],
    ["wizard comune filters", () => api.catastoGetComuneWizardItems(T, WIZARD), `/catasto/anomalie/wizard/comune/items${WIZARD_QUERY}`],
    ["wizard comune apply", () => api.catastoApplyComuneWizard(T, []), "/catasto/anomalie/wizard/comune/apply", "POST", { items: [] }],
    ["wizard particella", () => api.catastoGetParticellaWizardItems(T), "/catasto/anomalie/wizard/particella/items"],
    ["wizard particella filters", () => api.catastoGetParticellaWizardItems(T, WIZARD), `/catasto/anomalie/wizard/particella/items${WIZARD_QUERY}`],
    ["wizard particella apply", () => api.catastoApplyParticellaWizard(T, []), "/catasto/anomalie/wizard/particella/apply", "POST", { items: [] }],
    ["certificato", () => api.capacitasGetRptCertificatoLink(T, "c"), "/elaborazioni/capacitas/involture/link/rpt-certificato?cco=c"],
    [
      "certificato params",
      () => api.capacitasGetRptCertificatoLink(T, "c", { com: "1", pvc: "2", fra: "3", ccs: "4" }),
      "/elaborazioni/capacitas/involture/link/rpt-certificato?cco=c&com=1&pvc=2&fra=3&ccs=4",
    ],
    ["bulk search", () => api.catastoBulkSearchAnagrafica(T, PAYLOAD), "/catasto/elaborazioni-massive/particelle", "POST", PAYLOAD],
    ["bulk job create", () => api.catastoCreateElaborazioneMassivaJob(T, PAYLOAD), "/catasto/elaborazioni-massive/particelle/jobs", "POST", PAYLOAD],
    ["bulk job save", () => api.catastoSaveElaborazioneMassivaJob(T, PAYLOAD), "/catasto/elaborazioni-massive/particelle/jobs/save", "POST", PAYLOAD],
    ["bulk jobs", () => api.catastoListElaborazioniMassiveJobs(T), "/catasto/elaborazioni-massive/particelle/jobs"],
    ["bulk jobs limit", () => api.catastoListElaborazioniMassiveJobs(T, { limit: 5 }), "/catasto/elaborazioni-massive/particelle/jobs?limit=5"],
    ["bulk job", () => api.catastoGetElaborazioneMassivaJob(T, "j"), "/catasto/elaborazioni-massive/particelle/jobs/j"],
    ["bulk jobs delete", () => api.catastoDeleteElaborazioniMassiveJobs(T), "/catasto/elaborazioni-massive/particelle/jobs", "DELETE"],
  ])("%s", async (_name, call, url, method, body) => {
    await call();
    expect(lastUrl("request")).toBe(url);
    const init = core.request.mock.calls[0][1] as RequestInit;
    expect(init.headers).toMatchObject(AUTH);
    expect(init.method).toBe(method);
    expect(init.body === undefined ? undefined : JSON.parse(String(init.body))).toEqual(body);
  });
});

describe("file endpoints", () => {
  test.each<Case>([
    ["gis export", () => api.catastoGisExport(T, ["a", "b"], "csv"), "/catasto/gis/export?ids=a%2Cb&format=csv"],
    ["distretti excel export", () => api.catastoExportDistrettiExcelBatch(T, "b"), "/catasto/import/b/distretti-excel/export?scope=all"],
    [
      "distretti excel export scope",
      () => api.catastoExportDistrettiExcelBatch(T, "b", "matched"),
      "/catasto/import/b/distretti-excel/export?scope=matched",
    ],
    [
      "comune export",
      () => api.catastoDownloadComuneExport(T, "San Vero", "csv", "gaia"),
      "/catasto/elaborazioni-massive/particelle/comuni/San%20Vero/export?format=csv&source=gaia",
    ],
    [
      "bulk job export",
      () => api.catastoDownloadElaborazioneMassivaJobExport(T, "j", "xlsx"),
      "/catasto/elaborazioni-massive/particelle/jobs/j/export?format=xlsx",
    ],
    [
      "distretto export",
      () => api.catastoDownloadElaborazioneMassivaDistrettoExport(T, "29/1", "csv"),
      "/catasto/elaborazioni-massive/particelle/distretti/29%2F1/export?format=csv",
    ],
  ])("downloads %s", async (_name, call, url) => {
    await call();
    expect(lastUrl("requestBlob")).toBe(url);
    expect(core.requestBlob.mock.calls[0][1]).toEqual({ headers: AUTH });
  });

  test.each<[string, (withParams: boolean) => Promise<unknown>, string, string]>([
    [
      "shapefile",
      (full) => api.catastoUploadShapefile(T, FILE, full ? { sourceSrid: 7791, onProgress } : undefined),
      "/catasto/import/shapefile/upload", "?source_srid=7791",
    ],
    [
      "distretti shapefile",
      (full) => api.catastoUploadDistrettiShapefile(T, FILE, full ? { sourceSrid: 7791, onProgress } : undefined),
      "/catasto/import/distretti/upload", "?source_srid=7791",
    ],
    [
      "capacitas",
      (full) => api.catastoUploadCapacitas(T, FILE, full ? { force: true, onProgress } : undefined),
      "/catasto/import/capacitas", "?force=true",
    ],
    [
      "capacitas preview",
      (full) => api.catastoPreviewCapacitas(T, FILE, full ? { onProgress } : undefined),
      "/catasto/import/capacitas/preview", "",
    ],
    [
      "distretti excel",
      (full) => api.catastoUploadDistrettiExcel(T, FILE, full ? { onProgress } : undefined),
      "/catasto/import/distretti/excel", "",
    ],
    [
      "meter readings validation",
      (full) => api.catastoValidateMeterReadingsImport(T, FILE, full ? { anno: 2025, distrettoId: "d", onProgress } : undefined),
      "/catasto/meter-readings/import/validate", "?anno=2025&distretto_id=d",
    ],
    [
      "meter readings",
      (full) => api.catastoImportMeterReadings(T, FILE, full ? { anno: 2025, distrettoId: "d", mode: "upsert", onProgress } : undefined),
      "/catasto/meter-readings/import", "?anno=2025&distretto_id=d&mode=upsert",
    ],
    [
      "bulk job",
      (full) => api.catastoUploadElaborazioneMassivaJob(T, FILE, full ? onProgress : undefined),
      "/catasto/elaborazioni-massive/particelle/jobs/upload", "",
    ],
  ])("uploads %s", async (_name, call, path, query) => {
    await call(false);
    await call(true);
    const [plain, full] = core.requestFormDataWithUploadProgress.mock.calls;
    expect(plain[0]).toBe(path);
    expect(plain[3]).toBeUndefined();
    expect(full[0]).toBe(path + query);
    expect((full[1] as FormData).get("file")).toBeInstanceOf(File);
    expect(full.slice(2)).toEqual([T, onProgress]);
  });
});
