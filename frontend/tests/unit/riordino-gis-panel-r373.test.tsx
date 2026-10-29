import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { formatRiordinoDate } from "@/components/riordino/shared/format";
import type { GeoJSONFeature } from "@/types/catasto";
import type { RiordinoGisLink, RiordinoParcelLink } from "@/types/riordino";

const mocks = vi.hoisted(() => ({
  map: vi.fn(),
  mapMounts: 0,
  dialog: vi.fn(),
  loader: null as null | (() => Promise<unknown>),
  loading: null as null | (() => React.ReactNode),
  getGeojson: vi.fn(),
  createLink: vi.fn(),
  updateLink: vi.fn(),
}));

vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>, options: { loading: () => React.ReactNode }) => {
    mocks.loader = loader;
    mocks.loading = options.loading;
    return function MockMap(props: object) {
      mocks.map(props);
      useEffect(() => {
        mocks.mapMounts += 1;
      }, []);
      return <div data-testid="map" />;
    };
  },
}));

vi.mock("@/components/catasto/gis/MapContainer", () => ({ default: () => null }));

vi.mock("@/components/catasto/gis/ParticellaGisDialog", () => ({
  ParticellaGisDialog: (props: object) => {
    mocks.dialog(props);
    return null;
  },
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoGetParticellaGeojson: (...args: unknown[]) => mocks.getGeojson(...args),
}));

vi.mock("@/lib/riordino-api", () => ({
  createRiordinoGisLink: (...args: unknown[]) => mocks.createLink(...args),
  updateRiordinoGisLink: (...args: unknown[]) => mocks.updateLink(...args),
}));

import { RiordinoGisPanel } from "@/components/riordino/gis/gis-panel";

