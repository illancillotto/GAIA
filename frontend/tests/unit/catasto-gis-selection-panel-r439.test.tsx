import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import SelectionPanel from "@/components/catasto/gis/SelectionPanel";
import type { CatAnagraficaMatch } from "@/types/catasto";
import type { ParticellaGisSummary } from "@/types/gis";

const dialogCalls: Array<{ open: boolean; match: CatAnagraficaMatch | null }> = [];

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
    dialogCalls.push({ open, match });
    return open ? (
      <div role="dialog">
        <button type="button" onClick={onClose}>
          Chiudi dettaglio
        </button>
      </div>
    ) : null;
  },
}));

const fullRow: ParticellaGisSummary = {
  id: "p-full",
  cfm: "A001-12/34",
  cod_comune_capacitas: 165,
  codice_catastale: "A001",
  nome_comune: "Oristano",
  foglio: "12",
  particella: "34",
  subalterno: "2",
  superficie_mq: 1234.5,
  superficie_grafica_mq: 1300,
  num_distretto: "08",
  nome_distretto: "Distretto 8",
  utenza_cf: "RSSMRA80A01G113X",
  utenza_denominazione: "Mario Rossi",
  ha_anomalie: true,
};

const fallbackRow: ParticellaGisSummary = {
  id: "p-fallback",
  cfm: null,
  codice_catastale: null,
  foglio: "5",
  particella: "77",
  superficie_mq: null,
  superficie_grafica_mq: 1500,
  num_distretto: null,
  utenza_cf: "CF-ONLY",
  utenza_denominazione: null,
  ha_anomalie: false,
};

const sparseRow: ParticellaGisSummary = {
  id: "p-sparse",
  cfm: "SPARSE",
  num_distretto: "291",
  utenza_denominazione: "Solo Denominazione",
  ha_anomalie: false,
};

const noUtenzaRow: ParticellaGisSummary = {
  id: "p-no-utenza",
  cfm: "",
  codice_catastale: "B002",
  foglio: "1",
  particella: "2",
  superficie_mq: 0,
  num_distretto: "",
  ha_anomalie: false,
};

function rowOf(label: string): HTMLElement {
  return screen.getByText(label).closest("div.flex.items-center.justify-between") as HTMLElement;
}

describe("SelectionPanel (R439 characterization)", () => {
  beforeEach(() => {
    dialogCalls.length = 0;
  });

  test("renders nothing, not even the dialog, without particelle", () => {
    const { container } = render(<SelectionPanel particelle={[]} truncated nTotale={10} />);
    expect(container.innerHTML).toBe("");
    expect(dialogCalls).toHaveLength(0);
  });

  test("renders header counts, row labels, utenza parts, anomaly marker, links and truncation banner", () => {
    render(<SelectionPanel particelle={[fullRow, fallbackRow, sparseRow, noUtenzaRow]} truncated nTotale={12345} />);

    expect(screen.getByText("Particelle")).toBeInTheDocument();
    expect(screen.getByText("4 / 12.345")).toBeInTheDocument();
    expect(screen.getByText("Preview limitata a 200 risultati. Usa l'export per scaricare la lista completa.")).toBeInTheDocument();

    const full = rowOf("A001-12/34");
    expect(within(full).getByText("1234,5 mq - 08")).toBeInTheDocument();
    const fullUtenza = within(full).getByText("RSSMRA80A01G113X").parentElement as HTMLElement;
    expect(fullUtenza.className).toBe("truncate text-gray-400");
    expect(fullUtenza.innerHTML).toBe(
      '<span class="font-mono">RSSMRA80A01G113X</span><span class="px-1">·</span><span>Mario Rossi</span>',
    );
    expect(within(full).getByTitle("Anomalie aperte").className).toBe("h-2 w-2 rounded-full bg-red-400");
    const pageLink = within(full).getByRole("link", { name: "Apri in pagina" });
    expect(pageLink).toHaveAttribute("href", "/catasto/particelle/p-full");
    expect(pageLink).toHaveAttribute("target", "_blank");
    expect(pageLink).toHaveAttribute("rel", "noreferrer");
    expect(within(full).getByRole("button", { name: "Apri" })).toHaveAttribute("type", "button");

    const fallback = rowOf("-5/77");
    expect(within(fallback).getByText("1500 mq - -")).toBeInTheDocument();
    expect((within(fallback).getByText("CF-ONLY").parentElement as HTMLElement).innerHTML).toBe(
      '<span class="font-mono">CF-ONLY</span>',
    );
    expect(within(fallback).queryByTitle("Anomalie aperte")).toBeNull();

    const sparse = rowOf("SPARSE");
    expect(within(sparse).getByText("- mq - 291")).toBeInTheDocument();
    expect((within(sparse).getByText("Solo Denominazione").parentElement as HTMLElement).innerHTML).toBe(
      "<span>Solo Denominazione</span>",
    );

    const noUtenza = rowOf("B002-1/2");
    expect(within(noUtenza).getByText("0 mq - -")).toBeInTheDocument();
    expect(noUtenza.querySelectorAll(".truncate.text-gray-400")).toHaveLength(1);

    expect(dialogCalls.at(-1)).toEqual({ open: false, match: null });
  });

  test("omits the truncation banner when the preview is complete", () => {
    render(<SelectionPanel particelle={[sparseRow]} truncated={false} nTotale={1} />);
    expect(screen.getByText("1 / 1")).toBeInTheDocument();
    expect(screen.queryByText(/Preview limitata/)).toBeNull();
  });

  test("opens the detail dialog with the full match built from the summary and closes it", () => {
    render(<SelectionPanel particelle={[fullRow, sparseRow]} truncated={false} nTotale={2} />);

    fireEvent.click(within(rowOf("A001-12/34")).getByRole("button", { name: "Apri" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(dialogCalls.at(-1)).toEqual({
      open: true,
      match: {
        particella_id: "p-full",
        unit_id: null,
        comune_id: null,
        comune: "Oristano",
        cod_comune_capacitas: 165,
        codice_catastale: "A001",
        foglio: "12",
        particella: "34",
        subalterno: "2",
        num_distretto: "08",
        nome_distretto: "Distretto 8",
        superficie_mq: "1234.5",
        superficie_grafica_mq: "1300",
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
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(dialogCalls.at(-1)).toEqual({ open: false, match: null });
  });

  test("maps missing summary fields to the empty match defaults", () => {
    render(<SelectionPanel particelle={[sparseRow]} truncated={false} nTotale={1} />);

    fireEvent.click(screen.getByRole("button", { name: "Apri" }));
    const last = dialogCalls.at(-1);
    expect(last?.open).toBe(true);
    expect(last?.match).toMatchObject({
      particella_id: "p-sparse",
      comune: null,
      cod_comune_capacitas: null,
      codice_catastale: null,
      foglio: "",
      particella: "",
      subalterno: null,
      num_distretto: "291",
      nome_distretto: null,
      superficie_mq: null,
      superficie_grafica_mq: null,
    });
  });

  test("keeps a missing num_distretto as null and stringifies the graphic surface alone", () => {
    render(<SelectionPanel particelle={[fallbackRow]} truncated={false} nTotale={1} />);

    fireEvent.click(screen.getByRole("button", { name: "Apri" }));
    expect(dialogCalls.at(-1)?.match).toMatchObject({
      particella_id: "p-fallback",
      codice_catastale: null,
      foglio: "5",
      particella: "77",
      num_distretto: null,
      superficie_mq: null,
      superficie_grafica_mq: "1500",
    });
  });
});
