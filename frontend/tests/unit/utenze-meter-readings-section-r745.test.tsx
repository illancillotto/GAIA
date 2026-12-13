import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { UtenzeMeterReadingsSection } from "@/components/utenze/utenze-meter-readings-section";
import type { CatDistretto, CatMeterReading } from "@/types/catasto";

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

function reading(overrides: Partial<CatMeterReading>): CatMeterReading {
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

describe("R745 buildYearSummaries consumption total vs tariff coverage", () => {
  test("total sums every non-null consumption, tariff only positive ones", async () => {
    api.catastoGetMeterReadingsBySubject.mockResolvedValue([
      reading({ id: "a", punto_consegna: "PDC-A", consumo_mc: "1000" }),
      reading({ id: "b", punto_consegna: "PDC-B", consumo_effettivo_mc: "-200" }),
      reading({ id: "c", punto_consegna: "PDC-C" }),
      reading({ id: "d", punto_consegna: "PDC-D", consumo_mc: "0" }),
      reading({ id: "e", punto_consegna: "PDC-E", lettura_iniziale: "100", lettura_finale: "350" }),
      reading({ id: "f", punto_consegna: "PDC-F", lettura_iniziale: "350", lettura_finale: "100" }),
      reading({ id: "g", punto_consegna: "PDC-G", consumo_mc: "400", distretto_id: null }),
      reading({ id: "h", anno: 2025, punto_consegna: "PDC-H", consumo_mc: "-50" }),
      reading({ id: "i", anno: 2025, punto_consegna: "PDC-I", consumo_mc: "0" }),
      reading({ id: "j", anno: 2024, punto_consegna: "PDC-J", consumo_mc: "0,4" }),
      reading({ id: "k", anno: 2024, punto_consegna: "PDC-K", consumo_mc: "0,4" }),
    ]);
    api.catastoListDistretti.mockResolvedValue([{ id: "d-arb", num_distretto: "7", nome_distretto: "Arborea" }] as CatDistretto[]);
    api.getAvvisiBySubject.mockResolvedValue([]);
    api.getUtenzeSubjectPaymentNotices.mockResolvedValue([]);

    render(<UtenzeMeterReadingsSection subjectId="subject-745" token="r745-token" />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ultimo anno disponibile: 2026" })).toBeInTheDocument());

    const y2026 = yearArticle(2026);
    expect(textAfter(y2026, "Consumo")).toBe("1450 mc");
    expect(textAfter(y2026, "Costo associato")).toBe("18,60 €");
    expect(within(y2026).getByText("Fonte tariffa distrettuale (2/7 letture)")).toBeInTheDocument();
    expect(within(y2026).getByText("Medio 0,01 €/mc")).toBeInTheDocument();

    const y2025 = yearArticle(2025);
    expect(textAfter(y2025, "Consumo")).toBe("-50 mc");
    expect(textAfter(y2025, "Costo associato")).toBe("-");
    expect(within(y2025).getByText("Nessuna fonte economica")).toBeInTheDocument();
    expect(within(y2025).getByText("Medio -")).toBeInTheDocument();

    const y2024 = yearArticle(2024);
    expect(textAfter(y2024, "Consumo")).toBe("1 mc");
    expect(textAfter(y2024, "Costo associato")).toBe("0,01 €");
    expect(within(y2024).getByText("Fonte tariffa distrettuale (2/2 letture)")).toBeInTheDocument();
    expect(within(y2024).getByText("Medio 0,01 €/mc")).toBeInTheDocument();
  });
});
