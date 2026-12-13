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

const token = "r364-token";
const LOADING_TEXT = "Caricamento letture contatori del soggetto...";

function reading(overrides: Partial<CatMeterReading>): CatMeterReading {
  return {
    id: "r",
    anno: 2025,
    distretto_id: "d-none",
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

function audit(newValues: CatMeterReading["manual_audits"][number]["new_values"]) {
  return { new_values: newValues } as CatMeterReading["manual_audits"][number];
}

function message(level: "error" | "warning" | "info", code: string, text: string) {
  return { level, code, message: text, field: null };
}

const distretti = [
  { id: "d-arb", num_distretto: "7", nome_distretto: "Consorzio ARBOREA" },
  { id: "d-25", num_distretto: "25", nome_distretto: null },
  { id: "d-ter", num_distretto: "10", nome_distretto: "Terralba" },
] as CatDistretto[];

const fullReadings: CatMeterReading[] = [
  reading({ id: "r4", anno: 2025, distretto_id: "", punto_consegna: "PDC-D", lettura_iniziale: "100", lettura_finale: "350" }),
  reading({
    id: "r1",
    anno: 2025,
    distretto_id: "d-arb",
    punto_consegna: "PDC-B",
    matricola: "M1",
    consumo_effettivo_mc: "1000",
    consumo_mc: "9",
    data_lettura: "2025-06-10",
    tariffa: "T1",
    intervento_da_eseguire: "Sostituire",
    validation_status: "warning",
    validation_messages: [
      message("warning", "w1", "Primo warning"),
      message("info", "i1", "Info nascosta"),
      message("warning", "w2", "Secondo warning"),
      message("warning", "w3", "Terzo warning"),
    ],
    manual_audits: [audit({ validation_status: "valid" })],
  }),
  reading({
    id: "r2",
    anno: 2025,
    distretto_id: "d-25",
    punto_consegna: "PDC-A",
    consumo_mc: "500",
    data_lettura: "2025-06-10",
    validation_status: "error",
    manual_audits: [audit(["valid"]), audit(null)],
  }),
  reading({
    id: "r3",
    anno: 2025,
    distretto_id: "d-ter",
    punto_consegna: "PDC-C",
    matricola: "M3",
    lettura_iniziale: "10",
    lettura_finale: "5",
    data_lettura: "2025-01-02",
    validation_messages: [message("info", "i2", "Solo info")],
    manual_audits: [audit({ validation_status: "warning" })],
  }),
  reading({ id: "r5", anno: 2025, record_kind: "anomaly", punto_consegna: "PDC-SKIP" }),
  reading({ id: "r6", anno: Number.NaN, punto_consegna: "PDC-NAN" }),
  reading({ id: "r7", anno: 2024, punto_consegna: "PDC-2024", lettura_finale: "40" }),
  reading({ id: "r10", anno: 2024, punto_consegna: "PDC-2024-B" }),
  reading({ id: "r8", anno: 2023, punto_consegna: "PDC-2023", consumo_mc: "0", distretto_id: "d-arb" }),
  reading({ id: "r9", anno: 2022, punto_consegna: "PDC-2022", consumo_mc: "300", data_lettura: "2022-03-01" }),
];

const fullAvvisi = [
  { anno_tributario: 2024, importo_totale_0985: 100 },
  { anno_tributario: 2024, importo_totale_0985: 50.5 },
  { anno_tributario: null, importo_totale_0985: 10 },
  { anno_tributario: 2024, importo_totale_0985: null },
] as RuoloAvvisoListItemResponse[];

const fullNotices = [
  { anno: "2023", importo_carico: "80,00" },
  { anno: "2023", importo_carico: "20" },
  { anno: "abc", importo_carico: "5" },
  { anno: "2023", importo_carico: null },
] as unknown as AnagraficaPaymentNotice[];

function mockLoads({
  readings = [] as CatMeterReading[] | Error | string,
  notices = [] as AnagraficaPaymentNotice[] | Error,
  avvisi = [] as RuoloAvvisoListItemResponse[] | Error | string,
  districts = [] as CatDistretto[] | Error,
}) {
  const settle = <T,>(value: T | Error | string) =>
    value instanceof Error || typeof value === "string" ? Promise.reject(value) : Promise.resolve(value as T);
  api.catastoGetMeterReadingsBySubject.mockReturnValue(settle(readings));
  api.getUtenzeSubjectPaymentNotices.mockReturnValue(settle(notices));
  api.getAvvisiBySubject.mockReturnValue(settle(avvisi));
  api.catastoListDistretti.mockReturnValue(settle(districts));
}

async function renderAndSettle(subjectId = "subject-1") {
  const view = render(<UtenzeMeterReadingsSection subjectId={subjectId} token={token} />);
  await waitForLoads(subjectId);
  return view;
}

async function waitForLoads(subjectId: string) {
  await waitFor(() => expect(screen.queryByText(LOADING_TEXT)).not.toBeInTheDocument());
  expect(api.catastoGetMeterReadingsBySubject).toHaveBeenLastCalledWith(token, subjectId);
  expect(api.getUtenzeSubjectPaymentNotices).toHaveBeenLastCalledWith(token, subjectId);
  expect(api.getAvvisiBySubject).toHaveBeenLastCalledWith(token, subjectId);
  expect(api.catastoListDistretti).toHaveBeenLastCalledWith(token);
}

function normalized(text: string | null | undefined) {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

function miniStat(eyebrow: string, container: HTMLElement = document.body) {
  const label = within(container).getAllByText(eyebrow, { selector: "p" })[0];
  const [, value, description] = Array.from(label.parentElement!.querySelectorAll("p"));
  return { value: normalized(value.textContent), description: normalized(description.textContent), className: label.parentElement!.className };
}

function yearArticle(year: number) {
  return screen.getByText(String(year), { selector: "article p.text-lg" }).closest("article") as HTMLElement;
}

function readingCard(article: HTMLElement, punto: string) {
  return within(article).getByText(punto).closest("div.rounded-2xl") as HTMLElement;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("R364 UtenzeMeterReadingsSection characterization", () => {
  test("renders the annual dashboard, cost sources, ordering and per-reading details", async () => {
    mockLoads({ readings: fullReadings, notices: fullNotices, avvisi: fullAvvisi, districts: distretti });
    await renderAndSettle();

    expect(screen.getByRole("heading", { name: "Ultimo anno disponibile: 2025" })).toBeInTheDocument();
    expect(screen.getByText("Consumo 2025").nextSibling?.textContent).toBe("1750 mc");
    expect(normalized(screen.getByText("Costo associato 2025").nextSibling?.textContent)).toBe("22,32 €");

    expect(miniStat("Ultimo anno")).toMatchObject({ value: "1750 mc", description: "4 punti/contatori su 4 letture" });
    expect(miniStat("Costo ultimo anno")).toMatchObject({ value: "22,32 €", description: "Tariffa distrettuale stimata - medio 0,01 €/mc" });
    expect(miniStat("Anni storici")).toMatchObject({ value: "4", description: "8 letture collegate nello storico" });
    const warnings = miniStat("Warning aperti");
    expect(warnings).toMatchObject({ value: "1", description: "Somma delle letture ancora in warning nello storico disponibile" });
    expect(warnings.className).toContain("border-amber-200/80");
    expect(screen.queryByText(/Il modulo Ruolo non e accessibile/)).not.toBeInTheDocument();
    expect(screen.queryByText("PDC-SKIP")).not.toBeInTheDocument();
    expect(screen.queryByText("PDC-NAN")).not.toBeInTheDocument();

    const articles = Array.from(document.querySelectorAll("article")).map((item) => item.querySelector("p")?.textContent);
    expect(articles).toEqual(["2025", "2024", "2023", "2022"]);
    expect(screen.getAllByText("Anno piu recente")).toHaveLength(1);

    const y2025 = yearArticle(2025);
    expect(within(y2025).getByText("Anno piu recente")).toBeInTheDocument();
    expect(within(y2025).getByText("Ultima lettura 2025-06-10")).toBeInTheDocument();
    expect(within(y2025).getByText("Fonte tariffa distrettuale (2/4 letture)")).toBeInTheDocument();
    expect(miniStat("Consumo", y2025)).toMatchObject({ value: "1750 mc", description: "Totale annuo delle letture contatore." });
    expect(miniStat("Punti/contatori", y2025)).toMatchObject({ value: "4", description: "4 letture registrate nell'anno." });
    expect(miniStat("Warning", y2025).value).toBe("1");
    expect(miniStat("Warning", y2025).className).toContain("border-amber-200/80");
    expect(miniStat("Validate manualmente", y2025)).toMatchObject({ value: "1", description: "Medio 0,01 €/mc" });

    const puntiOrder = Array.from(y2025.querySelectorAll("p.truncate")).map((item) => item.textContent);
    expect(puntiOrder).toEqual(["PDC-A", "PDC-B", "PDC-C", "PDC-D"]);

    const cardA = readingCard(y2025, "PDC-A");
    expect(within(cardA).getByText("Errore")).toHaveClass("bg-rose-50", "text-rose-700");
    expect(within(cardA).queryByText("Validata manualmente")).not.toBeInTheDocument();
    expect(normalized(within(cardA).getByText(/^Matricola/).textContent)).toBe("Matricola - - 2025-06-10 - Tariffa non disponibile");
    expect(within(cardA).getByText("500 mc")).toBeInTheDocument();
    expect(cardA.querySelector(".mt-3")).toBeNull();

    const cardB = readingCard(y2025, "PDC-B");
    expect(within(cardB).getByText("Warning")).toHaveClass("bg-amber-50", "text-amber-700");
    expect(within(cardB).getByText("Validata manualmente")).toBeInTheDocument();
    expect(normalized(within(cardB).getByText(/^Matricola/).textContent)).toBe("Matricola M1 - 2025-06-10 - T1");
    expect(within(cardB).getByText("1000 mc")).toBeInTheDocument();
    expect(within(cardB).getByText("Intervento: Sostituire")).toBeInTheDocument();
    expect(within(cardB).getByText("Primo warning")).toBeInTheDocument();
    expect(within(cardB).getByText("Secondo warning")).toBeInTheDocument();
    expect(within(cardB).queryByText("Terzo warning")).not.toBeInTheDocument();
    expect(within(cardB).queryByText("Info nascosta")).not.toBeInTheDocument();

    const cardC = readingCard(y2025, "PDC-C");
    expect(within(cardC).getByText("Valida")).toHaveClass("bg-emerald-50", "text-emerald-700");
    expect(within(cardC).queryByText("Validata manualmente")).not.toBeInTheDocument();
    expect(normalized(within(cardC).getByText(/^Matricola/).textContent)).toBe("Matricola M3 - 2025-01-02 - Tariffa non disponibile");
    expect(within(cardC).getByText("-", { selector: "p.font-semibold" })).toBeInTheDocument();
    expect(within(cardC).queryByText("Solo info")).not.toBeInTheDocument();
    expect(cardC.querySelector(".mt-3")).not.toBeNull();

    const cardD = readingCard(y2025, "PDC-D");
    expect(normalized(within(cardD).getByText(/^Matricola/).textContent)).toBe("Matricola - - Data non disponibile - Tariffa non disponibile");
    expect(within(cardD).getByText("250 mc")).toBeInTheDocument();

    const y2024 = yearArticle(2024);
    expect(within(y2024).queryByText("Anno piu recente")).not.toBeInTheDocument();
    expect(within(y2024).getByText("Data ultima lettura non disponibile")).toBeInTheDocument();
    expect(normalized(within(y2024).getByText("Costo associato").nextSibling?.textContent)).toBe("150,50 €");
    expect(within(y2024).getByText("Fonte Ruolo 0985")).toBeInTheDocument();
    expect(Array.from(y2024.querySelectorAll("p.truncate")).map((item) => item.textContent)).toEqual(["PDC-2024", "PDC-2024-B"]);
    expect(miniStat("Punti/contatori", y2024)).toMatchObject({ value: "2", description: "2 letture registrate nell'anno." });
    expect(miniStat("Consumo", y2024).value).toBe("0 mc");
    expect(miniStat("Warning", y2024).className).toContain("border-white/70");
    expect(miniStat("Validate manualmente", y2024)).toMatchObject({ value: "0", description: "Medio -" });

    const y2023 = yearArticle(2023);
    expect(normalized(within(y2023).getByText("Costo associato").nextSibling?.textContent)).toBe("100,00 €");
    expect(within(y2023).getByText("Fallback avvisi pagamento")).toBeInTheDocument();
    expect(miniStat("Validate manualmente", y2023).description).toBe("Medio -");

    const y2022 = yearArticle(2022);
    expect(within(y2022).getByText("Costo associato").nextSibling?.textContent).toBe("-");
    expect(within(y2022).getByText("Nessuna fonte economica")).toBeInTheDocument();
    expect(within(y2022).getByText("Ultima lettura 2022-03-01")).toBeInTheDocument();
    expect(miniStat("Validate manualmente", y2022).description).toBe("Medio -");

    expect(screen.getByRole("link", { name: "Apri registro completo Catasto" })).toHaveAttribute("href", "/catasto/letture-contatori");
  });

  test("shows the latest-year description for ruolo, payment notices and missing costs", async () => {
    mockLoads({ readings: [reading({ id: "a", anno: 2024, consumo_mc: "200" })], avvisi: fullAvvisi });
    const view = await renderAndSettle("subject-ruolo");
    expect(miniStat("Costo ultimo anno")).toMatchObject({ value: "150,50 €", description: "Voce Ruolo 0985 - medio 0,75 €/mc" });

    mockLoads({ readings: [reading({ id: "b", anno: 2023, consumo_mc: "50" })], notices: fullNotices });
    view.rerender(<UtenzeMeterReadingsSection subjectId="subject-notices" token={token} />);
    await waitForLoads("subject-notices");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ultimo anno disponibile: 2023" })).toBeInTheDocument());
    expect(miniStat("Costo ultimo anno")).toMatchObject({ value: "100,00 €", description: "Fallback carico avvisi - medio 2,00 €/mc" });

    mockLoads({ readings: [reading({ id: "c", anno: 2022, consumo_mc: "50", validation_status: "error" })] });
    view.rerender(<UtenzeMeterReadingsSection subjectId="subject-none" token={token} />);
    await waitForLoads("subject-none");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Ultimo anno disponibile: 2022" })).toBeInTheDocument());
    expect(miniStat("Costo ultimo anno")).toMatchObject({ value: "-", description: "Nessun costo economico disponibile" });
    const warnings = miniStat("Warning aperti");
    expect(warnings.value).toBe("0");
    expect(warnings.className).toContain("border-white/70");
  });

  test("falls back when ruolo access is missing and optional sources fail", async () => {
    mockLoads({
      readings: [reading({ id: "a", anno: 2025, consumo_mc: "10" })],
      notices: new Error("notices down"),
      avvisi: new Error("HTTP 403"),
      districts: new Error("districts down"),
    });
    const view = await renderAndSettle();
    expect(
      screen.getByText(
        "Il modulo Ruolo non e accessibile con l'utente corrente: il costo associato usa il fallback dagli avvisi di pagamento quando presente.",
      ),
    ).toBeInTheDocument();
    expect(miniStat("Costo ultimo anno").description).toBe("Nessun costo economico disponibile");

    mockLoads({ readings: [reading({ id: "b", anno: 2025, consumo_mc: "10" })], avvisi: "Module access denied" });
    view.rerender(<UtenzeMeterReadingsSection subjectId="subject-2" token={token} />);
    await waitForLoads("subject-2");
    expect(screen.getByText(/Il modulo Ruolo non e accessibile/)).toBeInTheDocument();
  });

  test("renders error and empty states", async () => {
    mockLoads({ readings: [reading({ id: "a" })], avvisi: new Error("Ruolo esploso") });
    const view = await renderAndSettle("subject-ruolo-error");
    expect(screen.getByText("Ruolo esploso")).toHaveClass("border-red-200", "bg-red-50");
    expect(screen.queryByText(/Ultimo anno disponibile/)).not.toBeInTheDocument();

    mockLoads({ readings: new Error("Letture non disponibili") });
    view.rerender(<UtenzeMeterReadingsSection subjectId="subject-readings-error" token={token} />);
    await waitForLoads("subject-readings-error");
    await waitFor(() => expect(screen.getByText("Letture non disponibili")).toBeInTheDocument());

    mockLoads({ readings: "plain failure" });
    view.rerender(<UtenzeMeterReadingsSection subjectId="subject-plain-error" token={token} />);
    await waitForLoads("subject-plain-error");
    await waitFor(() => expect(screen.getByText("Errore caricamento letture contatori soggetto")).toBeInTheDocument());

    mockLoads({ readings: [reading({ id: "x", record_kind: "other" })] });
    view.rerender(<UtenzeMeterReadingsSection subjectId="subject-empty" token={token} />);
    await waitForLoads("subject-empty");
    expect(await screen.findByText("Nessuna lettura contatore collegata a questo soggetto.")).toBeInTheDocument();
  });

  test("ignores results resolved after unmount", async () => {
    let resolveReadings: (value: CatMeterReading[]) => void = () => undefined;
    mockLoads({});
    api.catastoGetMeterReadingsBySubject.mockReturnValue(
      new Promise((resolve) => {
        resolveReadings = resolve;
      }),
    );
    const consoleError = vi.spyOn(console, "error");
    const view = render(<UtenzeMeterReadingsSection subjectId="subject-late" token={token} />);
    expect(screen.getByText(LOADING_TEXT)).toBeInTheDocument();
    view.unmount();
    resolveReadings([reading({ id: "late" })]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.catastoGetMeterReadingsBySubject).toHaveBeenCalledWith(token, "subject-late");
    expect(api.catastoListDistretti).toHaveBeenCalledWith(token);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
