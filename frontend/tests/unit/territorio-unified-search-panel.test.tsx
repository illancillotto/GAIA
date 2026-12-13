import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  runSearch: vi.fn(),
  selectResult: vi.fn(),
  clear: vi.fn(),
  setQuery: vi.fn(),
  state: {} as Record<string, unknown>,
}));
vi.mock("@/components/catasto/gis/use-territorio-unified-search", () => ({
  useTerritorioUnifiedSearch: ({ onResultFocus }: { onResultFocus: (result: unknown) => void }) => ({
    query: "Arborea",
    results: [],
    busy: false,
    message: null,
    runSearch: mocks.runSearch,
    selectResult: (result: unknown) => {
      mocks.selectResult(result);
      onResultFocus(result);
    },
    clear: mocks.clear,
    setQuery: mocks.setQuery,
    ...mocks.state,
  }),
}));

import TerritorioUnifiedSearch from "@/components/catasto/gis/TerritorioUnifiedSearch";

const layer = { id: "municipal", name: "ras_limiti_comunali", queryable: "wfs_queryable" };

describe("TerritorioUnifiedSearch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state = {};
  });

  test("explains municipality gating and submits the unified query", () => {
    render(<TerritorioUnifiedSearch token="token" map={null} groups={[]} enabled={{}} />);
    expect(screen.getByText(/Non cerca indirizzi o numeri civici/)).toBeVisible();
    expect(screen.getByText(/attiva “Limiti amministrativi/)).toBeVisible();
    fireEvent.change(screen.getByLabelText("Cerca nel GIS"), { target: { value: "Terralba" } });
    expect(mocks.setQuery).toHaveBeenCalledWith("Terralba");
    fireEvent.submit(screen.getByRole("button", { name: "Cerca" }).closest("form")!);
    expect(mocks.runSearch).toHaveBeenCalled();
  });

  test("renders source badges, status, busy state and actions", () => {
    const result = { id: "comune:1", kind: "comune", label: "Arborea", detail: "Limite comunale", source: "RAS SITR" };
    mocks.state = { results: [result], busy: true, message: "Messaggio governato" };
    render(<TerritorioUnifiedSearch token="token" map={null} groups={[{ theme: "amministrativo", label: "", layers: [layer] } as never]} enabled={{ municipal: true }} />);
    expect(screen.queryByText(/attiva “Limiti/)).not.toBeInTheDocument();
    expect(screen.getByText("RAS SITR")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Messaggio governato");
    expect(screen.getByRole("button", { name: "Ricerca..." })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Pulisci" }));
    fireEvent.click(screen.getByRole("button", { name: /Arborea/ }));
    expect(mocks.clear).toHaveBeenCalled();
    expect(mocks.selectResult).toHaveBeenCalledWith(result);
  });

  test("opens the compact toolbar search panel", () => {
    const emptyView = render(<TerritorioUnifiedSearch compact token="token" map={null} groups={[]} enabled={{}} />);
    expect(screen.getByRole("button", { name: "Ricerca nel comprensorio" }).className).toContain("bg-white");
    emptyView.unmount();

    mocks.state = { results: [{ id: "parcel:1", kind: "particella", label: "Fg. 1 Part. 2", detail: "Arborea", source: "GAIA" }] };
    render(<TerritorioUnifiedSearch compact token="token" map={null} groups={[]} enabled={{}} />);
    const toggle = screen.getByRole("button", { name: "Ricerca nel comprensorio" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle.className).toContain("bg-emerald-100");
    expect(screen.queryByLabelText("Cerca nel GIS")).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const input = screen.getByLabelText("Cerca nel GIS");
    expect(input).toBeVisible();
    expect(input.closest("div.fixed")).toHaveClass("sm:left-[calc(var(--gis-left,0px)+0.75rem)]", "sm:right-auto");
    fireEvent.click(toggle);
    expect(screen.queryByLabelText("Cerca nel GIS")).not.toBeInTheDocument();
  });

  test.each([
    { kind: "particella", narrow: true, expanded: false },
    { kind: "particella", narrow: false, expanded: true },
    { kind: "comune", narrow: true, expanded: true },
  ])("after focusing a $kind on a narrow=$narrow screen the search is expanded=$expanded", ({ kind, narrow, expanded }) => {
    const result = { id: "result:1", kind, label: "Risultato", source: "GAIA" };
    const onResultFocus = vi.fn();
    mocks.state = { results: [result] };
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: narrow })));
    try {
      render(<TerritorioUnifiedSearch compact token="token" map={null} groups={[]} enabled={{}} onResultFocus={onResultFocus} />);
      const toggle = screen.getByRole("button", { name: "Ricerca nel comprensorio" });
      fireEvent.click(toggle);
      fireEvent.click(screen.getByRole("button", { name: /Risultato/ }));
      expect(onResultFocus).toHaveBeenCalledWith(result);
      expect(toggle).toHaveAttribute("aria-expanded", String(expanded));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
