import { beforeEach, describe, expect, test, vi } from "vitest";
import { GisArchivePersistence } from "@/components/catasto/gis/gis-archive-persistence";
import type { OverlayLayerState } from "@/components/catasto/gis/gis-archive-types";
import * as api from "@/lib/api/catasto";

vi.mock("@/lib/api/catasto", () => ({
  catastoGisCreateSavedSelection: vi.fn(),
  catastoGisDeleteSavedSelection: vi.fn(),
  catastoGisGetSavedSelection: vi.fn(),
  catastoGisUpdateSavedSelection: vi.fn(),
}));

type Updater = (layers: OverlayLayerState[]) => OverlayLayerState[];

const stats = { processed: 3, found: 2, notFound: 1, multiple: 0, invalid: 0, withGeometry: 2 };
const geometry = { type: "FeatureCollection" as const, features: [] };
const savedGeometry = {
  type: "FeatureCollection" as const,
  features: [{ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: [8, 39] } }],
};

function draft(key: string, extra: Partial<OverlayLayerState> = {}): OverlayLayerState {
  return {
    layer_key: key,
    saved_selection_id: null,
    name: ` ${key} `,
    color: "#112233",
    opacity: 0.5,
    visible: true,
    geojson: geometry,
    importStats: stats,
    importedItems: [{ particella_id: "parcel" }],
    isPersisted: false,
    ...extra,
  };
}

