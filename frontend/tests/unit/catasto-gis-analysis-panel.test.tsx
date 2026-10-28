import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import AnalysisPanel from "@/components/catasto/gis/AnalysisPanel";

describe("AnalysisPanel", () => {
  test("renders loading skeleton while the analysis is running", () => {
    const { container } = render(<AnalysisPanel isLoading onExport={vi.fn()} result={null} />);

    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(4);
    expect(screen.queryByText(/Disegna un'area/i)).not.toBeInTheDocument();
  });

  test("renders the empty state when there is no result yet", () => {
    render(<AnalysisPanel isLoading={false} onExport={vi.fn()} result={null} />);

    expect(screen.getByText("Disegna un'area nel GIS per avviare l'analisi spaziale.")).toBeInTheDocument();
  });

  test("offers CSV, Excel and GeoJSON export actions", () => {
    const onExport = vi.fn();

    render(
      <AnalysisPanel
        isLoading={false}
        onExport={onExport}
        result={{
          n_particelle: 12,
          superficie_ha: 3.25,
          per_foglio: [],
          per_distretto: [],
          particelle: [],
          truncated: false,
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    fireEvent.click(screen.getByRole("button", { name: "GeoJSON" }));

    expect(onExport).toHaveBeenNthCalledWith(1, "csv");
    expect(onExport).toHaveBeenNthCalledWith(2, "xlsx");
    expect(onExport).toHaveBeenNthCalledWith(3, "geojson");
    expect(screen.getByText(/reimport GIS/i)).toHaveTextContent(
      "`CSV` e `Excel` includono i campi utili al reimport GIS. `GeoJSON` e pensato per uso cartografico diretto.",
    );
  });

  test("keeps the export buttons in order with the same type and classes", () => {
    render(
      <AnalysisPanel
        isLoading={false}
        onExport={vi.fn()}
        result={{
          n_particelle: 0,
          superficie_ha: 0,
          per_foglio: [],
          per_distretto: [],
          particelle: [],
          truncated: false,
        }}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["CSV", "Excel", "GeoJSON"]);
    for (const button of buttons) {
      expect(button).toHaveAttribute("type", "button");
      expect(button).toHaveAttribute(
        "class",
        "flex-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50",
      );
    }
    expect(buttons[0].parentElement).toHaveAttribute("class", "flex gap-2");
    expect(buttons[0].parentElement?.children).toHaveLength(3);
  });

  test("renders aggregates, truncation notice and hidden fogli summary", () => {
    render(
      <AnalysisPanel
        isLoading={false}
        onExport={vi.fn()}
        result={{
          n_particelle: 234,
          superficie_ha: 12.345,
          per_foglio: [
            { foglio: "1", n_particelle: 10, superficie_ha: 1.1 },
            { foglio: "2", n_particelle: 20, superficie_ha: 2.2 },
            { foglio: "3", n_particelle: 30, superficie_ha: 3.3 },
            { foglio: "4", n_particelle: 40, superficie_ha: 4.4 },
            { foglio: "5", n_particelle: 50, superficie_ha: 5.5 },
            { foglio: "6", n_particelle: 60, superficie_ha: 6.6 },
            { foglio: "7", n_particelle: 70, superficie_ha: 7.7 },
            { foglio: "8", n_particelle: 80, superficie_ha: 8.8 },
            { foglio: "9", n_particelle: 90, superficie_ha: 9.9 },
          ],
          per_distretto: [
            { num_distretto: "01", nome_distretto: "Sinis Nord Est", n_particelle: 150, superficie_ha: 8.9 },
            { num_distretto: "02", nome_distretto: null, n_particelle: 84, superficie_ha: 3.445 },
          ],
          particelle: [],
          truncated: true,
        }}
      />,
    );

    expect(screen.getByText("234")).toBeInTheDocument();
    expect(screen.getByText("12,3")).toBeInTheDocument();
    expect(screen.getByText(/Preview limitata a 200 particelle/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Per foglio" })).toBeInTheDocument();
    expect(screen.getByText("Altri 1 fogli non mostrati.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Per distretto" })).toBeInTheDocument();
    expect(screen.getByText(/01/)).toBeInTheDocument();
    expect(screen.getByText(/Sinis Nord Est/)).toBeInTheDocument();
    expect(screen.getByText(/84 part. - 3,4 ha/)).toBeInTheDocument();
  });

  test("does not render the hidden fogli summary when eight or fewer groups are present", () => {
    render(
      <AnalysisPanel
        isLoading={false}
        onExport={vi.fn()}
        result={{
          n_particelle: 8,
          superficie_ha: 1.2,
          per_foglio: [{ foglio: "1", n_particelle: 8, superficie_ha: 1.2 }],
          per_distretto: [],
          particelle: [],
          truncated: false,
        }}
      />,
    );

    expect(screen.queryByText(/Altri .* fogli non mostrati/)).not.toBeInTheDocument();
  });

  test("renders the fogli table and keeps distretto codes as received", () => {
    render(
      <AnalysisPanel
        isLoading={false}
        onExport={vi.fn()}
        result={{
          n_particelle: 15000,
          superficie_ha: 2,
          per_foglio: [
            { foglio: "12", n_particelle: 12345, superficie_ha: 0.05 },
            { foglio: "7", n_particelle: 3, superficie_ha: 10000 },
          ],
          per_distretto: [
            { num_distretto: "8", nome_distretto: "Otto", n_particelle: 12000, superficie_ha: 1.25 },
            { num_distretto: "08", nome_distretto: null, n_particelle: 2, superficie_ha: 0.75 },
          ],
          particelle: [],
          truncated: false,
        }}
      />,
    );

    expect(screen.getByText("15.000")).toBeInTheDocument();
    expect(screen.getByText("2,0")).toBeInTheDocument();
    expect(screen.queryByText(/Preview limitata/)).not.toBeInTheDocument();

    const rows = screen.getAllByRole("row");
    expect(rows.map((row) => Array.from(row.children, (cell) => cell.textContent))).toEqual([
      ["Foglio", "N.", "Ha"],
      ["12", "12.345", "0,1"],
      ["7", "3", "10.000,0"],
    ]);
    expect(screen.queryByText(/fogli non mostrati/)).not.toBeInTheDocument();

    const distrettoSection = screen.getByRole("heading", { name: "Per distretto" }).parentElement as HTMLElement;
    const distrettoRows = distrettoSection.querySelectorAll(".justify-between");
    expect(Array.from(distrettoRows, (row) => row.textContent)).toEqual([
      "8Otto12.000 part. - 1,3 ha",
      "082 part. - 0,8 ha",
    ]);
    expect(distrettoRows[0].querySelector(".font-mono")).toHaveTextContent(/^8$/);
    expect(distrettoRows[1].querySelector(".font-mono")).toHaveTextContent(/^08$/);
    expect(distrettoRows[1].querySelector(".ml-1")).toBeNull();
    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Selezione attiva",
      "Per foglio",
      "Per distretto",
      "Esporta selezione",
    ]);
  });
});
