import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { DistrettoGisPreview } from "@/components/catasto/distretti/distretto-gis-preview";
import type { CatDistretto, CatDistrettoKpi } from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoGetDistrettoGeojson: vi.fn(),
  mapProps: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoGetDistrettoGeojson: mocks.catastoGetDistrettoGeojson,
}));

vi.mock("next/dynamic", () => ({
  default: (_loader: unknown, options?: { loading?: () => React.ReactNode }) =>
    function MockMapContainer(props: Record<string, unknown>) {
      mocks.mapProps.push(props);
      (props.onGeometryDrawn as ((geometry: GeoJSON.Geometry) => void) | undefined)?.({
        type: "Point",
        coordinates: [8.5, 39.8],
      });
      (props.onSelectionCleared as (() => void) | undefined)?.();
      return (
        <div>
          {options?.loading?.()}
          <div data-testid="distretto-gis-map" />
        </div>
      );
    },
}));

const distretto: CatDistretto = {
  id: "distretto-1",
  num_distretto: "01",
  nome_distretto: "Sinis Nord Est",
  decreto_istitutivo: null,
  data_decreto: null,
  attivo: true,
  note: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const kpi: CatDistrettoKpi = {
  distretto_id: "distretto-1",
  anno: 2026,
  num_distretto: "01",
  totale_particelle: 12,
  totale_utenze: 7,
  totale_anomalie: 0,
  anomalie_error: 0,
  importo_totale_0648: "100",
  importo_totale_0985: "40",
  superficie_irrigabile_mq: "125000",
};

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}

