import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { MeterReadingImportReport, type MeterReadingImportReportItem } from "@/components/catasto/meter-reading-import-report";

type Row = Record<string, unknown>;

function row(overrides: Row): Row {
  return {
    row_number: 1,
    punto_consegna: null,
    codice_fiscale: null,
    codice_fiscale_normalizzato: null,
    subject_id: null,
    subject_display_name: null,
    validation_status: "valid",
    validation_messages: [],
    data: {},
    ...overrides,
  };
}

function item(previewOverrides: Row, items: Row[]): MeterReadingImportReportItem {
  return {
    filename: "D05-Arborea 2026.xlsx",
    preview: {
      anno: 2026,
      distretto_id: "00000000-0000-0000-0000-000000000005",
      distretto_numero: "5",
      distretto_nome: "Arborea",
      filename: "D05-Arborea 2026.xlsx",
      totale_righe: items.length,
      righe_valide: 0,
      righe_con_warning: 1,
      righe_con_errori: 0,
      items,
      ...previewOverrides,
    },
  } as unknown as MeterReadingImportReportItem;
}

const ROWS: Row[] = [
  row({ row_number: 1, punto_consegna: "PC-1", subject_display_name: "Valida Silenziosa" }),
  row({
    row_number: 2,
    punto_consegna: "PC-2",
    codice_fiscale_normalizzato: "NRMCF",
    codice_fiscale: "RAWCF",
    validation_messages: [{ level: "info", code: "INFO_CODE", message: "Nota informativa.", field: null }],
  }),
  row({
    row_number: 3,
    codice_fiscale: "RAWONLY",
    validation_status: "warning",
    validation_messages: [
      { level: "warning", code: "W1", message: "Primo warning.", field: "campo_w" },
      { level: "error", code: "E1", message: "Errore annidato.", field: null },
    ],
    data: { shared_meter_subject_labels: ["Anna", "  ", "Bruno"], tax_code_candidates: ["CF1", "CF2"] },
  }),
  row({
    row_number: 4,
    validation_status: "error",
    validation_messages: [{ level: "error", code: "E2", message: "Errore bloccante.", field: "distretto_id" }],
    data: null,
  }),
];

function openModal(previewItem: MeterReadingImportReportItem) {
  render(<MeterReadingImportReport previews={[previewItem]} />);
  fireEvent.click(screen.getByRole("button", { name: "Vedi errori" }));
  return screen.getByText("Dettaglio validazione").closest("div.fixed") as HTMLElement;
}

function rowCards(modal: HTMLElement): HTMLElement[] {
  return Array.from(modal.querySelectorAll<HTMLElement>("div.space-y-3 > div"));
}

