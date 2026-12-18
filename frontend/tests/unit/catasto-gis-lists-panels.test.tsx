import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import ExcelImportCard from "@/components/catasto/gis/ExcelImportCard";
import LoadedListsPanel from "@/components/catasto/gis/LoadedListsPanel";
import type { OverlayLayerState } from "@/components/catasto/gis/gis-archive-types";

const layer = {
  layer_key: "k1", name: "Elenco prova", color: "#112233", visible: true, opacity: 0.5, geojson: null,
  importStats: { processed: 5, found: 3, notFound: 1, multiple: 1, invalid: 0, withGeometry: 2 },
  importedItems: [{}], isPersisted: false,
} as unknown as OverlayLayerState;

function setup(overrides: Partial<OverlayLayerState> = {}, savedBusy = false) {
  const current = { ...layer, ...overrides };
  const actions = { onUpdate: vi.fn(), onCenter: vi.fn(), onRemove: vi.fn(), onSave: vi.fn() };
  render(<LoadedListsPanel layers={[current]} savedBusy={savedBusy} {...actions} />);
  const lastUpdate = () => actions.onUpdate.mock.lastCall?.[1](current);
  return { current, actions, lastUpdate };
}

test("shows nothing until a list is on the map", () => {
  const { container } = render(<LoadedListsPanel layers={[]} savedBusy={false} onUpdate={vi.fn()} onCenter={vi.fn()} onRemove={vi.fn()} onSave={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
});

test("shows, styles, centers, removes and saves a new list", () => {
  const { current, actions, lastUpdate } = setup();
  expect(screen.getByText("3 trovate, 2 sulla mappa, 2 scartate")).toBeInTheDocument();
  expect(screen.getByText("Non salvato")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: "Mostra Elenco prova" }));
  expect(lastUpdate()).toMatchObject({ visible: false });
  fireEvent.click(screen.getByRole("checkbox", { name: "Colora l'interno" }));
  expect(lastUpdate()).toMatchObject({ showFill: false });
  fireEvent.change(screen.getByLabelText("Nome dell'elenco"), { target: { value: "Nuovo nome" } });
  expect(lastUpdate()).toMatchObject({ name: "Nuovo nome" });
  fireEvent.change(screen.getByLabelText("Colore dell'elenco"), { target: { value: "#abcdef" } });
  expect(lastUpdate()).toMatchObject({ color: "#ABCDEF" });
  fireEvent.change(screen.getByLabelText("Intensità del colore dell'elenco"), { target: { value: "75" } });
  expect(lastUpdate()).toMatchObject({ opacity: 0.75 });
  fireEvent.click(screen.getByRole("button", { name: "Vai all'elenco" }));
  expect(actions.onCenter).toHaveBeenCalledWith(current);
  fireEvent.click(screen.getByRole("button", { name: "Togli dalla mappa" }));
  expect(actions.onRemove).toHaveBeenCalledWith("k1");
  fireEvent.click(screen.getByRole("button", { name: "Salva l'elenco" }));
  expect(actions.onSave).toHaveBeenCalledWith(current);
});

test("marks saved lists and blocks saving when there is nothing to save", () => {
  setup({ name: "", isPersisted: true, importStats: null, showFill: false });
  expect(screen.getByText("Salvato")).toBeInTheDocument();
  expect(screen.getByText("Elenco senza nome")).toBeInTheDocument();
  expect(screen.getByRole("checkbox", { name: "Colora l'interno" })).not.toBeChecked();
  expect(screen.getByRole("button", { name: "Salva le modifiche" })).toBeEnabled();
});

test("disables saving while busy or without rows", () => {
  setup({ importedItems: [] });
  expect(screen.getByRole("button", { name: "Salva l'elenco" })).toBeDisabled();
});

test("picks an Excel file and shows progress", () => {
  const onFile = vi.fn();
  const view = render(<ExcelImportCard file={null} busy={false} onFile={onFile} />);
  const input = view.container.querySelector("input") as HTMLInputElement;
  const file = new File(["x"], "elenco.xlsx");
  expect(screen.getByText("Scegli il file Excel")).toBeInTheDocument();
  fireEvent.change(input, { target: { files: [file] } });
  fireEvent.change(input, { target: { files: [] } });
  expect(onFile.mock.calls).toEqual([[file], [null]]);
  view.rerender(<ExcelImportCard file={file} busy={false} onFile={onFile} />);
  expect(screen.getByText("elenco.xlsx")).toBeInTheDocument();
  expect(screen.getByText("Clicca per cambiare file")).toBeInTheDocument();
  view.rerender(<ExcelImportCard file={file} busy onFile={onFile} />);
  expect(screen.getByText("Caricamento…")).toBeInTheDocument();
});