describe("DistrettoGisPreview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mapProps.length = 0;
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGetDistrettoGeojson.mockResolvedValue({
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [8.5, 39.8],
            [8.6, 39.8],
            [8.6, 39.9],
            [8.5, 39.9],
            [8.5, 39.8],
          ],
        ],
      },
      properties: {
        num_distretto: "01",
        particelle_bounds_geometry: {
          type: "Polygon",
          coordinates: [
            [
              [8.45, 39.75],
              [8.68, 39.75],
              [8.68, 39.94],
              [8.45, 39.94],
              [8.45, 39.75],
            ],
          ],
        },
        particelle_preview_geometry: {
          type: "MultiPolygon",
          coordinates: [
            [
              [
                [8.5, 39.8],
                [8.55, 39.8],
                [8.55, 39.85],
                [8.5, 39.85],
                [8.5, 39.8],
              ],
            ],
          ],
        },
      },
    });
  });

  test("renders a read-only GIS preview filtered on the district", async () => {
    render(<DistrettoGisPreview distretto={distretto} kpi={kpi} />);

    expect(screen.getByText("Vista GIS read-only")).toBeInTheDocument();
    expect(screen.getByText("Particelle del distretto 01")).toBeInTheDocument();
    expect(screen.getByText("12 particelle")).toBeInTheDocument();
    expect(screen.getByText("12,5 ha")).toBeInTheDocument();
    expect(screen.getByTestId("distretto-gis-map")).toBeInTheDocument();

    await waitFor(() => {
      expect(mocks.catastoGetDistrettoGeojson).toHaveBeenCalledWith("token", "distretto-1");
    });
    await waitFor(() => {
      expect(mocks.mapProps.at(-1)?.focusSignal).toBe(1);
    });

    const props = mocks.mapProps.at(-1);
    expect(props?.token).toBeNull();
    expect(props?.filters).toEqual({ num_distretto: "01" });
    expect(props?.mapLayers).toEqual(
      expect.objectContaining({
        distretto: "01",
        distrettiOpacity: 0.08,
        particelleOpacity: 0.96,
        particelleColorMode: "district_preview",
        showParticelleFill: true,
        showParticelleTiles: false,
        showDeliveryPoints: false,
      }),
    );
    expect(props?.focusGeojson).toEqual(
      expect.objectContaining({
        type: "FeatureCollection",
        features: expect.arrayContaining([
          expect.objectContaining({ properties: expect.objectContaining({ num_distretto: "01" }) }),
          expect.objectContaining({ properties: { source: "particelle_bounds" } }),
        ]),
      }),
    );
    expect(props?.overlayLayers).toEqual([
      expect.objectContaining({
        layer_key: "distretto-distretto-1-particelle-preview",
        name: "Particelle distretto 01",
        color: "#F97316",
        outlineColor: "#C2410C",
        opacity: 0.85,
        outlineOpacity: 0.45,
        outlineWidth: 0.3,
        showFill: true,
        showCentroids: false,
        geojson: expect.objectContaining({
          type: "FeatureCollection",
          features: [expect.objectContaining({ properties: { source: "particelle_preview" } })],
        }),
      }),
      expect.objectContaining({
        layer_key: "distretto-distretto-1",
        name: "Distretto 01",
        color: "#FED7AA",
        outlineColor: "#7C2D12",
        opacity: 0.9,
        outlineWidth: 2.2,
        showFill: false,
        showCentroids: false,
        geojson: expect.objectContaining({
          type: "FeatureCollection",
          features: [expect.objectContaining({ properties: expect.objectContaining({ num_distretto: "01" }) })],
        }),
      }),
    ]);
    expect(props?.focusOptions).toEqual({
      padding: 56,
      maxZoom: 11.8,
      duration: 450,
    });
  });

  test("keeps the map visible when the focus geometry cannot be loaded", async () => {
    mocks.catastoGetDistrettoGeojson.mockRejectedValueOnce(new Error("GeoJSON non disponibile"));

    render(<DistrettoGisPreview distretto={distretto} kpi={null} />);

    expect(screen.getByTestId("distretto-gis-map")).toBeInTheDocument();
    expect(await screen.findByText(/GeoJSON non disponibile/i)).toBeInTheDocument();
    expect(mocks.mapProps.at(-1)?.focusGeojson).toBeNull();
  });

  test("uses the default error when the focus endpoint rejects with a primitive value", async () => {
    mocks.catastoGetDistrettoGeojson.mockRejectedValueOnce("errore primitivo");

    render(<DistrettoGisPreview distretto={distretto} kpi={kpi} />);

    expect(
      await screen.findByText(/Impossibile centrare il distretto sulla mappa/i),
    ).toBeInTheDocument();
  });

  test("renders the focus error banner with the full fallback notice", async () => {
    mocks.catastoGetDistrettoGeojson.mockRejectedValueOnce(new Error("GeoJSON non disponibile"));

    render(<DistrettoGisPreview distretto={distretto} kpi={kpi} />);

    const banner = await screen.findByText(
      "GeoJSON non disponibile. La mappa resta disponibile, ma potrebbe aprirsi sul perimetro generale.",
    );
    expect(banner.tagName).toBe("DIV");
    expect(banner).toHaveClass("border-t", "border-amber-100", "bg-amber-50", "px-5", "py-3", "text-sm", "text-amber-800");
    expect(banner.parentElement?.tagName).toBe("SECTION");
    expect(banner.parentElement?.lastElementChild).toBe(banner);
  });

  test("does not render the focus error banner when the geometry loads", async () => {
    render(<DistrettoGisPreview distretto={distretto} kpi={kpi} />);

    await waitFor(() => expect(mocks.mapProps.at(-1)?.focusGeojson).not.toBeNull());
    expect(screen.queryByText(/La mappa resta disponibile/)).not.toBeInTheDocument();
  });

  test.each(["8", "08"])("passes num_distretto %s through without normalization", async (numDistretto) => {
    render(<DistrettoGisPreview distretto={{ ...distretto, num_distretto: numDistretto }} kpi={kpi} />);

    await waitFor(() => expect(mocks.mapProps.at(-1)?.focusGeojson).not.toBeNull());
    const props = mocks.mapProps.at(-1);
    expect(props?.filters).toEqual({ num_distretto: numDistretto });
    expect((props?.mapLayers as { distretto: string }).distretto).toBe(numDistretto);
    expect(
      (props?.overlayLayers as Array<{ name: string }>).map((layer) => layer.name),
    ).toEqual([`Particelle distretto ${numDistretto}`, `Distretto ${numDistretto}`]);
    expect(screen.getByText(`Particelle del distretto ${numDistretto}`)).toBeInTheDocument();
  });

  test("does not request focus geometry without an auth token", () => {
    mocks.getStoredAccessToken.mockReturnValueOnce(null);

    render(<DistrettoGisPreview distretto={distretto} kpi={null} />);

    expect(screen.getByText("0 particelle")).toBeInTheDocument();
    expect(screen.getByText("0,0 ha")).toBeInTheDocument();
    expect(mocks.catastoGetDistrettoGeojson).not.toHaveBeenCalled();
  });

  test("keeps focus disabled when the endpoint returns no geometry", async () => {
    mocks.catastoGetDistrettoGeojson.mockResolvedValueOnce({
      type: "Feature",
      geometry: null,
      properties: {},
    });

    render(<DistrettoGisPreview distretto={distretto} kpi={kpi} />);

    await waitFor(() => {
      expect(mocks.catastoGetDistrettoGeojson).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(mocks.mapProps.at(-1)?.focusGeojson).toBeNull();
    });
  });

  test("handles numeric and non-finite hectare inputs", () => {
    render(
      <DistrettoGisPreview
        distretto={distretto}
        kpi={{
          ...kpi,
          totale_particelle: 0,
          superficie_irrigabile_mq: Number.NaN as unknown as string,
        }}
      />,
    );

    expect(screen.getByText("0 particelle")).toBeInTheDocument();
    expect(screen.getByText("0,0 ha")).toBeInTheDocument();
  });

  test("ignores late geometry responses after unmount", async () => {
    const deferred = createDeferred<{
      type: "Feature";
      geometry: GeoJSON.Geometry;
      properties: Record<string, unknown>;
    }>();
    mocks.catastoGetDistrettoGeojson.mockReturnValueOnce(deferred.promise);

    const { unmount } = render(<DistrettoGisPreview distretto={distretto} kpi={kpi} />);
    unmount();
    deferred.resolve({
      type: "Feature",
      geometry: { type: "Point", coordinates: [8.5, 39.8] },
      properties: {},
    });

    await expect(deferred.promise).resolves.toEqual(expect.any(Object));
  });

  test("ignores late geometry errors after unmount", async () => {
    const deferred = createDeferred<never>();
    mocks.catastoGetDistrettoGeojson.mockReturnValueOnce(deferred.promise);

    const { unmount } = render(<DistrettoGisPreview distretto={distretto} kpi={kpi} />);
    unmount();
    deferred.reject(new Error("late error"));

    await expect(deferred.promise).rejects.toThrow("late error");
  });
});