describe("MeterReadingImportIssuesModal characterization (R488)", () => {
  test("header combines district number, name and year", () => {
    const modal = openModal(item({}, ROWS));
    expect(within(modal).getByRole("heading", { level: 2, name: "D05-Arborea 2026.xlsx" })).toBeInTheDocument();
    expect(within(modal).getByText("Distretto D5 · Arborea · Anno 2026")).toBeInTheDocument();
    expect(modal.textContent).not.toContain("Il distretto non e stato dedotto");
  });

  test("header without district data and year shows only the fallback", () => {
    const modal = openModal(item({ distretto_id: null, distretto_numero: null, distretto_nome: null, anno: null }, ROWS));
    const subtitle = within(modal).getByText("Distretto non dedotto");
    expect(subtitle.textContent).toBe("Distretto non dedotto");
    expect(within(modal).getByText(/Il distretto non e stato dedotto dal nome file/)).toHaveClass("bg-rose-50");
  });

  test("filter buttons expose counts, order and active styling", () => {
    const modal = openModal(item({}, ROWS));
    const buttons = within(modal)
      .getAllByRole("button")
      .filter((button) => button.textContent !== "Chiudi");
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Tutti i problemi (3)",
      "Valide (2)",
      "Warning (1)",
      "Errori (1)",
    ]);
    expect(buttons[0]).toHaveClass("bg-[#1D4E35]", "text-white");
    expect(buttons[1]).toHaveClass("bg-white", "text-slate-700");
    fireEvent.click(buttons[1]);
    expect(buttons[1]).toHaveClass("bg-[#1D4E35]");
    expect(buttons[0]).toHaveClass("bg-white");
  });

  test("all filter lists issue rows and valid filter lists every valid row", () => {
    const modal = openModal(item({}, ROWS));
    const titles = () => rowCards(modal).map((card) => card.querySelector("p.font-semibold")?.textContent);
    expect(titles()).toEqual(["Riga 2 · PC-2", "Riga 3", "Riga 4"]);
    fireEvent.click(within(modal).getByRole("button", { name: "Valide (2)" }));
    expect(titles()).toEqual(["Riga 1 · PC-1", "Riga 2 · PC-2"]);
    fireEvent.click(within(modal).getByRole("button", { name: "Errori (1)" }));
    expect(titles()).toEqual(["Riga 4"]);
    fireEvent.click(within(modal).getByRole("button", { name: "Tutti i problemi (3)" }));
    expect(titles()).toEqual(["Riga 2 · PC-2", "Riga 3", "Riga 4"]);
  });

  test("row card structure, subject fallback chain, badge and message tones", () => {
    const modal = openModal(item({}, ROWS));
    const [second, third, fourth] = rowCards(modal);

    expect(second.children).toHaveLength(2);
    expect(within(second).getByText("NRMCF")).toHaveClass("mt-1", "text-xs", "text-slate-500");
    expect(within(second).getByText("Valida")).toHaveClass("bg-emerald-100");
    const info = within(second).getByText("INFO_CODE").parentElement as HTMLElement;
    expect(info.textContent).toBe("INFO_CODE: Nota informativa.");
    expect(info).toHaveClass("bg-slate-100", "text-slate-800");

    expect(third.children).toHaveLength(3);
    expect(within(third).getByText("RAWONLY")).toBeInTheDocument();
    expect(within(third).getByText("Warning")).toHaveClass("bg-amber-100");
    const shared = third.children[1] as HTMLElement;
    expect(shared).toHaveClass("border-emerald-200", "bg-emerald-50");
    expect(Array.from(shared.children).map((child) => child.textContent)).toEqual([
      "Soggetti candidati",
      "Anna, Bruno",
      "CF/P.IVA rilevati: CF1 · CF2",
    ]);
    const messages = Array.from(third.children[2].children) as HTMLElement[];
    expect(messages.map((message) => message.textContent)).toEqual([
      "W1 · campo_w: Primo warning.",
      "E1: Errore annidato.",
    ]);
    expect(messages[0]).toHaveClass("bg-amber-100", "text-amber-900");
    expect(messages[1]).toHaveClass("bg-rose-100", "text-rose-900");

    expect(fourth.children).toHaveLength(2);
    expect(within(fourth).getByText("Soggetto non risolto")).toBeInTheDocument();
    expect(within(fourth).getByText("Errore")).toHaveClass("bg-rose-100");
    expect(within(fourth).getByText("E2").parentElement?.textContent).toBe("E2 · distretto_id: Errore bloccante.");
  });

  test("subject display name wins and empty filters show their messages", () => {
    const modal = openModal(
      item({ righe_con_warning: 0, righe_con_errori: 0, distretto_id: null }, [
        row({ row_number: 9, subject_display_name: "Nome", codice_fiscale_normalizzato: "X", codice_fiscale: "Y" }),
      ]),
    );
    expect(within(modal).getByText("Nessun warning o errore su questo file.")).toHaveClass("bg-emerald-50");
    fireEvent.click(within(modal).getByRole("button", { name: "Warning (0)" }));
    expect(within(modal).getByText("Nessuna riga trovata per il filtro selezionato.")).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole("button", { name: "Valide (1)" }));
    expect(within(modal).getByText("Nome")).toBeInTheDocument();
    expect(within(modal).queryByText("X")).not.toBeInTheDocument();
  });

  test("close button unmounts the modal", () => {
    const modal = openModal(item({}, ROWS));
    fireEvent.click(within(modal).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Dettaglio validazione")).not.toBeInTheDocument();
  });
});
