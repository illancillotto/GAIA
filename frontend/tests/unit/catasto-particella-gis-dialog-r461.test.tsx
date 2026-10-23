import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  map: vi.fn(),
  action: vi.fn(),
  token: vi.fn(() => "tok-r461"),
}));

vi.mock("next/dynamic", () => ({
  default: () => (props: object) => {
    mocks.map(props);
    return <div data-testid="map" />;
  },
}));

vi.mock("@/components/catasto/gis/ParticellaSchedaTerritorialeAction", () => ({
  default: (props: { particellaId: string }) => {
    mocks.action(props);
    return <div data-testid="scheda-action">{props.particellaId}</div>;
  },
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.token }));

import { ParticellaGisDialog } from "@/components/catasto/gis/ParticellaGisDialog";

const match = {
  particella_id: "p-461",
  foglio: "7",
  particella: "120",
  subalterno: null,
  comune: "Arborea",
  num_distretto: "08",
};

const geojson = {
  type: "Feature",
  geometry: { type: "Point", coordinates: [8.6, 39.8] },
  properties: { geometry_type: "Point" },
};

function renderOpen(centroid: { lon: number; lat: number } | null, overrides: Partial<typeof match> = {}) {
  return render(
    <ParticellaGisDialog
      open
      match={{ ...match, ...overrides } as never}
      geojson={geojson as never}
      centroid={centroid}
      onClose={() => undefined}
    />,
  );
}

function coordinateCells() {
  const lat = screen.getByText("Latitudine").nextElementSibling;
  const lon = screen.getByText("Longitudine").nextElementSibling;
  return [lat?.textContent, lon?.textContent];
}

describe("ParticellaGisDialog R461 characterization", () => {
  beforeEach(() => {
    mocks.map.mockClear();
    mocks.action.mockClear();
    mocks.token.mockClear();
  });

  test("formats finite coordinates with six it-IT decimals", () => {
    renderOpen({ lon: 8.123, lat: 39.9 });
    expect(coordinateCells()).toEqual(["39,900000", "8,123000"]);
  });

  test("formats zero and negative coordinates instead of the dash", () => {
    renderOpen({ lon: -0.5, lat: 0 });
    expect(coordinateCells()).toEqual(["0,000000", "-0,500000"]);
  });

  test("uses the dash for a missing centroid (undefined coordinates)", () => {
    renderOpen(null);
    expect(coordinateCells()).toEqual(["—", "—"]);
  });

  test("uses the dash for non-finite coordinates", () => {
    renderOpen({ lon: Number.NEGATIVE_INFINITY, lat: Number.NaN });
    expect(coordinateCells()).toEqual(["—", "—"]);
    mocks.map.mockClear();
    renderOpen({ lon: Number.POSITIVE_INFINITY, lat: Number.POSITIVE_INFINITY });
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(4);
  });

  test("keeps num_distretto as received (Q3) and the dialog a11y contract", () => {
    renderOpen({ lon: 8.6, lat: 39.8 });
    const dialog = screen.getByRole("dialog", { name: "GIS 7/120" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByRole("heading", { level: 2 })).toHaveTextContent(/^Fg\.7 Part\.120$/);
    expect(screen.getByText("Arborea · Distretto 08")).toBeInTheDocument();
    const osm = screen.getByRole("link", { name: "Apri su OSM" });
    expect(osm).toHaveAttribute("href", "https://www.openstreetmap.org/?mlat=39.8&mlon=8.6#map=18/39.8/8.6");
    expect(osm).toHaveAttribute("aria-disabled", "false");
    expect(osm).toHaveAttribute("target", "_blank");
    expect(osm).toHaveAttribute("rel", "noreferrer");
    expect(screen.getByRole("button", { name: "Chiudi" })).toHaveAttribute("type", "button");
  });

  test("keeps a three-digit district code untouched", () => {
    renderOpen({ lon: 8.6, lat: 39.8 }, { num_distretto: "291" });
    expect(screen.getByText("Arborea · Distretto 291")).toBeInTheDocument();
  });

  test("reads the token only while open and passes the map props", () => {
    const { rerender } = render(
      <ParticellaGisDialog open={false} match={match as never} geojson={geojson as never} centroid={null} onClose={() => undefined} />,
    );
    expect(mocks.token).not.toHaveBeenCalled();
    expect(screen.getByTestId("scheda-action")).toHaveTextContent("p-461");
    expect(mocks.map).not.toHaveBeenCalled();

    rerender(
      <ParticellaGisDialog open match={match as never} geojson={geojson as never} centroid={null} onClose={() => undefined} />,
    );
    expect(mocks.token).toHaveBeenCalledTimes(1);
    const props = mocks.map.mock.calls.at(-1)?.[0];
    expect(props).toEqual(
      expect.objectContaining({
        token: "tok-r461",
        selectedIds: ["p-461"],
        focusSignal: 1,
        basemap: "satellite",
        filters: {},
        className: "border border-gray-200",
      }),
    );
    expect(props.focusGeojson).toEqual({
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: geojson.geometry, properties: { geometry_type: "Point", id: "p-461" } }],
    });
    expect(props.overlayLayers).toEqual([
      expect.objectContaining({ layer_key: "particella-p-461", name: "Particella selezionata", geojson: props.focusGeojson }),
    ]);
    expect(screen.queryByTestId("scheda-action")).not.toBeInTheDocument();
  });
});