function harness(overrides: { token?: string | null; overlayLayers?: OverlayLayerState[] } = {}) {
  const log: string[] = [];
  const updaters: Updater[] = [];
  const options = {
    token: "token" as string | null,
    autoSelectionId: null,
    overlayLayers: [] as OverlayLayerState[],
    setOverlayLayers: vi.fn((value: unknown) => {
      log.push("setOverlayLayers");
      updaters.push(value as Updater);
    }),
    setGisError: vi.fn((value: unknown) => log.push(`error:${String(value)}`)),
    setGisInfo: vi.fn((value: unknown) => log.push(`info:${String(value)}`)),
    focusLayerGeojson: vi.fn(() => log.push("focus")),
    updateOverlayLayer: vi.fn(() => log.push("updateOverlayLayer")),
    setSavedBusy: vi.fn((busy: boolean) => log.push(`busy:${busy}`)),
    refreshSavedSelections: vi.fn(async () => {
      log.push("refresh");
    }),
    savedSelectionOpacities: { cached: 0.2 } as Record<string, number>,
    savedSelectionFills: { cached: false } as Record<string, boolean>,
    ...overrides,
  };
  return { persistence: new GisArchivePersistence(options), options, log, updaters };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("handleSaveImportedLayer", () => {
  test("ignores calls without a session", async () => {
    const { persistence, log } = harness({ token: null, overlayLayers: [draft("draft")] });
    await persistence.handleSaveImportedLayer("draft");
    expect(log).toEqual([]);
    expect(api.catastoGisCreateSavedSelection).not.toHaveBeenCalled();
  });

  test.each([
    ["missing", []],
    ["persisted", [draft("persisted", { isPersisted: true })]],
    ["empty", [draft("empty", { importedItems: [] })]],
    ["no-stats", [draft("no-stats", { importStats: null })]],
  ])("ignores an ineligible layer: %s", async (key, overlayLayers) => {
    const { persistence, log } = harness({ overlayLayers });
    await persistence.handleSaveImportedLayer(key);
    expect(log).toEqual([]);
    expect(api.catastoGisCreateSavedSelection).not.toHaveBeenCalled();
  });

  test("requires a non-blank name", async () => {
    const { persistence, log } = harness({ overlayLayers: [draft("unnamed", { name: "   " })] });
    await persistence.handleSaveImportedLayer("unnamed");
    expect(log).toEqual(["error:Inserisci un nome per salvare il layer."]);
    expect(api.catastoGisCreateSavedSelection).not.toHaveBeenCalled();
  });

  test("creates the selection, replaces only the saved layer and reports success in order", async () => {
    const layer = draft("draft", { source_filename: "import.xlsx" });
    const other = draft("other");
    const { persistence, log, updaters } = harness({ overlayLayers: [other, layer] });
    vi.mocked(api.catastoGisCreateSavedSelection).mockImplementation(async () => {
      log.push("create");
      return { id: "saved-id", name: "Saved", color: "#445566", n_particelle: 12345, geojson: savedGeometry } as never;
    });

    await persistence.handleSaveImportedLayer("draft");

    expect(api.catastoGisCreateSavedSelection).toHaveBeenCalledWith("token", {
      name: "draft",
      color: "#112233",
      source_filename: "import.xlsx",
      import_summary: stats,
      items: [{ particella_id: "parcel" }],
    });
    expect(log).toEqual([
      "busy:true",
      "error:null",
      "info:null",
      "create",
      "setOverlayLayers",
      "refresh",
      `info:Layer salvato: Saved (${(12345).toLocaleString("it-IT")} particelle).`,
      "busy:false",
    ]);
    const next = updaters[0]([other, layer]);
    expect(next[0]).toBe(other);
    expect(next[1]).toEqual({
      ...layer,
      layer_key: "saved-id",
      saved_selection_id: "saved-id",
      name: "Saved",
      color: "#445566",
      geojson: savedGeometry,
      isPersisted: true,
    });
  });

  test("sends a null source filename and keeps the draft geometry when the response has none", async () => {
    const layer = draft("draft");
    const { persistence, updaters } = harness({ overlayLayers: [layer] });
    vi.mocked(api.catastoGisCreateSavedSelection).mockResolvedValue({ id: "saved-id", name: "Saved", color: "#445566", n_particelle: 1, geojson: null } as never);

    await persistence.handleSaveImportedLayer("draft");

    expect(api.catastoGisCreateSavedSelection).toHaveBeenCalledWith("token", expect.objectContaining({ source_filename: null }));
    expect(updaters[0]([layer])[0].geojson).toBe(geometry);
  });

  test.each([
    [new Error("Quota superata"), "Quota superata"],
    ["boom", "Salvataggio layer fallito"],
  ])("surfaces save failures and clears the busy flag: %s", async (failure, message) => {
    const { persistence, log, options } = harness({ overlayLayers: [draft("draft")] });
    vi.mocked(api.catastoGisCreateSavedSelection).mockRejectedValue(failure);

    await persistence.handleSaveImportedLayer("draft");

    expect(log).toEqual(["busy:true", "error:null", "info:null", `error:${message}`, "busy:false"]);
    expect(options.refreshSavedSelections).not.toHaveBeenCalled();
  });
});

describe("handleLoadSavedSelection", () => {
  test("ignores calls without a session", async () => {
    const { persistence, log } = harness({ token: null });
    await persistence.handleLoadSavedSelection("saved");
    expect(log).toEqual([]);
  });

  test("reveals an already loaded layer with and without overrides", async () => {
    const existing = draft("existing", { saved_selection_id: "saved", name: "Esistente", showFill: true, visible: false });
    const { persistence, log, options } = harness({ overlayLayers: [existing] });

    await persistence.handleLoadSavedSelection("saved", { opacity: 0.9, showFill: false });
    await persistence.handleLoadSavedSelection("saved");

    expect(log).toEqual([
      "updateOverlayLayer", "focus", "info:Layer già disponibile in mappa: Esistente.", "error:null",
      "updateOverlayLayer", "focus", "info:Layer già disponibile in mappa: Esistente.", "error:null",
    ]);
    const [withOverrides, withoutOverrides] = options.updateOverlayLayer.mock.calls as unknown as [string, (layer: OverlayLayerState) => OverlayLayerState][];
    expect(withOverrides[0]).toBe("existing");
    expect(withOverrides[1](existing)).toEqual({ ...existing, visible: true, opacity: 0.9, showFill: false });
    expect(withoutOverrides[1](existing)).toEqual({ ...existing, visible: true, opacity: 0.5, showFill: true });
    expect(options.focusLayerGeojson).toHaveBeenCalledWith(geometry);
    expect(api.catastoGisGetSavedSelection).not.toHaveBeenCalled();
  });

  test("loads a selection with overrides and a stored partial summary", async () => {
    const { persistence, log, updaters, options } = harness();
    vi.mocked(api.catastoGisGetSavedSelection).mockResolvedValue({
      id: "saved", name: "Saved", color: "#445566", n_particelle: 7, n_with_geometry: 5,
      source_filename: "file.xlsx", geojson: savedGeometry, import_summary: { processed: "9", notFound: 2 },
    } as never);

    await persistence.handleLoadSavedSelection("saved", { opacity: 0.7, showFill: false });

    expect(api.catastoGisGetSavedSelection).toHaveBeenCalledWith("token", "saved");
    expect(log).toEqual(["busy:true", "error:null", "info:null", "setOverlayLayers", "focus", "info:Layer caricato: Saved.", "busy:false"]);
    const loaded = updaters[0]([])[0];
    expect(loaded).toEqual({
      layer_key: "saved", saved_selection_id: "saved", name: "Saved", color: "#445566", opacity: 0.7, showFill: false,
      visible: true, source_filename: "file.xlsx", geojson: savedGeometry,
      importStats: { processed: 9, found: 7, notFound: 2, multiple: 0, invalid: 0, withGeometry: 5 },
      importedItems: [], isPersisted: true,
    });
    expect(options.focusLayerGeojson).toHaveBeenCalledWith(savedGeometry);
  });

  test.each([
    ["cached", 0.2, false],
    ["fresh", 0.55, true],
  ])("falls back to cached or default display settings: %s", async (id, opacity, showFill) => {
    const { persistence, updaters } = harness();
    vi.mocked(api.catastoGisGetSavedSelection).mockResolvedValue({ id, name: "Saved", color: "#445566", n_particelle: 4, n_with_geometry: 3 } as never);

    await persistence.handleLoadSavedSelection(id);

    const existing = draft("existing");
    const next = updaters[0]([existing]);
    expect(next[0]).toBe(existing);
    expect(next[1]).toMatchObject({
      opacity, showFill, source_filename: null, geojson: { type: "FeatureCollection", features: [] },
      importStats: { processed: 4, found: 4, notFound: 0, multiple: 0, invalid: 0, withGeometry: 3 },
    });
  });

  test.each([
    [new Error("Non trovato"), "Non trovato"],
    [42, "Caricamento layer fallito"],
  ])("surfaces load failures: %s", async (failure, message) => {
    const { persistence, log } = harness();
    vi.mocked(api.catastoGisGetSavedSelection).mockRejectedValue(failure);
    await persistence.handleLoadSavedSelection("saved");
    expect(log).toEqual(["busy:true", "error:null", "info:null", `error:${message}`, "busy:false"]);
  });
});

describe("handleUpdatePersistedLayer", () => {
  test("ignores calls without a session or a saved selection", async () => {
    const noToken = harness({ token: null, overlayLayers: [draft("draft", { saved_selection_id: "saved" })] });
    await noToken.persistence.handleUpdatePersistedLayer("draft");
    const unsaved = harness({ overlayLayers: [draft("draft")] });
    await unsaved.persistence.handleUpdatePersistedLayer("draft");
    await unsaved.persistence.handleUpdatePersistedLayer("missing");
    expect(noToken.log).toEqual([]);
    expect(unsaved.log).toEqual([]);
    expect(api.catastoGisUpdateSavedSelection).not.toHaveBeenCalled();
  });

  test.each([
    [" Nuovo ", "Nuovo"],
    ["  ", undefined],
  ])("updates name and color of the persisted layer: %s", async (name, sentName) => {
    const layer = draft("draft", { saved_selection_id: "saved", name });
    const other = draft("other");
    const { persistence, log, updaters } = harness({ overlayLayers: [layer, other] });
    vi.mocked(api.catastoGisUpdateSavedSelection).mockResolvedValue({ name: "Aggiornato", color: "#000000" } as never);

    await persistence.handleUpdatePersistedLayer("draft");

    expect(api.catastoGisUpdateSavedSelection).toHaveBeenCalledWith("token", "saved", { name: sentName, color: "#112233" });
    expect(log).toEqual(["busy:true", "error:null", "info:null", "setOverlayLayers", "refresh", "info:Layer aggiornato: Aggiornato.", "busy:false"]);
    const next = updaters[0]([layer, other]);
    expect(next[0]).toEqual({ ...layer, name: "Aggiornato", color: "#000000" });
    expect(next[1]).toBe(other);
  });

  test.each([
    [new Error("Conflitto"), "Conflitto"],
    [null, "Aggiornamento layer fallito"],
  ])("surfaces update failures: %s", async (failure, message) => {
    const { persistence, log } = harness({ overlayLayers: [draft("draft", { saved_selection_id: "saved" })] });
    vi.mocked(api.catastoGisUpdateSavedSelection).mockRejectedValue(failure);
    await persistence.handleUpdatePersistedLayer("draft");
    expect(log).toEqual(["busy:true", "error:null", "info:null", `error:${message}`, "busy:false"]);
  });
});

describe("handleDeleteSavedSelection", () => {
  test("ignores calls without a session", async () => {
    const { persistence, log } = harness({ token: null });
    await persistence.handleDeleteSavedSelection("saved");
    expect(log).toEqual([]);
  });

  test("deletes the selection and removes its layers", async () => {
    const saved = draft("saved", { saved_selection_id: "saved" });
    const other = draft("other");
    const { persistence, log, updaters } = harness();
    vi.mocked(api.catastoGisDeleteSavedSelection).mockResolvedValue(undefined as never);

    await persistence.handleDeleteSavedSelection("saved");

    expect(api.catastoGisDeleteSavedSelection).toHaveBeenCalledWith("token", "saved");
    expect(log).toEqual(["busy:true", "error:null", "info:null", "setOverlayLayers", "refresh", "info:Layer salvato eliminato.", "busy:false"]);
    expect(updaters[0]([saved, other])).toEqual([other]);
  });

  test.each([
    [new Error("Vietato"), "Vietato"],
    [undefined, "Eliminazione layer fallita"],
  ])("surfaces delete failures: %s", async (failure, message) => {
    const { persistence, log } = harness();
    vi.mocked(api.catastoGisDeleteSavedSelection).mockRejectedValue(failure);
    await persistence.handleDeleteSavedSelection("saved");
    expect(log).toEqual(["busy:true", "error:null", "info:null", `error:${message}`, "busy:false"]);
  });
});

describe("handleUpdateArchivedSelectionColor", () => {
  test("ignores calls without a session", async () => {
    const { persistence, log } = harness({ token: null });
    await persistence.handleUpdateArchivedSelectionColor("saved", "#ffffff");
    expect(log).toEqual([]);
  });

  test("updates the color of every layer of the selection", async () => {
    const saved = draft("saved", { saved_selection_id: "saved" });
    const other = draft("other");
    const { persistence, log, updaters } = harness();
    vi.mocked(api.catastoGisUpdateSavedSelection).mockResolvedValue({} as never);

    await persistence.handleUpdateArchivedSelectionColor("saved", "#ffffff");

    expect(api.catastoGisUpdateSavedSelection).toHaveBeenCalledWith("token", "saved", { color: "#ffffff" });
    expect(log).toEqual(["setOverlayLayers"]);
    const next = updaters[0]([saved, other]);
    expect(next[0]).toEqual({ ...saved, color: "#ffffff" });
    expect(next[1]).toBe(other);
  });

  test.each([
    [new Error("Colore non valido"), "Colore non valido"],
    [{}, "Aggiornamento colore fallito"],
  ])("surfaces color failures: %s", async (failure, message) => {
    const { persistence, log } = harness();
    vi.mocked(api.catastoGisUpdateSavedSelection).mockRejectedValue(failure);
    await persistence.handleUpdateArchivedSelectionColor("saved", "#ffffff");
    expect(log).toEqual([`error:${message}`]);
  });
});
