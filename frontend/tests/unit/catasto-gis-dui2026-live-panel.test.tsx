import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { Dui2026LivePanel } from "@/components/catasto/gis/Dui2026LivePanel";
import type { Dui2026LayerResponse } from "@/types/gis";


describe("Dui2026LivePanel", () => {
  test("renders loading state", () => {
    render(
      <Dui2026LivePanel
        data={null}
        loading
        error={null}
        visible
        onToggleVisible={() => undefined}
      />,
    );

    expect(screen.getByText("Caricamento layer DUI 2026 dal NAS…")).toBeInTheDocument();
  });

  test("renders error state", () => {
    render(
      <Dui2026LivePanel
        data={null}
        loading={false}
        error="NAS non raggiungibile"
        visible={false}
        onToggleVisible={() => undefined}
      />,
    );

    expect(screen.getByText("NAS non raggiungibile")).toBeInTheDocument();
  });

  test("renders stats and toggles visibility", () => {
    const onToggleVisible = vi.fn();
    render(
      <Dui2026LivePanel
        data={{
          label: "DUI 2026 live",
          source_path: "/tmp/Dui2026-TOTALE-al_25-06-2026.shp",
          source_filename: "Dui2026-TOTALE-al_25-06-2026.shp",
          source_date: "2026-06-25",
          source_updated_at: "2026-06-26T07:43:00",
          rendering_mode: "geojson_fallback",
          stats: {
            total_polygons: 9445,
            in_ruolo_2025: 6123,
            not_in_ruolo_2025: 3322,
            with_contatore: 5010,
            without_contatore: 4435,
            with_telerilev: 1220,
          },
          geojson: { type: "FeatureCollection", features: [] },
        }}
        loading={false}
        error={null}
        visible={false}
        onToggleVisible={onToggleVisible}
      />,
    );

    expect(screen.getByText("9445")).toBeInTheDocument();
    expect(screen.getByText("6123")).toBeInTheDocument();
    expect(screen.getByText("3322")).toBeInTheDocument();
    expect(screen.getByText(/Snapshot/)).toHaveTextContent("2026-06-25");

    fireEvent.click(screen.getByRole("button", { name: "Nascosto" }));

    expect(onToggleVisible).toHaveBeenCalledTimes(1);
  });
});

function buildData(overrides: Partial<Dui2026LayerResponse> = {}): Dui2026LayerResponse {
  return {
    label: "DUI 2026",
    year: 2026,
    source_path: "/synthetic/dui_2026.shp",
    source_filename: "dui_2026.shp",
    source_date: "2026-10-01",
    source_updated_at: "2026-10-01T08:00:00Z",
    tile_layer: "dui_2026",
    rendering_mode: "martin_tiles",
    stats: {
      total_polygons: 12345,
      in_ruolo_2025: 98765,
      not_in_ruolo_2025: 24690,
      with_contatore: 15000,
      without_contatore: 10845,
      with_telerilev: 321,
    },
    geojson: { type: "FeatureCollection", features: [] },
    ...overrides,
  };
}

const DISABLED_CLASS = "cursor-not-allowed opacity-60";

describe("Dui2026LivePanel characterization", () => {
  test("renders a visible loaded layer with stats, source and Martin tile rendering", () => {
    const onToggleVisible = vi.fn();
    render(<Dui2026LivePanel data={buildData()} loading={false} error={null} visible onToggleVisible={onToggleVisible} />);

    expect(screen.getByText("Layer live NAS")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "DUI 2026" })).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Visibile" });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("border-cyan-200 bg-cyan-100 text-cyan-800");
    expect(button.className).not.toContain(DISABLED_CLASS);
    expect(button.querySelector("span")).toHaveClass("bg-cyan-500");
    fireEvent.click(button);
    expect(onToggleVisible).toHaveBeenCalledTimes(1);

    expect(screen.getByText("12.345")).toBeInTheDocument();
    expect(screen.getByText("poligoni")).toBeInTheDocument();
    expect(screen.getByText("98.765")).toBeInTheDocument();
    expect(screen.getAllByText("in ruolo 2025")).toHaveLength(2);
    expect(screen.getByText("24.690")).toBeInTheDocument();
    expect(screen.getByText("fuori ruolo")).toBeInTheDocument();
    expect(screen.getByText("Contatore: 15.000")).toBeInTheDocument();
    expect(screen.getByText("Senza contatore: 10.845")).toBeInTheDocument();
    expect(screen.getByText("Telerilev.: 321")).toBeInTheDocument();
    expect(screen.getByText("2026-10-01")).toBeInTheDocument();
    expect(screen.getByText("dui_2026.shp")).toBeInTheDocument();
    expect(screen.getByText("tile Martin dui_2026")).toBeInTheDocument();
    expect(screen.getByText("non presente a ruolo 2025")).toBeInTheDocument();
    expect(screen.queryByText("Caricamento layer DUI 2026 dal NAS…")).not.toBeInTheDocument();
  });

  test("trims the Martin label when the tile layer is missing and shows the hidden state", () => {
    render(<Dui2026LivePanel data={buildData({ tile_layer: null })} loading={false} error={null} visible={false} onToggleVisible={vi.fn()} />);

    const button = screen.getByRole("button", { name: "Nascosto" });
    expect(button).toBeEnabled();
    expect(button.className).toContain("border-gray-200 bg-white text-gray-600");
    expect(button.className).not.toContain(DISABLED_CLASS);
    expect(button.querySelector("span")).toHaveClass("bg-gray-300");
    expect(screen.getByText("tile Martin")).toBeInTheDocument();
  });

  test("disables the toggle and shows only the loading message while loading with data", () => {
    const onToggleVisible = vi.fn();
    render(<Dui2026LivePanel data={buildData()} loading error="ignorato" visible onToggleVisible={onToggleVisible} />);

    const button = screen.getByRole("button", { name: "Visibile" });
    expect(button).toBeDisabled();
    expect(button.className).toContain(DISABLED_CLASS);
    fireEvent.click(button);
    expect(onToggleVisible).not.toHaveBeenCalled();
    expect(screen.getByText("Caricamento layer DUI 2026 dal NAS…")).toBeInTheDocument();
    expect(screen.queryByText("ignorato")).not.toBeInTheDocument();
    expect(screen.queryByText("poligoni")).not.toBeInTheDocument();
  });

  test("disables the toggle without data and shows the error instead of stats", () => {
    render(<Dui2026LivePanel data={null} loading={false} error="NAS non raggiungibile" visible={false} onToggleVisible={vi.fn()} />);

    const button = screen.getByRole("button", { name: "Nascosto" });
    expect(button).toBeDisabled();
    expect(button.className).toContain(DISABLED_CLASS);
    expect(screen.getByText("NAS non raggiungibile")).toHaveClass("text-rose-700");
    expect(screen.queryByText("poligoni")).not.toBeInTheDocument();
  });

  test("hides stats when an error accompanies loaded data", () => {
    render(<Dui2026LivePanel data={buildData()} loading={false} error="Errore lettura" visible onToggleVisible={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Visibile" })).toBeEnabled();
    expect(screen.getByText("Errore lettura")).toBeInTheDocument();
    expect(screen.queryByText("poligoni")).not.toBeInTheDocument();
  });

  test("renders only the header when idle without data or error", () => {
    const { container } = render(<Dui2026LivePanel data={null} loading={false} error={null} visible={false} onToggleVisible={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Nascosto" })).toBeDisabled();
    expect(container.querySelectorAll("section > p")).toHaveLength(0);
    expect(screen.queryByText("poligoni")).not.toBeInTheDocument();
  });
});
