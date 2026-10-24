import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { CatAnagraficaMatch } from "@/types/catasto";
import type { ParticellaGisSummary } from "@/types/gis";

const dialog = vi.hoisted(() => ({
  calls: [] as Array<{ open: boolean; match: CatAnagraficaMatch | null }>,
}));

vi.mock("@/components/catasto/anagrafica/ParticellaDetailDialog", () => ({
  ParticellaDetailDialog: ({
    open,
    match,
    onClose,
  }: {
    open: boolean;
    match: CatAnagraficaMatch | null;
    onClose: () => void;
  }) => {
    dialog.calls.push({ open, match });
    return (
      <div data-testid="dialog" data-open={String(open)}>
        <button type="button" onClick={onClose}>
          Chiudi dialog
        </button>
      </div>
    );
  },
}));

import SelectionPanel from "@/components/catasto/gis/SelectionPanel";

function particella(overrides: Partial<ParticellaGisSummary> = {}): ParticellaGisSummary {
  return { id: "p-1", ha_anomalie: false, ...overrides };
}

function lastDialogCall() {
  return dialog.calls[dialog.calls.length - 1];
}

function rowFor(id: string): HTMLElement {
  const link = screen.getAllByRole("link", { name: "Apri in pagina" }).find((item) => item.getAttribute("href") === `/catasto/particelle/${id}`);
  if (!link) throw new Error(`row ${id} not found`);
  return link.parentElement!.parentElement!;
}

const EMPTY_MATCH_FIELDS = {
  unit_id: null,
  comune_id: null,
  presente_in_catasto_consorzio: false,
  utenza_latest: null,
  cert_com: null,
  cert_pvc: null,
  cert_fra: null,
  cert_ccs: null,
  stato_ruolo: null,
  stato_cnc: null,
  intestatari: [],
  anomalie_count: 0,
  anomalie_top: [],
  note: null,
};