function parcel(overrides: Partial<RiordinoParcelLink>): RiordinoParcelLink {
  return {
    id: "row",
    practice_id: "practice-1",
    foglio: "1",
    particella: "2",
    subalterno: null,
    quality_class: null,
    title_holder_name: null,
    title_holder_subject_id: null,
    source: null,
    notes: null,
    cat_particella_id: null,
    cat_particella_match_status: null,
    cat_particella_match_reason: null,
    cat_particella_nome_comune: null,
    cat_particella_num_distretto: null,
    cat_particella_has_geometry: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function feature(properties: Record<string, unknown> | undefined, geometry: unknown = { type: "Point", coordinates: [1, 2] }): GeoJSONFeature {
  return { type: "Feature", geometry, properties } as GeoJSONFeature;
}

function link(overrides: Partial<RiordinoGisLink>): RiordinoGisLink {
  return {
    id: "link-1",
    practice_id: "practice-1",
    layer_name: "Layer A",
    feature_id: null,
    geometry_ref: null,
    sync_status: "synced",
    last_synced_at: null,
    notes: null,
    updated_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function lastDialogProps() {
  return mocks.dialog.mock.calls.at(-1)?.[0] as {
    open: boolean;
    match: Record<string, unknown> | null;
    geojson: GeoJSONFeature | null;
    centroid: { lon: number; lat: number } | null;
    onClose: () => void;
  };
}

function lastMapProps() {
  return mocks.map.mock.calls.at(-1)?.[0] as Record<string, unknown> & {
    onGeometryDrawn: () => unknown;
    onSelectionCleared: () => unknown;
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const geojsonById: Record<string, GeoJSONFeature> = {
  c1: feature({ centroid: { type: "Point", coordinates: [8.5, 39.9] }, source: "catasto" }, { type: "Polygon", coordinates: [] }),
  c5: feature({}, null),
  c6: feature({ centroid: "not-an-object" }),
  c7: feature({ centroid: { type: "Point" } }),
  c8: feature({ centroid: { coordinates: "x" } }),
  c9: feature({ centroid: { coordinates: [1] } }),
  c10: feature({ centroid: { coordinates: ["a", 2] } }),
  c11: feature({ centroid: { coordinates: [1, "b"] } }),
  c12: feature(undefined),
};

const fullParcels = [
  parcel({
    id: "p1",
    foglio: "10",
    particella: "20",
    subalterno: "3",
    cat_particella_id: "c1",
    cat_particella_has_geometry: true,
    cat_particella_nome_comune: "Arborea",
    cat_particella_num_distretto: "8",
    cat_particella_match_status: "matched_exact",
    cat_particella_match_reason: "foglio_particella",
  }),
  parcel({ id: "p2", foglio: "11", particella: "21", cat_particella_id: "c2", cat_particella_has_geometry: true }),
  parcel({ id: "p3", foglio: "12", particella: "22" }),
  parcel({ id: "p4", foglio: "13", particella: "23", cat_particella_id: "c4", cat_particella_has_geometry: false }),
  ...["c5", "c6", "c7", "c8", "c9", "c10", "c11", "c12"].map((id, index) =>
    parcel({ id: `p-${id}`, foglio: `F${index}`, particella: `P${index}`, cat_particella_id: id, cat_particella_has_geometry: true }),
  ),
];

function renderPanel(overrides: Partial<Parameters<typeof RiordinoGisPanel>[0]> = {}) {
  const onUpdated = vi.fn().mockResolvedValue(undefined);
  const props = { token: "token-1", practiceId: "practice-1", links: [], parcels: [], onUpdated, ...overrides };
  const view = render(<RiordinoGisPanel {...props} />);
  return { ...view, props, onUpdated };
}

describe("RiordinoGisPanel (R373 characterization)", () => {
  beforeEach(() => {
    mocks.map.mockClear();
    mocks.dialog.mockClear();
    mocks.mapMounts = 0;
    mocks.getGeojson.mockReset();
    mocks.createLink.mockReset();
    mocks.updateLink.mockReset();
    mocks.getGeojson.mockImplementation(async (_token: string, id: string) => {
      const geojson = geojsonById[id];
      if (!geojson) throw new Error(`missing ${id}`);
      return geojson;
    });
  });

  test("exposes the dynamic map loading state", async () => {
    const Loading = mocks.loading;
    expect(Loading).not.toBeNull();
    render(<>{Loading?.()}</>);
    expect(screen.getByText("Caricamento GIS...")).toBeInTheDocument();
    await expect(mocks.loader?.()).resolves.toEqual(expect.objectContaining({ default: expect.any(Function) }));
  });

  test("renders the empty states without loading geometries", async () => {
    renderPanel();
    await waitFor(() => expect(screen.getByText("0/0 con geometria")).toBeInTheDocument());

    expect(mocks.getGeojson).not.toHaveBeenCalled();
    expect(screen.queryByTestId("map")).toBeNull();
    expect(screen.getByText(/Nessuna geometria disponibile\. Aggiungi particelle collegate/)).toBeInTheDocument();
    expect(screen.getByText("Nessuna particella")).toBeInTheDocument();
    expect(screen.getByText("Le particelle collegate alla pratica compariranno qui.")).toBeInTheDocument();
    expect(screen.getByText("Nessun link GIS")).toBeInTheDocument();
    expect(screen.queryByText(/Alcune particelle risolte/)).toBeNull();
    expect(lastDialogProps()).toEqual(expect.objectContaining({ open: false, match: null, geojson: null, centroid: null }));
  });

  test("loads resolved parcel geometries, feeds the map and opens the parcel dialog", async () => {
    renderPanel({ parcels: fullParcels });
    await waitFor(() => expect(screen.getByText("Alcune particelle risolte non hanno una geometria GIS caricabile.")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText(`9/${fullParcels.length} con geometria`)).toBeInTheDocument());

    expect(mocks.getGeojson.mock.calls.map((call) => call[1])).toEqual(["c1", "c2", "c5", "c6", "c7", "c8", "c9", "c10", "c11", "c12"]);
    expect(mocks.getGeojson.mock.calls.every((call) => call[0] === "token-1")).toBe(true);

    const mapProps = lastMapProps();
    expect(mocks.mapMounts).toBe(1);
    expect(mapProps.token).toBe("token-1");
    expect(mapProps.selectedIds).toEqual(["c1", "c2", "c5", "c6", "c7", "c8", "c9", "c10", "c11", "c12"]);
    expect(mapProps.filters).toEqual({});
    expect(mapProps.mapLayers).toEqual({
      showDistretti: true,
      showDistrettiFill: false,
      showParticelleFill: false,
      particelleOpacity: 0.2,
      highlightSelected: true,
    });
    expect(mapProps.focusSignal).toBe(9);
    expect(mapProps.focusOptions).toEqual({ maxZoom: 17, padding: 42, duration: 0 });
    expect(mapProps.drawSignal).toBe(0);
    expect(mapProps.clearSignal).toBe(0);
    expect(mapProps.basemap).toBe("satellite");
    expect(mapProps.className).toBe("h-[420px] rounded-2xl border-0");
    expect(mapProps.onGeometryDrawn()).toBeUndefined();
    expect(mapProps.onSelectionCleared()).toBeUndefined();

    const focus = mapProps.focusGeojson as GeoJSON.FeatureCollection;
    expect(focus.type).toBe("FeatureCollection");
    expect(focus.features.map((item) => item.properties)).toEqual([
      { centroid: { type: "Point", coordinates: [8.5, 39.9] }, source: "catasto", id: "c1", riordino_parcel_id: "p1" },
      { centroid: "not-an-object", id: "c6", riordino_parcel_id: "p-c6" },
      { centroid: { type: "Point" }, id: "c7", riordino_parcel_id: "p-c7" },
      { centroid: { coordinates: "x" }, id: "c8", riordino_parcel_id: "p-c8" },
      { centroid: { coordinates: [1] }, id: "c9", riordino_parcel_id: "p-c9" },
      { centroid: { coordinates: ["a", 2] }, id: "c10", riordino_parcel_id: "p-c10" },
      { centroid: { coordinates: [1, "b"] }, id: "c11", riordino_parcel_id: "p-c11" },
      { id: "c12", riordino_parcel_id: "p-c12" },
    ]);
    expect(focus.features[0].geometry).toEqual({ type: "Polygon", coordinates: [] });
    expect(mapProps.overlayLayers).toEqual([
      {
        layer_key: "riordino-lotto-particelle",
        name: "Particelle lotto riordino",
        color: "#D97706",
        outlineColor: "#92400E",
        opacity: 0.5,
        showFill: true,
        visible: true,
        geojson: focus,
      },
    ]);

    expect(screen.getByText("Fg.10 Part.20 Sub.3")).toBeInTheDocument();
    expect(screen.getByText("Arborea · Distretto 8")).toBeInTheDocument();
    expect(screen.getByText("Matched Exact")).toBeInTheDocument();
    expect(screen.getByText("Foglio Particella")).toBeInTheDocument();
    expect(screen.getByText("Fg.12 Part.22")).toBeInTheDocument();
    expect(screen.getAllByText("Comune n/d · Distretto —")).toHaveLength(fullParcels.length - 1);
    expect(screen.getAllByText("Unmatched")).toHaveLength(fullParcels.length - 1);

    const buttons = screen.getAllByRole("button", { name: "Apri in mappa" });
    expect(buttons.map((button) => (button as HTMLButtonElement).disabled)).toEqual([
      false, true, true, true, false, false, false, false, false, false, false, false,
    ]);

    expect(lastDialogProps()).toEqual(expect.objectContaining({ open: false, match: null, geojson: null, centroid: null }));
    fireEvent.click(buttons[0]);
    expect(lastDialogProps()).toEqual(expect.objectContaining({
      open: true,
      geojson: geojsonById.c1,
      centroid: { lon: 8.5, lat: 39.9 },
    }));
    expect(lastDialogProps().match).toEqual({
      particella_id: "c1",
      unit_id: null,
      comune_id: null,
      comune: "Arborea",
      cod_comune_capacitas: null,
      codice_catastale: null,
      foglio: "10",
      particella: "20",
      subalterno: "3",
      num_distretto: "8",
      nome_distretto: null,
      superficie_mq: null,
      superficie_grafica_mq: null,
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

    for (const [index, id] of ["c5", "c6", "c7", "c8", "c9", "c10", "c11", "c12"].entries()) {
      fireEvent.click(buttons[index + 4]);
      expect(lastDialogProps()).toEqual(expect.objectContaining({ open: true, geojson: geojsonById[id], centroid: null }));
    }

    act(() => lastDialogProps().onClose());
    expect(lastDialogProps()).toEqual(expect.objectContaining({ open: false, match: null, geojson: null, centroid: null }));
    expect(mocks.mapMounts).toBe(1);
  });

  test("keeps the selected parcel open without geometry after a reload loses it", async () => {
    const onlyFirst = [fullParcels[0]];
    const { rerender, props } = renderPanel({ parcels: onlyFirst });
    await waitFor(() => expect(screen.getByText("1/1 con geometria")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Apri in mappa" }));
    expect(lastDialogProps()).toEqual(expect.objectContaining({ open: true, geojson: geojsonById.c1 }));

    mocks.getGeojson.mockRejectedValue(new Error("gone"));
    rerender(<RiordinoGisPanel {...props} parcels={[{ ...fullParcels[0] }]} />);
    await waitFor(() => expect(screen.getByText("Alcune particelle risolte non hanno una geometria GIS caricabile.")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("0/1 con geometria")).toBeInTheDocument());

    expect(lastDialogProps()).toEqual(expect.objectContaining({ open: true, geojson: null, centroid: null }));
    expect((lastDialogProps().match as { particella_id: string }).particella_id).toBe("c1");
    expect(screen.queryByTestId("map")).toBeNull();
    expect(screen.getByRole("button", { name: "Apri in mappa" })).toBeDisabled();
  });

  test("ignores geometry responses that arrive after the parcels changed or the panel unmounted", async () => {
    const first = deferred<GeoJSONFeature>();
    mocks.getGeojson.mockReturnValueOnce(first.promise);
    const { rerender, props, unmount } = renderPanel({ parcels: [fullParcels[0]] });
    await waitFor(() => expect(mocks.getGeojson).toHaveBeenCalledTimes(1));

    rerender(<RiordinoGisPanel {...props} parcels={[]} />);
    await act(async () => {
      first.resolve(geojsonById.c1);
      await first.promise;
    });
    await waitFor(() => expect(screen.getByText("0/0 con geometria")).toBeInTheDocument());
    expect(screen.queryByTestId("map")).toBeNull();
    expect(screen.queryByText(/Alcune particelle risolte/)).toBeNull();

    const second = deferred<GeoJSONFeature>();
    mocks.getGeojson.mockReturnValueOnce(second.promise);
    rerender(<RiordinoGisPanel {...props} parcels={[{ ...fullParcels[0] }]} />);
    await waitFor(() => expect(mocks.getGeojson).toHaveBeenCalledTimes(2));
    unmount();
    await act(async () => {
      second.resolve(geojsonById.c1);
      await second.promise;
    });
    expect(mocks.getGeojson).toHaveBeenCalledTimes(2);
  });

  test("renders links and updates their sync status", async () => {
    const links = [
      link({ id: "link-1", layer_name: "Layer A", sync_status: "synced" }),
      link({
        id: "link-2",
        layer_name: "Layer B",
        feature_id: "F-9",
        geometry_ref: "G-7",
        sync_status: "pending",
        last_synced_at: "2026-03-04T05:06:07Z",
        notes: "Nota link",
      }),
    ];
    mocks.updateLink.mockResolvedValue(undefined);
    const { onUpdated } = renderPanel({ links });
    await waitFor(() => expect(screen.getByText("0/0 con geometria")).toBeInTheDocument());

    expect(screen.getByText("Layer A")).toBeInTheDocument();
    expect(screen.getByText("Synced", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("Pending", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText(`Feature — • Geometry — • Sync ${formatRiordinoDate(null, true)}`)).toBeInTheDocument();
    expect(screen.getByText(`Feature F-9 • Geometry G-7 • Sync ${formatRiordinoDate("2026-03-04T05:06:07Z", true)}`)).toBeInTheDocument();
    expect(screen.getByText("Nota link")).toBeInTheDocument();

    const selects = screen.getAllByRole("combobox") as HTMLSelectElement[];
    expect(selects.map((select) => select.value)).toEqual(["synced", "pending"]);
    expect(Array.from(selects[0].options).map((option) => [option.value, option.textContent])).toEqual([
      ["manual", "Manual"],
      ["pending", "Pending"],
      ["synced", "Synced"],
    ]);
    const updateButtons = screen.getAllByRole("button", { name: "Aggiorna sync" });

    fireEvent.click(updateButtons[0]);
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(mocks.updateLink).toHaveBeenLastCalledWith("token-1", "practice-1", "link-1", { sync_status: "manual" });

    fireEvent.change(selects[1], { target: { value: "synced" } });
    expect(selects[1].value).toBe("synced");
    fireEvent.click(updateButtons[1]);
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(2));
    expect(mocks.updateLink).toHaveBeenLastCalledWith("token-1", "practice-1", "link-2", { sync_status: "synced" });
    await waitFor(() => expect(updateButtons[1]).not.toBeDisabled());

    mocks.updateLink.mockRejectedValueOnce(new Error("Sync rifiutato"));
    fireEvent.click(updateButtons[0]);
    expect(await screen.findByText("Sync rifiutato")).toBeInTheDocument();
    await waitFor(() => expect(updateButtons[0]).not.toBeDisabled());

    mocks.updateLink.mockRejectedValueOnce("boom");
    fireEvent.click(updateButtons[0]);
    expect(await screen.findByText("Impossibile aggiornare il link GIS")).toBeInTheDocument();
    expect(screen.queryByText("Sync rifiutato")).toBeNull();
    await waitFor(() => expect(updateButtons[0]).not.toBeDisabled());
    expect(onUpdated).toHaveBeenCalledTimes(2);
  });

  test("creates GIS links, resets the form and reports failures", async () => {
    const pending = deferred<undefined>();
    mocks.createLink.mockReturnValueOnce(pending.promise);
    const { onUpdated } = renderPanel({ links: [link({})] });
    await waitFor(() => expect(screen.getByText("0/0 con geometria")).toBeInTheDocument());

    const create = screen.getByRole("button", { name: "Crea link GIS" });
    expect(create).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Layer name"), { target: { value: "   " } });
    expect(create).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText("Layer name"), { target: { value: "Layer X" } });
    fireEvent.change(screen.getByPlaceholderText("Feature ID"), { target: { value: "F1" } });
    fireEvent.change(screen.getByPlaceholderText("Geometry ref"), { target: { value: "G1" } });
    fireEvent.change(screen.getByPlaceholderText("Note"), { target: { value: "N1" } });
    expect(create).not.toBeDisabled();
    fireEvent.click(create);
    expect(create).toBeDisabled();
    expect(screen.getByRole("button", { name: "Aggiorna sync" })).toBeDisabled();
    await act(async () => {
      pending.resolve(undefined);
      await pending.promise;
    });
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(mocks.createLink).toHaveBeenLastCalledWith("token-1", "practice-1", {
      layer_name: "Layer X",
      feature_id: "F1",
      geometry_ref: "G1",
      notes: "N1",
    });
    expect(screen.getByPlaceholderText("Layer name")).toHaveValue("");
    expect(screen.getByPlaceholderText("Feature ID")).toHaveValue("");
    expect(screen.getByPlaceholderText("Geometry ref")).toHaveValue("");
    expect(screen.getByPlaceholderText("Note")).toHaveValue("");
    await waitFor(() => expect(screen.getByRole("button", { name: "Aggiorna sync" })).not.toBeDisabled());

    mocks.createLink.mockRejectedValueOnce(new Error("Layer duplicato"));
    fireEvent.change(screen.getByPlaceholderText("Layer name"), { target: { value: "Layer Y" } });
    fireEvent.click(create);
    expect(await screen.findByText("Layer duplicato")).toBeInTheDocument();
    expect(mocks.createLink).toHaveBeenLastCalledWith("token-1", "practice-1", {
      layer_name: "Layer Y",
      feature_id: null,
      geometry_ref: null,
      notes: null,
    });
    expect(screen.getByPlaceholderText("Layer name")).toHaveValue("Layer Y");
    await waitFor(() => expect(create).not.toBeDisabled());

    mocks.createLink.mockRejectedValueOnce({ detail: "x" });
    fireEvent.click(create);
    expect(await screen.findByText("Impossibile creare il link GIS")).toBeInTheDocument();
    await waitFor(() => expect(create).not.toBeDisabled());
    expect(onUpdated).toHaveBeenCalledTimes(1);
  });
  test("refreshes after the API call and reports a failed refresh", async () => {
    const order: string[] = [];
    mocks.createLink.mockImplementation(async () => {
      order.push("create");
    });
    mocks.updateLink.mockImplementation(async () => {
      order.push("update");
    });
    const onUpdated = vi.fn(async () => {
      order.push("refresh");
    });
    renderPanel({ links: [link({})], onUpdated });
    await waitFor(() => expect(screen.getByText("0/0 con geometria")).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText("Layer name"), { target: { value: "Layer Z" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea link GIS" }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna sync" }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(2));
    expect(order).toEqual(["create", "refresh", "update", "refresh"]);

    onUpdated.mockRejectedValueOnce(new Error("Refresh fallito"));
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna sync" }));
    expect(await screen.findByText("Refresh fallito")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Aggiorna sync" })).not.toBeDisabled());

    onUpdated.mockRejectedValueOnce("refresh");
    fireEvent.change(screen.getByPlaceholderText("Layer name"), { target: { value: "Layer W" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea link GIS" }));
    expect(await screen.findByText("Impossibile creare il link GIS")).toBeInTheDocument();
    expect(screen.queryByText("Refresh fallito")).toBeNull();
    expect(screen.getByPlaceholderText("Layer name")).toHaveValue("");
    expect(mocks.createLink).toHaveBeenCalledTimes(2);
  });
});
