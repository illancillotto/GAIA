import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { CatParticellaDetail } from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  map: vi.fn(),
  dialog: vi.fn(),
  token: "token" as string | null,
  geojson: vi.fn(),
  loader: null as null | (() => Promise<unknown>),
  loading: null as null | (() => ReactNode),
}));

vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>, options: { loading: () => ReactNode }) => {
    mocks.loader = loader;
    mocks.loading = options.loading;
    return (props: object) => {
      mocks.map(props);
      return <div data-testid="map" />;
    };
  },
}));
vi.mock("@/components/catasto/gis/MapContainer", () => ({ default: () => null }));
vi.mock("@/components/catasto/gis/ParticellaGisDialog", () => ({
  ParticellaGisDialog: (props: { centroid: unknown; onClose: () => void }) => {
    mocks.dialog(props);
    return <div role="dialog"><button type="button" onClick={props.onClose}>Chiudi GIS</button></div>;
  },
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => mocks.token }));
vi.mock("@/lib/api/catasto", () => ({ catastoGetParticellaGeojson: mocks.geojson }));

import { ParticellaGisSection } from "@/app/catasto/particelle/[id]/particella-gis-section";

const parcel = {
  id: "parcel-1",
  comune_id: "comune-1",
  nome_comune: "Santa Giusta",
  cod_comune_capacitas: 280,
  codice_catastale: "I205",
  foglio: "20",
  particella: "755",
  subalterno: null,
  num_distretto: "22",
  nome_distretto: "Distretto 22",
  superficie_mq: null,
  superficie_grafica_mq: "5900",
} as unknown as CatParticellaDetail;

const feature = {
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [[[8.6, 39.8], [8.61, 39.8], [8.61, 39.81], [8.6, 39.8]]] },
  properties: { centroid: { type: "Point", coordinates: [8.605, 39.805] } },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe("ParticellaGisSection", () => {
  beforeEach(() => {
    mocks.map.mockClear();
    mocks.dialog.mockClear();
    mocks.token = "token";
    mocks.geojson.mockReset().mockResolvedValue(feature);
    window.localStorage.setItem("gaia.access_token", "token");
  });

  test("shows the parcel on the map and opens it full screen", async () => {
    render(<ParticellaGisSection item={parcel} />);

    expect(screen.getByRole("status")).toHaveTextContent("Caricamento della geometria…");
    expect(screen.getByRole("button", { name: "Apri a schermo intero" })).toBeDisabled();
    expect(await screen.findByTestId("map")).toBeInTheDocument();
    expect(mocks.geojson).toHaveBeenCalledWith("token", "parcel-1");
    expect(mocks.map).toHaveBeenLastCalledWith(expect.objectContaining({
      selectedIds: ["parcel-1"],
      basemap: "satellite",
      focusSignal: 1,
      focusGeojson: expect.objectContaining({ features: [expect.objectContaining({ properties: expect.objectContaining({ id: "parcel-1" }) })] }),
      overlayLayers: [expect.objectContaining({ layer_key: "particella-parcel-1" })],
    }));
    const props = mocks.map.mock.lastCall![0] as { onGeometryDrawn: () => void; onSelectionCleared: () => void };
    expect(props.onGeometryDrawn()).toBeUndefined();
    expect(props.onSelectionCleared()).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Apri a schermo intero" }));
    expect(mocks.dialog).toHaveBeenLastCalledWith(expect.objectContaining({ open: true, centroid: { lon: 8.605, lat: 39.805 } }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi GIS" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("waits for the parcel before showing the section", () => {
    const { container } = render(<ParticellaGisSection item={null} />);
    expect(container).toBeEmptyDOMElement();
    expect(mocks.geojson).not.toHaveBeenCalled();
  });

  test("renders the loading placeholder and lazy loads the map", async () => {
    render(<>{mocks.loading!()}</>);
    expect(screen.getByText("Caricamento mappa…")).toBeInTheDocument();
    await expect(mocks.loader!()).resolves.toBeDefined();
  });

  test("explains a parcel without geometry", async () => {
    mocks.geojson.mockResolvedValue({ type: "Feature", geometry: null, properties: {} });
    render(<ParticellaGisSection item={parcel} />);
    expect(await screen.findByText("La particella non ha una geometria sul GIS.")).toBeInTheDocument();
    expect(screen.queryByTestId("map")).not.toBeInTheDocument();
  });

  test("explains a failed geometry lookup", async () => {
    mocks.geojson.mockRejectedValue(new Error("offline"));
    render(<ParticellaGisSection item={parcel} />);
    expect(await screen.findByText("Geometria non disponibile: riprova più tardi.")).toBeInTheDocument();
  });

  test("does not query without a session", () => {
    mocks.token = null;
    render(<ParticellaGisSection item={parcel} />);
    expect(mocks.geojson).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento della geometria…");
  });

  test("ignores the geometry of a parcel no longer displayed", async () => {
    const first = deferred<typeof feature>();
    const failing = deferred<typeof feature>();
    mocks.geojson.mockReturnValueOnce(first.promise).mockReturnValueOnce(failing.promise).mockResolvedValueOnce(feature);
    const { rerender, unmount } = render(<ParticellaGisSection item={parcel} />);
    rerender(<ParticellaGisSection item={{ ...parcel, id: "parcel-2" }} />);
    await act(async () => first.resolve(feature));
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento della geometria…");

    rerender(<ParticellaGisSection item={{ ...parcel, id: "parcel-3" }} />);
    expect(await screen.findByTestId("map")).toBeInTheDocument();
    unmount();
    await act(async () => failing.reject(new Error("late")));
    expect(mocks.geojson).toHaveBeenCalledTimes(3);
  });
});
