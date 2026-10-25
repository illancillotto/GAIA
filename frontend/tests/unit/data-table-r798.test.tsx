import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ColumnDef } from "@tanstack/react-table";
import { describe, expect, test, vi } from "vitest";

import { DataTable } from "@/components/table/data-table";

type Row = { id: number; name: string; city: string };

const ROWS: Row[] = [
  { id: 1, name: "Carla", city: "Oristano" },
  { id: 2, name: "Anna", city: "Cagliari" },
  { id: 3, name: "Bruno", city: "Sassari" },
];

const COLUMNS: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Nome" },
  { accessorKey: "city", header: "Citta", enableSorting: false },
];

const GROUPED_COLUMNS: ColumnDef<Row>[] = [
  { accessorKey: "id", header: "Id" },
  { id: "group", header: "Anagrafica", columns: [{ accessorKey: "name", header: "Nome" }] },
];

function headerButton(label: string): HTMLButtonElement {
  return screen.getByText(label).closest("button") as HTMLButtonElement;
}

function bodyNames(): string[] {
  const body = document.querySelector("tbody") as HTMLElement;
  return within(body)
    .getAllByRole("row")
    .map((row) => (row.querySelector("td") as HTMLElement).textContent ?? "");
}

describe("DataTable", () => {
  test.each([
    {
      props: {},
      title: "Nessun risultato",
      description: "Nessun record disponibile per i filtri attivi.",
    },
    {
      props: { emptyTitle: "Vuoto", emptyDescription: "Niente da mostrare" },
      title: "Vuoto",
      description: "Niente da mostrare",
    },
  ])("renders the empty state without table or pagination ($title)", ({ props, title, description }) => {
    const { container } = render(<DataTable data={[]} columns={COLUMNS} {...props} />);

    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
    expect(container.querySelector("table")).toBeNull();
    expect(screen.queryByText("Precedente")).toBeNull();
    expect((container.firstChild as HTMLElement).className).toBe(
      "overflow-hidden rounded-xl border border-gray-100 bg-white",
    );
    expect((container.firstChild?.firstChild as HTMLElement).className).toBe("p-5");
  });

  test("renders sortable and non-sortable headers and cycles the sort indicator", () => {
    render(<DataTable data={ROWS} columns={COLUMNS} />);

    const nameButton = headerButton("Nome");
    const cityButton = headerButton("Citta");
    expect(nameButton).toHaveAttribute("type", "button");
    expect(nameButton.className).toBe("flex items-center gap-2 text-left");
    expect(cityButton.className).toBe("text-left");
    expect(cityButton.querySelectorAll("span")).toHaveLength(1);
    expect(nameButton.querySelectorAll("span")[1]).toHaveClass("text-xs", "text-gray-400");
    expect(nameButton.querySelectorAll("span")[1]).toHaveTextContent("↕");
    expect(bodyNames()).toEqual(["Carla", "Anna", "Bruno"]);

    fireEvent.click(nameButton);
    expect(headerButton("Nome").querySelectorAll("span")[1]).toHaveTextContent("↑");
    expect(bodyNames()).toEqual(["Anna", "Bruno", "Carla"]);

    fireEvent.click(headerButton("Nome"));
    expect(headerButton("Nome").querySelectorAll("span")[1]).toHaveTextContent("↓");
    expect(bodyNames()).toEqual(["Carla", "Bruno", "Anna"]);

    fireEvent.click(headerButton("Citta"));
    expect(bodyNames()).toEqual(["Carla", "Bruno", "Anna"]);
  });

  test("applies initialSorting", () => {
    render(<DataTable data={ROWS} columns={COLUMNS} initialSorting={[{ id: "name", desc: true }]} />);

    expect(headerButton("Nome").querySelectorAll("span")[1]).toHaveTextContent("↓");
    expect(bodyNames()).toEqual(["Carla", "Bruno", "Anna"]);
  });

  test("disableSorting removes indicators and click sorting", () => {
    render(<DataTable data={ROWS} columns={COLUMNS} disableSorting />);

    const nameButton = headerButton("Nome");
    expect(nameButton.className).toBe("text-left");
    expect(nameButton.querySelectorAll("span")).toHaveLength(1);
    fireEvent.click(nameButton);
    expect(bodyNames()).toEqual(["Carla", "Anna", "Bruno"]);
  });

  test("renders placeholder header cells empty for grouped columns", () => {
    render(<DataTable data={ROWS} columns={GROUPED_COLUMNS} />);

    const headerRows = (document.querySelector("thead") as HTMLElement).querySelectorAll("tr");
    expect(headerRows).toHaveLength(2);
    const firstRowCells = headerRows[0].querySelectorAll("th");
    expect(firstRowCells).toHaveLength(2);
    expect(firstRowCells[0].childNodes).toHaveLength(0);
    expect(firstRowCells[1]).toHaveTextContent("Anagrafica");
    expect(headerRows[1].querySelectorAll("th")[0]).toHaveTextContent("Id");
  });

  test("row click handler and row classes", () => {
    const onRowClick = vi.fn();
    const { unmount } = render(<DataTable data={ROWS} columns={COLUMNS} onRowClick={onRowClick} />);

    const firstRow = screen.getByText("Carla").closest("tr") as HTMLTableRowElement;
    expect(firstRow.className).toBe("cursor-pointer transition hover:bg-gray-50 focus-within:bg-gray-50");
    fireEvent.click(firstRow);
    expect(onRowClick).toHaveBeenCalledWith(ROWS[0]);
    unmount();

    render(<DataTable data={ROWS} columns={COLUMNS} />);
    expect((screen.getByText("Carla").closest("tr") as HTMLTableRowElement).hasAttribute("class")).toBe(false);
    expect(document.querySelector("table")).toHaveClass("data-table");
    expect(document.querySelector("table")?.parentElement).toHaveClass("overflow-x-auto");
  });

  test("uses internal pagination with initialPageSize", () => {
    render(<DataTable data={ROWS} columns={COLUMNS} initialPageSize={2} />);

    expect(bodyNames()).toEqual(["Carla", "Anna"]);
    expect(screen.getByText("Pagina 1 di 2")).toBeInTheDocument();
    expect(screen.getByText("Precedente")).toBeDisabled();

    fireEvent.click(screen.getByText("Successiva"));
    expect(bodyNames()).toEqual(["Bruno"]);
    expect(screen.getByText("Pagina 2 di 2")).toBeInTheDocument();
    expect(screen.getByText("Successiva")).toBeDisabled();

    fireEvent.click(screen.getByText("Precedente"));
    expect(bodyNames()).toEqual(["Carla", "Anna"]);
  });

  test("delegates to external pagination and renders every row", () => {
    const onPreviousPage = vi.fn();
    const onNextPage = vi.fn();
    render(
      <DataTable
        data={ROWS}
        columns={COLUMNS}
        initialPageSize={1}
        pagination={{
          pageIndex: 3,
          pageCount: 7,
          canPreviousPage: true,
          canNextPage: true,
          onPreviousPage,
          onNextPage,
        }}
      />,
    );

    expect(bodyNames()).toEqual(["Carla", "Anna", "Bruno"]);
    expect(screen.getByText("Pagina 4 di 7")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Precedente"));
    fireEvent.click(screen.getByText("Successiva"));
    expect(onPreviousPage).toHaveBeenCalledTimes(1);
    expect(onNextPage).toHaveBeenCalledTimes(1);
  });
});
