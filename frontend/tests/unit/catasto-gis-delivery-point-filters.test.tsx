import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import DeliveryPointQuickFilters from "@/components/catasto/gis/DeliveryPointQuickFilters";
import MapRefreshPanel from "@/components/catasto/gis/MapRefreshPanel";
import ParticelleQuickFilters from "@/components/catasto/gis/ParticelleQuickFilters";

test("chooses which delivery points to show", () => {
  const onFilterChange = vi.fn();
  render(<DeliveryPointQuickFilters selectedFilter="with_meter" onFilterChange={onFilterChange} />);
  expect(screen.getByRole("button", { name: "Con contatore" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Tutti" })).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(screen.getByRole("button", { name: "Senza contatore" }));
  expect(onFilterChange).toHaveBeenCalledWith("without_meter");
});

test("chooses which parcels to show", () => {
  const onSelect = vi.fn();
  render(<ParticelleQuickFilters selected="ruolo" onSelect={onSelect} />);
  expect(screen.getByRole("button", { name: "A ruolo" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Tutte" }));
  expect(onSelect).toHaveBeenCalledWith("all");
});

test("refreshes the map and reports the result", () => {
  const onRefresh = vi.fn();
  const view = render(<MapRefreshPanel refreshing={false} message={null} onRefresh={onRefresh} />);
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Aggiorna la mappa" }));
  expect(onRefresh).toHaveBeenCalledOnce();
  view.rerender(<MapRefreshPanel refreshing message="Mappa aggiornata" onRefresh={onRefresh} />);
  expect(screen.getByRole("button", { name: "Aggiorno..." })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("Mappa aggiornata");
});
