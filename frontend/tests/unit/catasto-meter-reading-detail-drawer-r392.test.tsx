import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { MeterReadingDetailDrawer } from "@/components/catasto/meter-reading-detail-drawer";
import type { CatMeterReading } from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoPatchMeterReading: vi.fn(),
  catastoValidateMeterReading: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoPatchMeterReading: mocks.catastoPatchMeterReading,
  catastoValidateMeterReading: mocks.catastoValidateMeterReading,
}));

function buildReading(overrides: Partial<CatMeterReading> = {}): CatMeterReading {
  return {
    id: "reading-1",
    anno: 2026,
    punto_consegna: "CNT-001",
    matricola: "A1234",
    sigillo: null,
    record_type: "CONT_NO_TES",
    record_kind: "meter_reading",
    operational_state: "active",
    tipologia_idrante: null,
    lettura_iniziale: "200",
    lettura_finale: "258",
    consumo_mc: "58",
    consumo_effettivo_mc: null,
    data_lettura: "2026-06-22",
    operatore_lettura: "Mario Rossi",
    intervento_da_eseguire: null,
    codice_fiscale: "rssmra80a01h501u",
    codice_fiscale_normalizzato: null,
    subject_display_name: null,
    coltura: null,
    tariffa: null,
    telefono: null,
    note: null,
    validation_status: "valid",
    validation_messages: [],
    manual_corrections: null,
    manual_override_updated_at: null,
    manual_audits: [],
    ...overrides,
  } as CatMeterReading;
}

function valueOf(label: string): string | null {
  return screen.getByText(label).nextElementSibling?.textContent ?? null;
}

const noop = () => undefined;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStoredAccessToken.mockReturnValue("token");
});

