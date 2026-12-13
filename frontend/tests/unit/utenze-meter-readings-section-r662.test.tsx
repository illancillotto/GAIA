import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { UtenzeMeterReadingsSection } from "@/components/utenze/utenze-meter-readings-section";
import type { AnagraficaPaymentNotice } from "@/types/api";
import type { CatDistretto, CatMeterReading } from "@/types/catasto";
import type { RuoloAvvisoListItemResponse } from "@/types/ruolo";

const api = vi.hoisted(() => ({
  catastoGetMeterReadingsBySubject: vi.fn<typeof import("@/lib/api/catasto").catastoGetMeterReadingsBySubject>(),
  catastoListDistretti: vi.fn<typeof import("@/lib/api/catasto").catastoListDistretti>(),
  getUtenzeSubjectPaymentNotices: vi.fn<typeof import("@/lib/api").getUtenzeSubjectPaymentNotices>(),
  getAvvisiBySubject: vi.fn<typeof import("@/lib/ruolo-api").getAvvisiBySubject>(),
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoGetMeterReadingsBySubject: api.catastoGetMeterReadingsBySubject,
  catastoListDistretti: api.catastoListDistretti,
}));
vi.mock("@/lib/api", () => ({ getUtenzeSubjectPaymentNotices: api.getUtenzeSubjectPaymentNotices }));
vi.mock("@/lib/ruolo-api", () => ({ getAvvisiBySubject: api.getAvvisiBySubject }));

const token = "r662-token";

function reading(overrides: Partial<CatMeterReading>): CatMeterReading {
  return {
    id: "r",
    anno: 2025,
    distretto_id: null,
    record_kind: "meter_reading",
    punto_consegna: "PDC",
    matricola: null,
    lettura_iniziale: null,
    lettura_finale: null,
    consumo_mc: null,
    consumo_effettivo_mc: null,
    data_lettura: null,
    intervento_da_eseguire: null,
    tariffa: null,
    validation_status: "valid",
    validation_messages: [],
    manual_audits: [],
    ...overrides,
  } as CatMeterReading;
}

function yearArticle(year: number) {
  return screen.getByText(String(year), { selector: "article p.text-lg" }).closest("article") as HTMLElement;
}

function costText(article: HTMLElement) {
  return (within(article).getByText("Costo associato").nextSibling?.textContent ?? "").replace(/\s+/g, " ").trim();
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("R662 buildYearSummaries cost source priority", () => {
  test.each([
    { year: 2026, cost: "14,88 €", source: "Fonte tariffa distrettuale (1/1 letture)" },
    { year: 2025, cost: "7,00 €", source: "Fonte Ruolo 0985" },
    { year: 2024, cost: "0,00 €", source: "Fonte Ruolo 0985" },
    { year: 2023, cost: "3,00 €", source: "Fallback avvisi pagamento" },
  ])("year $year picks $source", async ({ year, cost, source }) => {
    api.catastoGetMeterReadingsBySubject.mockResolvedValue([
      reading({ id: "a", anno: 2026, distretto_id: "d-arb", consumo_mc: "1000", punto_consegna: "PDC-2026" }),
      reading({ id: "b", anno: 2025, distretto_id: "d-other", consumo_mc: "1000", punto_consegna: "PDC-2025" }),
      reading({ id: "c", anno: 2024, punto_consegna: "PDC-2024" }),
      reading({ id: "d", anno: 2023, punto_consegna: "PDC-2023" }),
    ]);
    api.catastoListDistretti.mockResolvedValue([
      { id: "d-arb", num_distretto: "7", nome_distretto: "Arborea" },
      { id: "d-other", num_distretto: "8", nome_distretto: "Terralba" },
    ] as CatDistretto[]);
    api.getAvvisiBySubject.mockResolvedValue([
      { anno_tributario: 2026, importo_totale_0985: 99 },
      { anno_tributario: 2025, importo_totale_0985: 7 },
      { anno_tributario: 2024, importo_totale_0985: 0 },
    ] as RuoloAvvisoListItemResponse[]);
    api.getUtenzeSubjectPaymentNotices.mockResolvedValue([
      { anno: "2026", importo_carico: "55" },
      { anno: "2025", importo_carico: "66" },
      { anno: "2024", importo_carico: "77" },
      { anno: "2023", importo_carico: "3" },
    ] as unknown as AnagraficaPaymentNotice[]);

    render(<UtenzeMeterReadingsSection subjectId="subject-662" token={token} />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ultimo anno disponibile: 2026" })).toBeInTheDocument());

    const article = yearArticle(year);
    expect(costText(article)).toBe(cost);
    expect(within(article).getByText(source)).toBeInTheDocument();
  });

  test("orders readings by date desc, undated last, ties by punto_consegna", async () => {
    api.catastoGetMeterReadingsBySubject.mockResolvedValue([
      reading({ id: "u", punto_consegna: "PDC-UNDATED" }),
      reading({ id: "b", punto_consegna: "PDC-B", data_lettura: "2025-03-01" }),
      reading({ id: "a", punto_consegna: "PDC-A", data_lettura: "2025-03-01" }),
      reading({ id: "n", punto_consegna: "PDC-NEW", data_lettura: "2025-09-01" }),
    ]);
    api.catastoListDistretti.mockResolvedValue([]);
    api.getAvvisiBySubject.mockResolvedValue([]);
    api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);

    render(<UtenzeMeterReadingsSection subjectId="subject-662" token={token} />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ultimo anno disponibile: 2025" })).toBeInTheDocument());

    expect(Array.from(yearArticle(2025).querySelectorAll("p.truncate")).map((item) => item.textContent)).toEqual([
      "PDC-NEW",
      "PDC-A",
      "PDC-B",
      "PDC-UNDATED",
    ]);
    expect(within(yearArticle(2025)).getByText("Ultima lettura 2025-09-01")).toBeInTheDocument();
  });
});
