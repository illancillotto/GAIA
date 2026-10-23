import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type {
  CatDomandaIrrigua,
  CatDomandaIrriguaParticella,
  CatDomandeIrrigueRuoloReconciliation,
  CatDomandeIrrigueRuoloReconciliationItem,
  CatDomandeIrrigueSummary,
} from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoGetDomandeIrrigueSummary: vi.fn(),
  catastoListDomandeIrrigue: vi.fn(),
  catastoGetDomandeIrrigueRuoloReconciliation: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, className }: { children: ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));
vi.mock("@/lib/api/catasto", () => ({
  catastoGetDomandeIrrigueRuoloReconciliation: mocks.catastoGetDomandeIrrigueRuoloReconciliation,
  catastoGetDomandeIrrigueSummary: mocks.catastoGetDomandeIrrigueSummary,
  catastoListDomandeIrrigue: mocks.catastoListDomandeIrrigue,
}));
vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: ({ children, title }: { children: ReactNode; title: string }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

import CatastoDomandeIrriguePage from "@/app/catasto/domande-irrigue/page";

function makeParticella(index: number, overrides: Partial<CatDomandaIrriguaParticella> = {}): CatDomandaIrriguaParticella {
  return {
    id: `part-${index}`,
    foglio: `${index}`,
    particella: `${index * 10}`,
    coltura: "Mais",
    sup_irr_mq: "1500.5",
    ...overrides,
  } as CatDomandaIrriguaParticella;
}

function makeDomanda(overrides: Partial<CatDomandaIrrigua> = {}): CatDomandaIrrigua {
  return {
    id: "dom-1",
    anno: 2026,
    domanda_numero: "D-1",
    stato: "Aperta",
    source_denominazione: "Rossi Mario",
    comune: "Oristano",
    cco: "CCO1",
    com: "COM1",
    pvc: "PVC1",
    fra: "FRA1",
    ccs: "CCS1",
    tot_sup_irr_mq: "12345.678",
    data_ins: null,
    particelle: [makeParticella(1)],
    ...overrides,
  } as CatDomandaIrrigua;
}

function makeSummary(overrides: Partial<CatDomandeIrrigueSummary> = {}): CatDomandeIrrigueSummary {
  return {
    total_domande: 1200,
    total_particelle: 3400,
    linked_utenze: 11,
    linked_occupancies: 12,
    linked_particelle: 13,
    open_anomalies: 14,
    by_anno: [],
    by_stato: [
      { key: "Aperta", count: 600 },
      { key: "Chiusa", count: 1 },
    ],
    ...overrides,
  };
}

function makeReconciliationItem(
  index: number,
  overrides: Partial<CatDomandeIrrigueRuoloReconciliationItem> = {},
): CatDomandeIrrigueRuoloReconciliationItem {
  return {
    ruolo_particella_id: `ruolo-${index}`,
    domanda_irrigua: `R-${index}`,
    foglio: "F",
    particella: "P",
    coltura_ruolo: "Mais",
    coltura_domanda: "Grano",
    issue: null,
    ...overrides,
  } as CatDomandeIrrigueRuoloReconciliationItem;
}

function makeReconciliation(
  overrides: Partial<CatDomandeIrrigueRuoloReconciliation> = {},
): CatDomandeIrrigueRuoloReconciliation {
  return {
    total_ruolo_rows: 21,
    matched_rows: 22,
    missing_rows: 23,
    crop_mismatch_rows: 4,
    surface_mismatch_rows: 5,
    items: [],
    ...overrides,
  };
}

function kpiValue(label: string): string | null {
  const labelNode = screen.getByText(label, { selector: "p" });
  return labelNode.nextElementSibling?.textContent ?? null;
}

async function waitForIdle() {
  await waitFor(() => expect(screen.getByRole("button", { name: "Aggiorna" })).not.toBeDisabled());
}

beforeEach(() => {
  mocks.getStoredAccessToken.mockReturnValue("token-1");
  mocks.catastoGetDomandeIrrigueSummary.mockResolvedValue(makeSummary());
  mocks.catastoListDomandeIrrigue.mockResolvedValue({ items: [makeDomanda()], total: 1234 });
  mocks.catastoGetDomandeIrrigueRuoloReconciliation.mockResolvedValue(makeReconciliation());
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("CatastoDomandeIrriguePage", () => {
  test("loads summary, list and reconciliation with the default filters", async () => {
    render(<CatastoDomandeIrriguePage />);
    await waitForIdle();

    expect(mocks.catastoGetDomandeIrrigueSummary).toHaveBeenCalledWith("token-1", { anno: 2026 });
    expect(mocks.catastoListDomandeIrrigue).toHaveBeenCalledWith("token-1", {
      anno: 2026,
      stato: undefined,
      search: undefined,
      limit: 50,
      offset: 0,
    });
    expect(mocks.catastoGetDomandeIrrigueRuoloReconciliation).toHaveBeenCalledWith("token-1", { anno: 2026, limit: 25 });

    expect(kpiValue("Domande")).toBe((1200).toLocaleString("it-IT"));
    expect(kpiValue("Righe particella")).toBe((3400).toLocaleString("it-IT"));
    expect(kpiValue("Utenze linkate")).toBe("11");
    expect(kpiValue("Particelle linkate")).toBe("13");
    expect(kpiValue("Occupazioni")).toBe("12");
    expect(kpiValue("Anomalie aperte")).toBe("14");
    expect(kpiValue("Righe ruolo")).toBe("21");
    expect(kpiValue("Allineate")).toBe("22");
    expect(kpiValue("Assenti")).toBe("23");
    expect(kpiValue("Mismatch")).toBe("9");

    expect(screen.getByText(`${(1234).toLocaleString("it-IT")} risultati, prime 50 righe`)).toBeInTheDocument();
    expect(screen.getByText("Domanda D-1")).toBeInTheDocument();
    expect(within(screen.getByText("Domanda D-1").closest("article") as HTMLElement).getByText("Aperta")).toHaveClass("bg-emerald-50");
    expect(screen.getByText("Rossi Mario")).toBeInTheDocument();
    expect(screen.getByText("CCO CCO1 - COM COM1 - PVC PVC1 - FRA FRA1 - CCS CCS1")).toBeInTheDocument();
    expect(screen.getByText(`${(12345.678).toLocaleString("it-IT", { maximumFractionDigits: 2 })} mq irrigati`)).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(
      screen.getByText(`Fg 1 / Part 10 - Mais - ${(1500.5).toLocaleString("it-IT", { maximumFractionDigits: 2 })} mq`),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^\+\d+ righe$/)).not.toBeInTheDocument();

    const bars = document.querySelectorAll<HTMLDivElement>(".bg-emerald-500");
    expect(bars).toHaveLength(2);
    expect(bars[0].style.width).toBe("50%");
    expect(bars[1].style.width).toBe("5%");
    expect(screen.getByText("Distribuzione").parentElement).toHaveTextContent("Aperta600");
  });

  test("renders zero KPIs, empty list and empty panels when payloads are empty", async () => {
    mocks.catastoGetDomandeIrrigueSummary.mockResolvedValue(makeSummary({ total_domande: 0, by_stato: [{ key: "Vuoto", count: 3 }] }));
    mocks.catastoListDomandeIrrigue.mockResolvedValue({ items: [], total: 0 });
    render(<CatastoDomandeIrriguePage />);
    await waitForIdle();

    expect(screen.getByText("Nessuna domanda trovata")).toBeInTheDocument();
    expect(screen.getByText("Modifica i filtri o avvia un job Capacitas domande irrigue.")).toBeInTheDocument();
    expect(kpiValue("Domande")).toBe("0");
    expect(document.querySelector<HTMLDivElement>(".bg-emerald-500")?.style.width).toBe("0%");
  });

  test("shows the session error without calling the API and keeps zero defaults", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<CatastoDomandeIrriguePage />);

    expect(await screen.findByText("Sessione non disponibile. Effettua nuovamente l'accesso.")).toBeInTheDocument();
    await waitForIdle();
    expect(mocks.catastoGetDomandeIrrigueSummary).not.toHaveBeenCalled();
    for (const label of ["Domande", "Righe particella", "Utenze linkate", "Particelle linkate", "Occupazioni", "Anomalie aperte"]) {
      expect(kpiValue(label)).toBe("0");
    }
    for (const label of ["Righe ruolo", "Allineate", "Assenti", "Mismatch"]) {
      expect(kpiValue(label)).toBe("0");
    }
    expect(screen.getByText("Anomalie aperte").parentElement).toHaveClass("border-amber-100", "p-4");
    expect(screen.getByText("Domande").parentElement).toHaveClass("border-white/70", "p-4");
    expect(screen.getByText("Assenti").parentElement).toHaveClass("border-amber-100", "p-3");
    expect(screen.getByText("Allineate").parentElement).toHaveClass("border-white/70", "p-3");
    expect(screen.getByText("0 risultati, prime 50 righe")).toBeInTheDocument();
    expect(document.querySelectorAll(".bg-emerald-500")).toHaveLength(0);
  });

  test("shows Error messages and the generic fallback for non-Error failures", async () => {
    mocks.catastoListDomandeIrrigue.mockRejectedValueOnce(new Error("Boom lista"));
    render(<CatastoDomandeIrriguePage />);
    expect(await screen.findByText("Boom lista")).toBeInTheDocument();
    await waitForIdle();

    mocks.catastoGetDomandeIrrigueSummary.mockRejectedValueOnce("nope");
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    expect(await screen.findByText("Errore caricamento domande irrigue.")).toBeInTheDocument();
    await waitForIdle();
    expect(screen.queryByText("Boom lista")).not.toBeInTheDocument();
  });

  test("passes trimmed filters, drops invalid years and reloads from both buttons", async () => {
    let resolveSummary: (value: CatDomandeIrrigueSummary) => void = () => undefined;
    render(<CatastoDomandeIrriguePage />);
    await waitForIdle();

    fireEvent.change(screen.getByLabelText("Stato"), { target: { value: "  Rettificata " } });
    await waitForIdle();
    fireEvent.change(screen.getByLabelText("Cerca"), { target: { value: " Rossi " } });
    await waitForIdle();
    fireEvent.change(screen.getByLabelText("Anno"), { target: { value: "1800" } });
    await waitForIdle();

    expect(mocks.catastoListDomandeIrrigue).toHaveBeenLastCalledWith("token-1", {
      anno: undefined,
      stato: "Rettificata",
      search: "Rossi",
      limit: 50,
      offset: 0,
    });
    expect(mocks.catastoGetDomandeIrrigueSummary).toHaveBeenLastCalledWith("token-1", { anno: undefined });

    mocks.catastoGetDomandeIrrigueSummary.mockImplementationOnce(
      () =>
        new Promise<CatDomandeIrrigueSummary>((resolve) => {
          resolveSummary = resolve;
        }),
    );
    const callsBefore = mocks.catastoListDomandeIrrigue.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Filtra" }));
    expect(await screen.findByRole("button", { name: "Aggiorno..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Filtra" })).toBeDisabled();
    resolveSummary(makeSummary());
    await waitForIdle();
    expect(mocks.catastoListDomandeIrrigue.mock.calls.length).toBe(callsBefore + 1);

    fireEvent.change(screen.getByLabelText("Anno"), { target: { value: "2025.5" } });
    await waitForIdle();
    expect(mocks.catastoGetDomandeIrrigueSummary).toHaveBeenLastCalledWith("token-1", { anno: undefined });
    fireEvent.change(screen.getByLabelText("Anno"), { target: { value: "2025" } });
    await waitForIdle();
    expect(mocks.catastoGetDomandeIrrigueSummary).toHaveBeenLastCalledWith("token-1", { anno: 2025 });
  });

  test("renders fallbacks, status tones, area formats and the overflow chip", async () => {
    const domande = [
      makeDomanda({
        id: "a",
        domanda_numero: null,
        stato: null,
        source_denominazione: null,
        comune: "Arborea",
        cco: null,
        com: null,
        pvc: null,
        fra: null,
        ccs: null,
        tot_sup_irr_mq: null,
        particelle: [
          makeParticella(1, { foglio: null, particella: null, coltura: null, sup_irr_mq: "abc" }),
          makeParticella(2),
          makeParticella(3),
          makeParticella(4),
          makeParticella(5),
          makeParticella(6),
        ],
      }),
      makeDomanda({ id: "b", domanda_numero: "B", stato: "Rettificata", source_denominazione: null, comune: null, tot_sup_irr_mq: "xyz", particelle: [] }),
      makeDomanda({ id: "c", domanda_numero: "C", stato: "Annullata" }),
      makeDomanda({ id: "d", domanda_numero: "D", stato: "Chiusa" }),
      makeDomanda({ id: "e", domanda_numero: "E", stato: "Aggiornata" }),
      makeDomanda({ id: "f", domanda_numero: "F", stato: "Sospesa" }),
    ];
    mocks.catastoListDomandeIrrigue.mockResolvedValue({ items: domande, total: 6 });
    render(<CatastoDomandeIrriguePage />);
    await waitForIdle();

    const first = screen.getByText("Domanda -").closest("article") as HTMLElement;
    expect(within(first).getByText("Stato ND")).toHaveClass("bg-sky-50");
    expect(within(first).getByText("Arborea")).toBeInTheDocument();
    expect(within(first).getByText("CCO - - COM - - PVC - - FRA - - CCS -")).toBeInTheDocument();
    expect(within(first).getByText("- irrigati")).toBeInTheDocument();
    expect(within(first).getByText("Fg - / Part - - Coltura ND - abc")).toBeInTheDocument();
    expect(within(first).queryByText(/Fg 5 /)).not.toBeInTheDocument();
    expect(within(first).getByText("+2 righe")).toBeInTheDocument();

    const second = screen.getByText("Domanda B").closest("article") as HTMLElement;
    expect(within(second).getByText("Rettificata")).toHaveClass("bg-amber-50");
    expect(within(second).getByText("Intestatario non disponibile")).toBeInTheDocument();
    expect(within(second).getByText("xyz irrigati")).toBeInTheDocument();

    const tone = (label: string) => within(screen.getByText(label).closest("article") as HTMLElement);
    expect(tone("Domanda C").getByText("Annullata")).toHaveClass("bg-slate-50");
    expect(tone("Domanda D").getByText("Chiusa")).toHaveClass("bg-slate-50");
    expect(tone("Domanda E").getByText("Aggiornata")).toHaveClass("bg-emerald-50");
    expect(tone("Domanda F").getByText("Sospesa")).toHaveClass("bg-sky-50");
  });

  test("renders reconciliation issues, fallbacks and caps rows at eight", async () => {
    const items = [
      makeReconciliationItem(1, { issue: "coltura_mismatch" }),
      makeReconciliationItem(2, { issue: "superficie_mismatch" }),
      makeReconciliationItem(3, { issue: "domanda_non_trovata", domanda_irrigua: null, coltura_ruolo: null, coltura_domanda: null }),
      makeReconciliationItem(4, { issue: "altro" }),
      makeReconciliationItem(5),
      makeReconciliationItem(6),
      makeReconciliationItem(7),
      makeReconciliationItem(8),
      makeReconciliationItem(9),
    ];
    mocks.catastoGetDomandeIrrigueRuoloReconciliation.mockResolvedValue(makeReconciliation({ items }));
    render(<CatastoDomandeIrriguePage />);
    await waitForIdle();

    expect(screen.getByText("Coltura diversa")).toHaveClass("text-amber-700");
    expect(screen.getByText("Superficie diversa")).toHaveClass("text-amber-700");
    expect(screen.getByText("Domanda assente")).toHaveClass("text-amber-700");
    const aligned = screen.getAllByText("Allineata");
    expect(aligned).toHaveLength(5);
    expect(aligned[0]).toHaveClass("text-amber-700");
    expect(aligned[1]).toHaveClass("text-emerald-700");
    expect(screen.getByText("Domanda -")).toBeInTheDocument();
    expect(screen.getByText("Fg F / Part P - ruolo ND - Capacitas ND")).toBeInTheDocument();
    expect(screen.getAllByText("Fg F / Part P - ruolo Mais - Capacitas Grano")).toHaveLength(7);
    expect(screen.queryByText("Domanda R-9")).not.toBeInTheDocument();
  });
});