describe("SelectionPanel", () => {
  test("renders nothing for an empty selection", () => {
    dialog.calls = [];
    const { container } = render(<SelectionPanel particelle={[]} truncated nTotale={10} />);
    expect(container.innerHTML).toBe("");
    expect(dialog.calls).toHaveLength(0);
  });

  test("renders header counts, truncated banner and a closed dialog", () => {
    dialog.calls = [];
    render(<SelectionPanel particelle={[particella({ cfm: "CFM-1" })]} truncated nTotale={12345} />);
    expect(screen.getByText("Particelle")).toBeInTheDocument();
    expect(screen.getByText("1 / 12.345")).toBeInTheDocument();
    expect(screen.getByText("Preview limitata a 200 risultati. Usa l'export per scaricare la lista completa.")).toBeInTheDocument();
    expect(screen.getByTestId("dialog")).toHaveAttribute("data-open", "false");
    expect(lastDialogCall()).toEqual({ open: false, match: null });
  });

  test("omits the truncated banner when the preview is complete", () => {
    render(<SelectionPanel particelle={[particella({ cfm: "CFM-1" })]} truncated={false} nTotale={1} />);
    expect(screen.queryByText(/Preview limitata/)).not.toBeInTheDocument();
  });

  test.each([
    ["cfm wins", { cfm: "CFM-9", codice_catastale: "A123", foglio: "1", particella: "2" }, "CFM-9"],
    ["fallback key", { cfm: "", codice_catastale: "A123", foglio: "1", particella: "2" }, "A123-1/2"],
    ["fallback key without codice", { cfm: null, codice_catastale: null, foglio: "3", particella: "4" }, "-3/4"],
  ] as const)("label: %s", (_name, overrides, label) => {
    const { container } = render(<SelectionPanel particelle={[particella(overrides)]} truncated={false} nTotale={1} />);
    expect(container.querySelector(".font-mono.font-medium")?.textContent).toBe(label);
  });

  test.each([
    ["superficie_mq", { superficie_mq: 12345.5, superficie_grafica_mq: 99, num_distretto: "08" }, "12.345,5 mq - 08"],
    ["superficie grafica fallback", { superficie_mq: null, superficie_grafica_mq: 0, num_distretto: "" }, "0 mq - -"],
    ["missing superfici", { superficie_mq: undefined, superficie_grafica_mq: null, num_distretto: null }, "- mq - -"],
  ] as const)("surface line: %s", (_name, overrides, text) => {
    const { container } = render(<SelectionPanel particelle={[particella({ cfm: "C", ...overrides })]} truncated={false} nTotale={1} />);
    expect(container.querySelector(".min-w-0 > .text-gray-400")?.textContent).toBe(text);
  });

  test.each([
    [
      "codice fiscale and denominazione",
      { utenza_cf: "RSSMRA", utenza_denominazione: "Rossi Mario" },
      '<span class="font-mono">RSSMRA</span><span class="px-1">·</span><span>Rossi Mario</span>',
    ],
    ["codice fiscale only", { utenza_cf: "RSSMRA", utenza_denominazione: "" }, '<span class="font-mono">RSSMRA</span>'],
    ["denominazione only", { utenza_cf: null, utenza_denominazione: "Rossi Mario" }, "<span>Rossi Mario</span>"],
    ["no utenza", { utenza_cf: "", utenza_denominazione: null }, null],
  ] as const)("utenza line: %s", (_name, overrides, html) => {
    const { container } = render(<SelectionPanel particelle={[particella({ cfm: "C", ...overrides })]} truncated={false} nTotale={1} />);
    const lines = container.querySelectorAll(".min-w-0 > .truncate.text-gray-400");
    if (html === null) {
      expect(lines).toHaveLength(1);
    } else {
      expect(lines).toHaveLength(2);
      expect(lines[1].innerHTML).toBe(html);
    }
  });

  test("renders the anomaly dot, actions and links per row", () => {
    render(
      <SelectionPanel
        particelle={[particella({ id: "a", cfm: "A", ha_anomalie: true }), particella({ id: "b", cfm: "B" })]}
        truncated={false}
        nTotale={2}
      />,
    );
    expect(rowFor("a").querySelector('[title="Anomalie aperte"]')).toHaveClass("h-2 w-2 rounded-full bg-red-400");
    expect(rowFor("b").querySelector('[title="Anomalie aperte"]')).toBeNull();
    const link = rowFor("a").querySelector("a")!;
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");
    expect(screen.getAllByRole("button", { name: "Apri" })).toHaveLength(2);
  });

  test("opens the dialog with the full anagrafica match and closes it", () => {
    dialog.calls = [];
    render(
      <SelectionPanel
        particelle={[
          particella({
            id: "full",
            cfm: "CFM",
            nome_comune: "Oristano",
            cod_comune_capacitas: 165,
            codice_catastale: "G113",
            foglio: "12",
            particella: "345",
            subalterno: "2",
            num_distretto: "08",
            nome_distretto: "Distretto 8",
            superficie_mq: 1500.25,
            superficie_grafica_mq: 0,
          }),
        ]}
        truncated={false}
        nTotale={1}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Apri" }));
    expect(screen.getByTestId("dialog")).toHaveAttribute("data-open", "true");
    expect(lastDialogCall()).toEqual({
      open: true,
      match: {
        particella_id: "full",
        comune: "Oristano",
        cod_comune_capacitas: 165,
        codice_catastale: "G113",
        foglio: "12",
        particella: "345",
        subalterno: "2",
        num_distretto: "08",
        nome_distretto: "Distretto 8",
        superficie_mq: "1500.25",
        superficie_grafica_mq: "0",
        ...EMPTY_MATCH_FIELDS,
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Chiudi dialog" }));
    expect(screen.getByTestId("dialog")).toHaveAttribute("data-open", "false");
    expect(lastDialogCall()).toEqual({ open: false, match: null });
  });

  test("maps a sparse particella with null and empty defaults", () => {
    dialog.calls = [];
    render(<SelectionPanel particelle={[particella({ id: "sparse", superficie_mq: null })]} truncated={false} nTotale={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Apri" }));
    expect(lastDialogCall().match).toEqual({
      particella_id: "sparse",
      comune: null,
      cod_comune_capacitas: null,
      codice_catastale: null,
      foglio: "",
      particella: "",
      subalterno: null,
      num_distretto: null,
      nome_distretto: null,
      superficie_mq: null,
      superficie_grafica_mq: null,
      ...EMPTY_MATCH_FIELDS,
    });
  });
});