describe("MeterReadingDetailDrawer (R392 characterization)", () => {
  test("renders nothing without a reading and resets when the reading is cleared", () => {
    const { container, rerender } = render(<MeterReadingDetailDrawer reading={null} onClose={noop} onUpdated={noop} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<MeterReadingDetailDrawer reading={buildReading()} onClose={noop} onUpdated={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Correggi lettura" }));
    expect(screen.getByRole("button", { name: "Annulla modifica" })).toBeInTheDocument();

    rerender(<MeterReadingDetailDrawer reading={null} onClose={noop} onUpdated={noop} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<MeterReadingDetailDrawer reading={buildReading()} onClose={noop} onUpdated={noop} />);
    expect(screen.getByRole("button", { name: "Correggi lettura" })).toBeInTheDocument();
  });

  test("renders the read-only fields with fallbacks and closes from both controls", () => {
    const onClose = vi.fn();
    render(<MeterReadingDetailDrawer reading={buildReading()} onClose={onClose} onUpdated={noop} />);

    expect(screen.getByText("Dettaglio lettura")).toBeInTheDocument();
    expect(screen.getByText("CNT-001 · anno 2026")).toBeInTheDocument();
    expect(valueOf("Matricola")).toBe("A1234");
    expect(valueOf("Sigillo")).toBe("—");
    expect(valueOf("Tipo record")).toBe("Lettura contatore");
    expect(valueOf("Codice fiscale")).toBe("rssmra80a01h501u");
    expect(valueOf("Consumo mc")).toBe("58");
    expect(valueOf("Note")).toBe("—");
    expect(screen.queryByRole("button", { name: "Valida lettura" })).not.toBeInTheDocument();
    expect(screen.queryByText("Validazione")).not.toBeInTheDocument();
    expect(screen.queryByText("Storico correzioni")).not.toBeInTheDocument();
    expect(screen.queryByText(/Correzione manuale presente/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio lettura" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test.each([
    ["CHIUSURA_IDRANTE", "Chiusura idrante"],
    [" predisposizione ", "Predisposizione"],
    ["CONT_TESSER", "Lettura contatore tessera"],
    ["ALTRO", "ALTRO"],
    ["", "—"],
    [null, "—"],
  ])("formats record type %s as %s", (recordType, expected) => {
    render(<MeterReadingDetailDrawer reading={buildReading({ record_type: recordType })} onClose={noop} onUpdated={noop} />);
    expect(valueOf("Tipo record")).toBe(expected);
  });

  test("prefers normalized fiscal code and effective consumption", () => {
    render(
      <MeterReadingDetailDrawer
        reading={buildReading({ codice_fiscale_normalizzato: "RSSMRA80A01H501U", consumo_effettivo_mc: "61" })}
        onClose={noop}
        onUpdated={noop}
      />,
    );
    expect(valueOf("Codice fiscale")).toBe("RSSMRA80A01H501U");
    expect(valueOf("Consumo mc")).toBe("61");
  });

  test("renders the manual override banner and validation messages by level", () => {
    const updatedAt = "2026-06-23T10:15:00Z";
    render(
      <MeterReadingDetailDrawer
        reading={buildReading({
          manual_override_updated_at: updatedAt,
          validation_messages: [
            { level: "error", code: "E1", message: "Errore grave", field: "matricola" },
            { level: "warning", code: "W1", message: "Attenzione", field: null },
            { level: "info", code: "I1", message: "Informazione", field: null },
          ],
        })}
        onClose={noop}
        onUpdated={noop}
      />,
    );

    expect(
      screen.getByText(`Correzione manuale presente · ultimo aggiornamento ${new Date(updatedAt).toLocaleString("it-IT")}`),
    ).toBeInTheDocument();
    expect(screen.getByText("Validazione")).toBeInTheDocument();
    const expectations: Array<[string, string]> = [
      ["E1", "rounded-xl px-4 py-3 text-sm bg-rose-50 text-rose-800"],
      ["W1", "rounded-xl px-4 py-3 text-sm bg-amber-50 text-amber-800"],
      ["I1", "rounded-xl px-4 py-3 text-sm bg-slate-100 text-slate-700"],
    ];
    for (const [code, className] of expectations) {
      const row = screen.getByText(code).parentElement as HTMLElement;
      expect(row.className).toBe(className);
    }
    expect(screen.getByText("E1").parentElement?.textContent).toBe("E1 · Errore grave");
  });

  test("renders audit history with labels, value formatting and active overrides", () => {
    const changedAt = "2026-06-24T08:00:00Z";
    render(
      <MeterReadingDetailDrawer
        reading={buildReading({
          manual_corrections: { matricola: "B1", campo_extra: 1 },
          manual_audits: [
            {
              id: "audit-1",
              meter_reading_id: "reading-1",
              changed_by: 7,
              changed_by_display_name: "Anna Bianchi",
              change_note: "Correzione da sopralluogo",
              previous_values: { matricola: null, note: "", codice_fiscale: ["A", "B"], campo_extra: "x", tariffa: "T1" },
              new_values: { matricola: "B1", note: { a: 1 }, codice_fiscale: ["C"], campo_extra: 5, tariffa: "T1" },
              changed_at: changedAt,
            },
            {
              id: "audit-2",
              meter_reading_id: "reading-1",
              changed_by: null,
              changed_by_display_name: null,
              change_note: null,
              previous_values: ["ignored"],
              new_values: null,
              changed_at: changedAt,
            },
            {
              id: "audit-3",
              meter_reading_id: "reading-1",
              changed_by: null,
              changed_by_display_name: null,
              change_note: null,
              previous_values: null,
              new_values: ["ignored"],
              changed_at: changedAt,
            },
          ],
        })}
        onClose={noop}
        onUpdated={noop}
      />,
    );

    expect(screen.getByText("Storico correzioni")).toBeInTheDocument();
    expect(screen.getByText("3 eventi")).toBeInTheDocument();
    expect(screen.getByText("Override attivi: Matricola, campo extra")).toBeInTheDocument();
    expect(screen.getByText("Anna Bianchi")).toBeInTheDocument();
    expect(screen.getAllByText("Operatore non identificato")).toHaveLength(2);
    expect(screen.getAllByText(new Date(changedAt).toLocaleString("it-IT"))).toHaveLength(3);
    expect(screen.getByText("4 campi")).toBeInTheDocument();
    expect(screen.getAllByText("0 campi")).toHaveLength(2);
    expect(screen.getByText("Correzione da sopralluogo")).toBeInTheDocument();

    const pairs: Array<[string, string, string]> = [
      ["Matricola", "—", "B1"],
      ["Note", "—", '{"a":1}'],
      ["Codice fiscale", "A, B", "C"],
      ["campo extra", "x", "5"],
    ];
    for (const [label, before, after] of pairs) {
      const block = screen.getAllByText(label).find((node) => node.parentElement?.className.includes("bg-white"))?.parentElement as HTMLElement;
      const values = block.querySelectorAll("p.mt-1");
      expect([values[0].textContent, values[1].textContent]).toEqual([before, after]);
    }
    expect(screen.getAllByText("Tariffa")).toHaveLength(1);
  });

  test("hides active overrides when no manual correction is stored", () => {
    render(
      <MeterReadingDetailDrawer
        reading={buildReading({
          manual_corrections: {},
          manual_audits: [
            {
              id: "audit-1",
              meter_reading_id: "reading-1",
              changed_by: null,
              changed_by_display_name: null,
              change_note: null,
              previous_values: null,
              new_values: null,
              changed_at: "2026-06-24T08:00:00Z",
            },
          ],
        })}
        onClose={noop}
        onUpdated={noop}
      />,
    );
    expect(screen.getByText("1 eventi")).toBeInTheDocument();
    expect(screen.queryByText(/Override attivi/)).not.toBeInTheDocument();
  });

  test("starts the edit form empty for missing values and without stored corrections", () => {
    render(
      <MeterReadingDetailDrawer
        reading={buildReading({
          punto_consegna: null as unknown as string,
          matricola: null,
          record_type: null,
          codice_fiscale: null,
          manual_corrections: null,
          manual_audits: [
            {
              id: "audit-1",
              meter_reading_id: "reading-1",
              changed_by: null,
              changed_by_display_name: null,
              change_note: null,
              previous_values: null,
              new_values: null,
              changed_at: "2026-06-24T08:00:00Z",
            },
          ],
        })}
        onClose={noop}
        onUpdated={noop}
      />,
    );
    expect(screen.queryByText(/Override attivi/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Correggi lettura" }));
    for (const label of ["Punto consegna", "Matricola", "Tipo record", "Codice fiscale"]) {
      expect(screen.getByLabelText(label)).toHaveValue("");
    }
  });

  test("edits every field and saves the correction", async () => {
    const onUpdated = vi.fn();
    const updated = buildReading({ matricola: "Z9", note: "Aggiornata" });
    let resolvePatch: (value: CatMeterReading) => void = noop;
    mocks.catastoPatchMeterReading.mockReturnValue(new Promise((resolve) => (resolvePatch = resolve)));
    render(<MeterReadingDetailDrawer reading={buildReading({ validation_status: "warning" })} onClose={noop} onUpdated={onUpdated} />);

    expect(screen.getByRole("button", { name: "Correggi lettura" }).className).toBe(
      "btn-primary bg-emerald-700 hover:bg-emerald-800 focus-visible:ring-emerald-300",
    );
    fireEvent.click(screen.getByRole("button", { name: "Correggi lettura" }));
    expect(screen.getByRole("button", { name: "Annulla modifica" }).className).toBe("btn-secondary");
    expect(screen.queryByRole("button", { name: "Valida lettura" })).not.toBeInTheDocument();

    const edits: Array<[string, string]> = [
      ["Punto consegna", "CNT-002"],
      ["Matricola", "Z9"],
      ["Tipo record", "CONT_TESSER"],
      ["Tipologia apparato", "Idrante"],
      ["Codice fiscale", "BNCNNA90A41H501X"],
      ["Intervento da eseguire", "Sostituzione"],
      ["Note", "Aggiornata"],
      ["Nota operatore", "Verifica in campo"],
    ];
    for (const [label, value] of edits) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    expect(screen.getByPlaceholderText("Motivo della correzione")).toHaveValue("Verifica in campo");

    fireEvent.click(screen.getByRole("button", { name: "Salva correzione" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    resolvePatch(updated);

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated));
    expect(mocks.catastoPatchMeterReading).toHaveBeenCalledWith("token", "reading-1", {
      punto_consegna: "CNT-002",
      matricola: "Z9",
      record_type: "CONT_TESSER",
      tipologia_idrante: "Idrante",
      codice_fiscale: "BNCNNA90A41H501X",
      intervento_da_eseguire: "Sostituzione",
      note: "Aggiornata",
      change_note: "Verifica in campo",
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Correggi lettura" })).toBeInTheDocument());
  });

  test("sends a null change note and reports save errors", async () => {
    mocks.catastoPatchMeterReading.mockRejectedValueOnce(new Error("Conflitto")).mockRejectedValueOnce("boom");
    render(<MeterReadingDetailDrawer reading={buildReading()} onClose={noop} onUpdated={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Correggi lettura" }));

    fireEvent.click(screen.getByRole("button", { name: "Salva correzione" }));
    expect(await screen.findByText("Conflitto")).toBeInTheDocument();
    expect(mocks.catastoPatchMeterReading).toHaveBeenCalledWith("token", "reading-1", {
      punto_consegna: "CNT-001",
      matricola: "A1234",
      record_type: "CONT_NO_TES",
      tipologia_idrante: "",
      codice_fiscale: "rssmra80a01h501u",
      intervento_da_eseguire: "",
      note: "",
      change_note: null,
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Salva correzione" })).not.toBeDisabled());

    fireEvent.click(screen.getByRole("button", { name: "Salva correzione" }));
    expect(await screen.findByText("Salvataggio correzione fallito")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Salva correzione" })).not.toBeDisabled());
    expect(screen.getByRole("button", { name: "Annulla modifica" })).toBeInTheDocument();
  });

  test("does not save or validate without a stored token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<MeterReadingDetailDrawer reading={buildReading({ validation_status: "warning" })} onClose={noop} onUpdated={noop} />);

    fireEvent.click(screen.getByRole("button", { name: "Valida lettura" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Valida lettura" })[1]);
    await waitFor(() => expect(mocks.getStoredAccessToken).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Confermare validazione lettura?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByText("Confermare validazione lettura?")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Correggi lettura" }));
    fireEvent.click(screen.getByRole("button", { name: "Salva correzione" }));
    await waitFor(() => expect(mocks.getStoredAccessToken).toHaveBeenCalledTimes(2));
    expect(mocks.catastoPatchMeterReading).not.toHaveBeenCalled();
    expect(mocks.catastoValidateMeterReading).not.toHaveBeenCalled();
  });

  test("validates a warning reading after confirmation", async () => {
    const onUpdated = vi.fn();
    const updated = buildReading({ validation_status: "valid" });
    mocks.catastoValidateMeterReading.mockResolvedValue(updated);
    render(<MeterReadingDetailDrawer reading={buildReading({ validation_status: "warning" })} onClose={noop} onUpdated={onUpdated} />);

    fireEvent.click(screen.getByRole("button", { name: "Valida lettura" }));
    expect(
      screen.getByText(
        "La lettura verrà marcata come valida e i warning correnti saranno chiusi. L'operazione resterà tracciata nello storico correzioni.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Valida lettura" })[1]);

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated));
    expect(mocks.catastoValidateMeterReading).toHaveBeenCalledWith("token", "reading-1");
    await waitFor(() => expect(screen.queryByText("Confermare validazione lettura?")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Valida lettura" })).not.toBeDisabled();
  });

  test("reports validation errors and keeps the dialog open", async () => {
    mocks.catastoValidateMeterReading.mockRejectedValueOnce(new Error("Non valida")).mockRejectedValueOnce(42);
    render(<MeterReadingDetailDrawer reading={buildReading({ validation_status: "warning" })} onClose={noop} onUpdated={noop} />);

    fireEvent.click(screen.getByRole("button", { name: "Valida lettura" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Valida lettura" })[1]);
    expect(await screen.findByText("Non valida")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Valida lettura" })[1]).not.toBeDisabled());

    fireEvent.click(screen.getAllByRole("button", { name: "Valida lettura" })[1]);
    expect(await screen.findByText("Validazione lettura fallita")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Valida lettura" })[1]).not.toBeDisabled());
    expect(screen.getByText("Confermare validazione lettura?")).toBeInTheDocument();
  });
});
