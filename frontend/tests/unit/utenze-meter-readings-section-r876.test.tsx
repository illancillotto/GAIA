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

function reading(overrides: Record<string, unknown>): CatMeterReading {
  return {
    id: "r",
    anno: 2026,
    distretto_id: "d-arb",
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

const ARBOREA = { id: "d-arb", num_distretto: "7", nome_distretto: "Zona ARBOREA nord" } as CatDistretto;

type Sources = {
  readings: CatMeterReading[];
  distretti?: CatDistretto[] | Error;
  avvisi?: Partial<RuoloAvvisoListItemResponse>[];
  notices?: Partial<AnagraficaPaymentNotice>[];
};

async function renderSection({ readings, distretti = [ARBOREA], avvisi = [], notices = [] }: Sources) {
  api.catastoGetMeterReadingsBySubject.mockResolvedValue(readings);
  if (distretti instanceof Error) api.catastoListDistretti.mockRejectedValue(distretti);
  else api.catastoListDistretti.mockResolvedValue(distretti);
  api.getAvvisiBySubject.mockResolvedValue(avvisi as RuoloAvvisoListItemResponse[]);
  api.getUtenzeSubjectPaymentNotices.mockResolvedValue(notices as AnagraficaPaymentNotice[]);
  render(<UtenzeMeterReadingsSection subjectId="subject-876" token="r876-token" />);
  await waitFor(() => expect(screen.getByRole("heading", { name: /Ultimo anno disponibile/ })).toBeInTheDocument());
}

function yearArticle(year: number) {
  return screen.getByText(String(year), { selector: "article p.text-lg" }).closest("article") as HTMLElement;
}

function textAfter(article: HTMLElement, label: string) {
  const element = within(article).getAllByText(label, { selector: "p" })[0];
  return (element.nextSibling?.textContent ?? "").replace(/\s+/g, " ").trim();
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("R876 buildYearSummaries distretto lookup for tariff rules", () => {
  const TARIFF = { cost: "14,88 €", source: "Fonte tariffa distrettuale (1/1 letture)" };
  const NONE = { cost: "-", source: "Nessuna fonte economica" };
  test.each([
    { name: "null distretto_id", distrettoId: null, distretti: [ARBOREA], expected: NONE },
    { name: "unknown distretto_id", distrettoId: "d-unknown", distretti: [ARBOREA], expected: NONE },
    {
      name: "known non-Arborea distretto",
      distrettoId: "d-ter",
      distretti: [ARBOREA, { id: "d-ter", num_distretto: "7", nome_distretto: "Terralba" } as CatDistretto],
      expected: NONE,
    },
    {
      name: "distretto number 25",
      distrettoId: "d-25",
      distretti: [{ id: "d-25", num_distretto: "25", nome_distretto: "Altro" } as CatDistretto],
      expected: TARIFF,
    },
    { name: "Arborea by name (case-insensitive)", distrettoId: "d-arb", distretti: [ARBOREA], expected: TARIFF },
    { name: "distretti request rejected", distrettoId: "d-arb", distretti: new Error("boom"), expected: NONE },
  ])("$name", async ({ distrettoId, distretti, expected }) => {
    await renderSection({ readings: [reading({ distretto_id: distrettoId, consumo_mc: "1000" })], distretti });
    const article = yearArticle(2026);
    expect(textAfter(article, "Consumo")).toBe("1000 mc");
    expect(textAfter(article, "Costo associato")).toBe(expected.cost);
    expect(within(article).getByText(expected.source)).toBeInTheDocument();
  });
});

describe("R876 buildYearSummaries cost source precedence, null vs 0", () => {
  test.each([
    {
      name: "tariff wins over ruolo and notices",
      distrettoId: "d-arb",
      avvisi: [{ anno_tributario: 2026, importo_totale_0985: 99 }],
      notices: [{ anno: "2026", importo_carico: "50" }],
      expected: { cost: "14,88 €", source: "Fonte tariffa distrettuale (1/1 letture)" },
    },
    {
      name: "ruolo amount 0 is a cost, not missing",
      distrettoId: null,
      avvisi: [{ anno_tributario: 2026, importo_totale_0985: 0 }],
      notices: [{ anno: "2026", importo_carico: "50" }],
      expected: { cost: "0,00 €", source: "Fonte Ruolo 0985" },
    },
    {
      name: "ruolo amounts summed per year",
      distrettoId: null,
      avvisi: [
        { anno_tributario: 2026, importo_totale_0985: 10 },
        { anno_tributario: 2026, importo_totale_0985: 2.5 },
        { anno_tributario: 2025, importo_totale_0985: 1000 },
      ],
      expected: { cost: "12,50 €", source: "Fonte Ruolo 0985" },
    },
    {
      name: "null ruolo amount falls back to notices",
      distrettoId: null,
      avvisi: [{ anno_tributario: 2026, importo_totale_0985: null }],
      notices: [{ anno: "2026", importo_carico: "120,50" }],
      expected: { cost: "120,50 €", source: "Fallback avvisi pagamento" },
    },
    {
      name: "costs of other years only",
      distrettoId: null,
      avvisi: [{ anno_tributario: 2025, importo_totale_0985: 5 }],
      notices: [{ anno: "2024", importo_carico: "7" }],
      expected: { cost: "-", source: "Nessuna fonte economica" },
    },
  ])("$name", async ({ distrettoId, avvisi, notices, expected }) => {
    await renderSection({ readings: [reading({ distretto_id: distrettoId, consumo_mc: "1000" })], avvisi, notices });
    const article = yearArticle(2026);
    expect(textAfter(article, "Costo associato")).toBe(expected.cost);
    expect(within(article).getByText(expected.source)).toBeInTheDocument();
  });
});

describe("R876 buildYearSummaries buckets, ordering and counters", () => {
  test("filters non meter readings and non-finite years, sorts years and items", async () => {
    const validAudit = { new_values: { validation_status: "valid" } };
    await renderSection({
      distretti: [],
      readings: [
        reading({ id: "a", anno: 2024, punto_consegna: "B", data_lettura: "2024-05-01", validation_status: "warning" }),
        reading({ id: "b1", anno: 2026, punto_consegna: "A", matricola: null, manual_audits: [validAudit] }),
        reading({ id: "b2", anno: 2026, punto_consegna: "A", matricola: "", manual_audits: [{ new_values: [] }] }),
        reading({ id: "x1", anno: 2027, record_kind: "replacement" }),
        reading({ id: "x2", anno: 2028, record_kind: null }),
        reading({ id: "x3", anno: "non-anno" }),
        reading({ id: "c1", anno: 2025, punto_consegna: "Z", matricola: "M1", data_lettura: "2025-03-01" }),
        reading({ id: "c2", anno: "2025", punto_consegna: "Y", matricola: "M2", data_lettura: "2025-09-01" }),
        reading({ id: "c3", anno: 2025, punto_consegna: "X", matricola: "M3", data_lettura: "2025-09-01" }),
        reading({ id: "c4", anno: 2025, punto_consegna: "W", matricola: "M3", validation_status: "warning" }),
      ],
    });

    const years = screen.getAllByText(/^\d{4}$/, { selector: "article p.text-lg" }).map((node) => node.textContent);
    expect(years).toEqual(["2026", "2025", "2024"]);

    const y2025 = yearArticle(2025);
    const points = within(y2025).getAllByText(/^[WXYZ]$/, { selector: "p.truncate" }).map((node) => node.textContent);
    expect(points).toEqual(["X", "Y", "Z", "W"]);
    expect(within(y2025).getByText("Ultima lettura 2025-09-01")).toBeInTheDocument();
    expect(textAfter(y2025, "Punti/contatori")).toBe("4");
    expect(textAfter(y2025, "Warning")).toBe("1");
    expect(textAfter(y2025, "Consumo")).toBe("0 mc");

    const y2026 = yearArticle(2026);
    expect(within(y2026).getByText("Data ultima lettura non disponibile")).toBeInTheDocument();
    expect(textAfter(y2026, "Punti/contatori")).toBe("1");
    expect(within(y2026).getByText("2 letture registrate nell'anno.")).toBeInTheDocument();
    expect(textAfter(y2026, "Validate manualmente")).toBe("1");
    expect(textAfter(y2026, "Warning")).toBe("0");

    expect(textAfter(yearArticle(2024), "Warning")).toBe("1");
    expect(screen.queryByText("2027", { selector: "article p.text-lg" })).not.toBeInTheDocument();
  });
});
