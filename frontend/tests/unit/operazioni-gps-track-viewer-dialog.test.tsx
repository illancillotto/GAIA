import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  mapConstructor: vi.fn(),
  markerConstructor: vi.fn(),
  boundsExtend: vi.fn(),
}));

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: vi.fn(),
  GPUInitializationError: class extends Error {
    statusMessage = null;
    constructor() { super("context lost"); }
  },
  Map: function Map(options: unknown) {
    return mocks.mapConstructor(options);
  },
  Marker: function Marker(options: unknown) {
    return mocks.markerConstructor(options);
  },
  NavigationControl: function NavigationControl() {},
  LngLatBounds: class {
    extend = mocks.boundsExtend;
  },
}));

import { GPUInitializationError } from "maplibre-gl";
import { OperazioniGpsTrackViewerDialog } from "@/components/operazioni/gps-track-viewer-dialog";

const point = { latitude: 39.9, longitude: 8.6, timestamp: "2026-09-09T10:00:00Z" };
const baseProps = {
  open: true,
  title: "Attivita GPS",
  points: [point],
  bounds: null,
  summary: null,
  viewerMode: "track",
  usesRawPayload: true,
  onClose: vi.fn(),
};

function createMap() {
  const handlers = new Map<string, (event?: unknown) => void>();
  return {
    handlers,
    addControl: vi.fn(),
    addSource: vi.fn(),
    addLayer: vi.fn(),
    easeTo: vi.fn(),
    fitBounds: vi.fn(),
    remove: vi.fn(),
    on: vi.fn((type: string, callback: (event?: unknown) => void) => handlers.set(type, callback)),
  };
}

function createMarker() {
  const marker = {
    setLngLat: vi.fn(),
    addTo: vi.fn(),
  };
  marker.setLngLat.mockReturnValue(marker);
  marker.addTo.mockReturnValue(marker);
  return marker;
}

describe("OperazioniGpsTrackViewerDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => ({}),
    });
    mocks.mapConstructor.mockImplementation(() => createMap());
    mocks.markerConstructor.mockImplementation(() => createMarker());
  });

  test("does not initialize a map while closed or without points", () => {
    const { rerender } = render(<OperazioniGpsTrackViewerDialog {...baseProps} open={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    rerender(<OperazioniGpsTrackViewerDialog {...baseProps} points={[]} />);
    expect(screen.getByText("Traccia non disponibile")).toBeInTheDocument();
    expect(mocks.mapConstructor).not.toHaveBeenCalled();
  });

  test("renders one point, reports WebGL errors and removes the map", () => {
    const map = createMap();
    mocks.mapConstructor.mockReturnValueOnce(map);
    const view = render(<OperazioniGpsTrackViewerDialog {...baseProps} />);

    act(() => map.handlers.get("load")?.());
    expect(map.addSource).toHaveBeenCalledWith("activity-track", expect.objectContaining({
      data: expect.objectContaining({ geometry: { type: "Point", coordinates: [8.6, 39.9] } }),
    }));
    expect(map.easeTo).toHaveBeenCalledWith({ center: [8.6, 39.9], zoom: 14 });
    expect(mocks.markerConstructor).toHaveBeenCalledOnce();

    act(() => map.handlers.get("error")?.({ error: new Error("unrelated") }));
    expect(screen.queryByText("unrelated")).not.toBeInTheDocument();
    act(() => map.handlers.get("error")?.({ error: new GPUInitializationError({}, null) }));
    expect(screen.getByRole("alert")).toHaveTextContent("context lost");
    view.unmount();
    expect(map.remove).toHaveBeenCalledOnce();
  });

  test("renders a line, endpoints, sampled timeline and bounds", () => {
    const map = createMap();
    mocks.mapConstructor.mockReturnValueOnce(map);
    const points = Array.from({ length: 13 }, (_, index) => ({
      latitude: 39.9 + index / 100,
      longitude: 8.6 + index / 100,
      timestamp: null,
    }));
    render(
      <OperazioniGpsTrackViewerDialog
        {...baseProps}
        points={points}
        bounds={{ min_latitude: 39.9, max_latitude: 40.02, min_longitude: 8.6, max_longitude: 8.72 }}
        summary={{ provider_name: "provider", total_distance_km: 12, total_duration_seconds: 3600 }}
        viewerMode="segment"
        usesRawPayload={false}
      />,
    );

    act(() => map.handlers.get("load")?.());
    expect(map.addLayer).toHaveBeenCalledWith(expect.objectContaining({ id: "activity-track-line" }));
    expect(mocks.markerConstructor).toHaveBeenCalledTimes(2);
    expect(mocks.boundsExtend).toHaveBeenCalledTimes(12);
    expect(map.fitBounds).toHaveBeenCalled();
    expect(screen.getByText(/Timeline campionata: 12 punti/)).toBeInTheDocument();
    expect(screen.getByText("Segmento sintetico")).toBeInTheDocument();
  });

  test("shows WebGL2 and constructor failures", () => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => null,
    });
    const unsupported = render(<OperazioniGpsTrackViewerDialog {...baseProps} />);
    expect(screen.getByRole("alert")).toHaveTextContent("WebGL2");
    unsupported.unmount();

    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => ({}),
    });
    mocks.mapConstructor.mockImplementationOnce(() => {
      throw new Error("GPU offline");
    });
    render(<OperazioniGpsTrackViewerDialog {...baseProps} />);
    expect(screen.getByRole("alert")).toHaveTextContent("GPU offline");
  });
  test("characterizes dialog chrome, metrics, coordinates, timeline labels and timestamps", () => {
    const onClose = vi.fn();
    const points = [
      { latitude: 39.1, longitude: 8.1, timestamp: "2026-09-09T10:00:00Z" },
      { latitude: 39.2, longitude: 8.2, timestamp: "" },
      { latitude: 39.3, longitude: 8.3 },
      { latitude: 39.4, longitude: 8.4, timestamp: "2026-09-09T11:30:00Z" },
    ];
    const startLabel = new Date("2026-09-09T10:00:00Z").toLocaleString("it-IT");
    const endLabel = new Date("2026-09-09T11:30:00Z").toLocaleString("it-IT");
    render(
      <OperazioniGpsTrackViewerDialog
        {...baseProps}
        onClose={onClose}
        points={points}
        bounds={{ min_latitude: 39.1, max_latitude: null, min_longitude: 8.1, max_longitude: 8.4 }}
        summary={{ provider_name: "garmin", provider_track_id: "trk-1", source_type: "api", total_distance_km: 0, total_duration_seconds: null }}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByText("Viewer GPS")).toBeInTheDocument();
    expect(within(dialog).getByText("Attivita GPS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledOnce();

    expect(screen.getByText("Traccia completa")).toBeInTheDocument();
    expect(screen.getByText("La mappa usa i punti estratti dal payload GPS grezzo.")).toBeInTheDocument();
    expect(screen.getByText("Punti disponibili").nextElementSibling).toHaveTextContent(/^4$/);
    expect(screen.getByText("Distanza").nextElementSibling).toHaveTextContent(/^0 km$/);
    expect(screen.getByText("Durata").nextElementSibling).toHaveTextContent(/^—$/);
    expect(screen.getByText("Provider").nextElementSibling).toHaveTextContent(/^garmin$/);
    expect(screen.getByText("Source type").nextElementSibling).toHaveTextContent(/^api$/);
    expect(screen.getByText("Track ID").nextElementSibling).toHaveTextContent(/^trk-1$/);

    const start = screen.getAllByText("Start")[0].parentElement as HTMLElement;
    expect(start.children[1]).toHaveTextContent(/^39\.100000 \/ 8\.100000$/);
    expect(start.children[2]).toHaveTextContent(startLabel);
    const end = screen.getAllByText("End")[0].parentElement as HTMLElement;
    expect(end.children[1]).toHaveTextContent(/^39\.400000 \/ 8\.400000$/);
    expect(end.children[2]).toHaveTextContent(endLabel);

    for (const [label, value] of [["Lat min", "39.100000"], ["Lat max", "—"], ["Lon min", "8.100000"], ["Lon max", "8.400000"]]) {
      expect(screen.getByText(label).nextElementSibling).toHaveTextContent(new RegExp(`^${value}$`));
    }

    const timeline = ["Punto 1", "Punto 2", "Punto 3", "Punto 4"].map(
      (label) => screen.getByText(label).closest("div.rounded-xl") as HTMLElement,
    );
    expect(timeline.map((item) => within(item).getByText(/^(Start|Track|End)$/).textContent)).toEqual(["Start", "Track", "Track", "End"]);
    expect(timeline.map((item) => (item.lastElementChild as HTMLElement).textContent)).toEqual([
      startLabel,
      "Timestamp non disponibile",
      "Timestamp non disponibile",
      endLabel,
    ]);
    expect(screen.queryByText(/Timeline campionata/)).not.toBeInTheDocument();
  });

  test("characterizes the empty viewer fallbacks", () => {
    render(<OperazioniGpsTrackViewerDialog {...baseProps} points={[]} viewerMode={null} />);
    expect(screen.getByText("Segmento sintetico")).toBeInTheDocument();
    expect(screen.getByText("Nessun punto disponibile nel viewer GPS.")).toBeInTheDocument();
    expect(screen.getByText("Distanza").nextElementSibling).toHaveTextContent(/^—$/);
    expect(screen.getByText("Provider").nextElementSibling).toHaveTextContent(/^—$/);
    expect(screen.getByText("Source type").nextElementSibling).toHaveTextContent(/^—$/);
    expect(screen.getByText("Track ID").nextElementSibling).toHaveTextContent(/^—$/);
    expect(screen.getByText("Lat min").nextElementSibling).toHaveTextContent(/^—$/);
    for (const label of ["Start", "End"]) {
      const block = screen.getByText(label).parentElement as HTMLElement;
      expect(block.children[1]).toHaveTextContent(/^— \/ —$/);
      expect(block.children[2]).toHaveTextContent(/^Timestamp non disponibile$/);
    }
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("characterizes the summary-based copy and the value styling of the detail rows", () => {
    render(
      <OperazioniGpsTrackViewerDialog
        {...baseProps}
        usesRawPayload={false}
        summary={{ provider_name: "garmin", provider_track_id: "trk-1", source_type: "api", total_distance_km: 3.5, total_duration_seconds: 90 }}
      />,
    );
    expect(
      screen.getByText("La mappa usa start/end dal summary perché il payload non espone la polilinea completa."),
    ).toBeInTheDocument();
    const valueClasses = ["Punti disponibili", "Distanza", "Durata", "Provider", "Source type", "Track ID"].map(
      (label) => [label, screen.getByText(label).nextElementSibling?.className, screen.getByText(label).nextElementSibling?.textContent],
    );
    expect(valueClasses).toEqual([
      ["Punti disponibili", "font-semibold text-gray-900", "1"],
      ["Distanza", "font-semibold text-gray-900", "3.5 km"],
      ["Durata", "font-semibold text-gray-900", "90 sec"],
      ["Provider", "truncate font-semibold text-gray-900", "garmin"],
      ["Source type", "font-semibold text-gray-900", "api"],
      ["Track ID", "truncate font-semibold text-gray-900", "trk-1"],
    ]);
    for (const label of ["Punti disponibili", "Source type"]) {
      expect(screen.getByText(label).parentElement).toHaveClass("flex", "items-center", "justify-between", "gap-4");
    }
  });
});
