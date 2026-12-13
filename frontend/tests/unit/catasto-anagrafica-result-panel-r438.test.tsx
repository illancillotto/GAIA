import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { AnagraficaResultPanel } from "@/components/catasto/anagrafica/AnagraficaResultPanel";
import type { CatAnagraficaMatch, CatAnagraficaUtenzaSummary, CatIntestatario } from "@/types/catasto";

vi.mock("@/components/catasto/anagrafica/ParticellaDetailDialog", () => ({
  ParticellaDetailDialog: ({
    open,
    match,
    onClose,
  }: {
    open: boolean;
    match: CatAnagraficaMatch | null;
    onClose: () => void;
  }) => (
    <div data-testid="detail-dialog" data-open={String(open)}>
      {match?.particella_id ?? "none"}
      <button type="button" onClick={onClose}>
        Chiudi dettaglio
      </button>
    </div>
  ),
}));

function intestatario(overrides: Partial<CatIntestatario>): CatIntestatario {
  return {
    id: "int-1",
    codice_fiscale: "CF000",
    denominazione: null,
    ragione_sociale: null,
    cognome: null,
    nome: null,
    ...overrides,
  } as CatIntestatario;
}

function utenza(overrides: Partial<CatAnagraficaUtenzaSummary> = {}): CatAnagraficaUtenzaSummary {
  return {
    id: "ut-1",
    cco: "CCO-9",
    anno_campagna: 2025,
    stato: null,
    num_distretto: 8,
    nome_distretto: "Distretto Otto",
    sup_irrigabile_mq: "25000",
    denominazione: "Utente Uno",
    codice_fiscale: "UTCF01",
    ha_anomalie: true,
    ...overrides,
  };
}

function match(overrides: Partial<CatAnagraficaMatch> = {}): CatAnagraficaMatch {
  return {
    particella_id: "p-1",
    unit_id: null,
    comune_id: null,
    comune: "Oristano",
    cod_comune_capacitas: 165,
    codice_catastale: null,
    foglio: "12",
    particella: "34",
    subalterno: "2",
    num_distretto: "08",
    nome_distretto: "Canaletta",
    superficie_mq: "12345",
    superficie_grafica_mq: 20000,
    utenza_latest: utenza(),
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
    ...overrides,
  } as CatAnagraficaMatch;
}

const KEY = { foglio: "12", particella: "34" };

function renderPanel(props: Partial<Parameters<typeof AnagraficaResultPanel>[0]> = {}) {
  return render(<AnagraficaResultPanel matches={[]} isLoading={false} error={null} searchedKey={KEY} {...props} />);
}

function paragraphByLabel(card: HTMLElement, label: string): HTMLElement {
  const span = within(card).getByText(label);
  return span.closest("p") as HTMLElement;
}

function headerLine(card: HTMLElement): string | null | undefined {
  return Array.from(card.querySelectorAll("p")).find((p) => p.textContent?.startsWith("Comune:"))?.textContent;
}

describe("AnagraficaResultPanel (R438 characterization)", () => {
  test("error has priority over loading and empty states", () => {
    const { container } = renderPanel({ error: "Boom", isLoading: true, searchedKey: null });
    expect(container.firstElementChild?.className).toBe("rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800");
    expect(container.textContent).toBe("ErroreBoom");
    expect(screen.queryByTestId("detail-dialog")).toBeNull();
  });

  test("loading has priority over missing search key", () => {
    const { container } = renderPanel({ isLoading: true, searchedKey: null });
    expect(container.textContent).toBe("Caricamento…");
    expect(container.firstElementChild?.className).toBe("rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500");
  });

  test("no search key renders the initial empty state", () => {
    renderPanel({ searchedKey: null, matches: [match()] });
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Nessuna ricerca");
    expect(screen.getByText("Inserisci comune (opzionale), foglio e particella, poi avvia la ricerca.")).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
  });

  test("searched key without matches renders the no-result empty state", () => {
    renderPanel();
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Nessun risultato");
    expect(screen.getByText("Non risultano particelle che corrispondono ai riferimenti catastali indicati.")).toBeTruthy();
  });

  test("single full match renders every section and keeps num_distretto shapes", () => {
    const { container } = renderPanel({
      matches: [
        match({
          intestatari: [
            intestatario({ id: "a", denominazione: "Den SRL", ragione_sociale: "Rag", cognome: "Rossi", codice_fiscale: "CFA" }),
            intestatario({ id: "b", ragione_sociale: "Ragione SpA", cognome: "Bianchi", codice_fiscale: "CFB" }),
            intestatario({ id: "c", cognome: "Verdi", nome: "Anna", codice_fiscale: "CFC" }),
            intestatario({ id: "d", nome: "Solo", codice_fiscale: "CFD" }),
            intestatario({ id: "e", codice_fiscale: "CFE" }),
          ],
          anomalie_count: 3,
          anomalie_top: [
            { tipo: "SUP", count: 2 },
            { tipo: "CF", count: 1 },
          ],
        }),
      ],
    });

    expect(container.querySelector(".bg-amber-50")).toBeNull();
    const dialog = screen.getByTestId("detail-dialog");
    expect(dialog.getAttribute("data-open")).toBe("false");
    expect(dialog.textContent).toBe("noneChiudi dettaglio");

    const card = screen.getByRole("article");
    expect(card.className).toBe("panel-card");
    expect(within(card).getByRole("button", { name: "Fg.12 Part.34 Sub.2" })).toBeTruthy();
    expect(headerLine(card)).toBe(
      "Comune: Oristano · Codice Capacitas: 165 · Distretto: 08",
    );
    const link = within(card).getByRole("link", { name: "Apri particella" });
    expect(link.getAttribute("href")).toBe("/catasto/particelle/p-1");
    expect(link.querySelector("svg")).not.toBeNull();

    expect(paragraphByLabel(card, "Sup. catastale:").textContent).toBe("Sup. catastale: 1,23 ha");
    expect(paragraphByLabel(card, "Sup. grafica:").textContent).toBe("Sup. grafica: 2,00 ha");
    expect(paragraphByLabel(card, "Nome distretto:").textContent).toBe("Nome distretto: Canaletta");

    const items = within(card).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["Den SRL (CFA)", "Ragione SpA (CFB)", "Verdi Anna (CFC)", "Solo (CFD)", "— (CFE)"]);

    expect(paragraphByLabel(card, "ID utenza:").textContent).toBe("ID utenza: ut-1");
    expect(paragraphByLabel(card, "CCO:").textContent).toBe("CCO: CCO-9");
    expect(paragraphByLabel(card, "Denominazione:").textContent).toBe("Denominazione: Utente Uno");
    expect(paragraphByLabel(card, "Anno:").textContent).toBe("Anno: 2025");
    expect(paragraphByLabel(card, "Distretto:").textContent).toBe("Distretto: 8 (Distretto Otto)");
    expect(paragraphByLabel(card, "Sup. irrigabile:").textContent).toBe("Sup. irrigabile: 2,50 ha");
    expect(paragraphByLabel(card, "CF:").textContent).toBe("CF: UTCF01");
    const anomalie = paragraphByLabel(card, "Anomalie:");
    expect(anomalie.textContent).toBe("Anomalie: Sì");
    expect(anomalie.querySelectorAll("span")).toHaveLength(2);
    expect(anomalie.lastElementChild?.className).toBe("font-medium text-amber-700");
    expect(anomalie.lastElementChild?.textContent).toBe("Sì");

    expect(within(card).getByText("Controlli").parentElement?.children[1]?.textContent).toBe(
      "Anomalie collegate: 3 · Top: SUP (2), CF (1)",
    );
    expect(
      within(card).getByText(
        "Il dettaglio mostra anche il catasto consortile: utilizzatore/pagatore annuale, intestatari proprietari rilevati in Capacitas e comune reale GAIA.",
      ),
    ).toBeTruthy();
  });

  test("selection opens the dialog from both buttons and closes it", () => {
    renderPanel({ matches: [match()] });
    const dialog = () => screen.getByTestId("detail-dialog");

    fireEvent.click(screen.getByRole("button", { name: "Fg.12 Part.34 Sub.2" }));
    expect(dialog().getAttribute("data-open")).toBe("true");
    expect(dialog().textContent).toBe("p-1Chiudi dettaglio");

    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio" }));
    expect(dialog().getAttribute("data-open")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Dettagli" }));
    expect(dialog().getAttribute("data-open")).toBe("true");
  });

  test("multiple sparse matches render the warning and all fallbacks", () => {
    const many = Array.from({ length: 10 }, (_, idx) => intestatario({ id: `i${idx}`, cognome: `C${idx}`, codice_fiscale: `F${idx}` }));
    renderPanel({
      matches: [
        match({
          particella_id: "p-2",
          subalterno: null,
          comune: null,
          cod_comune_capacitas: null,
          num_distretto: null,
          nome_distretto: null,
          superficie_mq: null,
          superficie_grafica_mq: "abc",
          utenza_latest: null,
          intestatari: null as unknown as CatIntestatario[],
          anomalie_count: 0,
          anomalie_top: null as unknown as CatAnagraficaMatch["anomalie_top"],
        }),
        match({
          particella_id: "p-3",
          intestatari: many,
          utenza_latest: utenza({
            cco: null,
            denominazione: null,
            anno_campagna: null,
            num_distretto: null,
            nome_distretto: null,
            sup_irrigabile_mq: null,
            codice_fiscale: null,
            ha_anomalie: false,
          }),
        }),
        match({ particella_id: "p-4", utenza_latest: utenza({ ha_anomalie: null }) }),
      ],
    });

    const warning = screen.getByText("match. Se possibile, specifica il comune per restringere.", { exact: false });
    expect(warning.className).toBe("rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800");
    expect(warning.textContent).toBe("Trovati 3 match. Se possibile, specifica il comune per restringere.");

    const [sparse, partial, nullFlag] = screen.getAllByRole("article");
    expect(within(sparse).getByRole("button", { name: "Fg.12 Part.34" })).toBeTruthy();
    expect(headerLine(sparse)).toBe("Comune: — · Codice Capacitas: — · Distretto: —");
    expect(paragraphByLabel(sparse, "Sup. catastale:").textContent).toBe("Sup. catastale: —");
    expect(paragraphByLabel(sparse, "Sup. grafica:").textContent).toBe("Sup. grafica: 0,00 ha");
    expect(paragraphByLabel(sparse, "Nome distretto:").textContent).toBe("Nome distretto: —");
    expect(within(sparse).getByText("Nessun intestatario disponibile nel dataset proprietari oggi collegato.").className).toBe("text-gray-500");
    expect(within(sparse).getByText("Nessuna utenza collegata trovata per la particella.").className).toBe("text-gray-500");
    expect(within(sparse).getByText("Controlli").parentElement?.children[1]?.textContent).toBe("Anomalie collegate: 0");

    expect(within(partial).getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      Array.from({ length: 8 }, (_, idx) => `C${idx} (F${idx})`),
    );
    expect(paragraphByLabel(partial, "CCO:").textContent).toBe("CCO: —");
    expect(paragraphByLabel(partial, "Denominazione:").textContent).toBe("Denominazione: —");
    expect(paragraphByLabel(partial, "Anno:").textContent).toBe("Anno: —");
    expect(paragraphByLabel(partial, "Distretto:").textContent).toBe("Distretto: — ");
    expect(paragraphByLabel(partial, "Sup. irrigabile:").textContent).toBe("Sup. irrigabile: —");
    expect(paragraphByLabel(partial, "CF:").textContent).toBe("CF: —");
    const noAnomalie = paragraphByLabel(partial, "Anomalie:");
    expect(noAnomalie.textContent).toBe("Anomalie: No");
    expect(noAnomalie.lastElementChild?.className).toBe("text-gray-700");

    const nullAnomalie = paragraphByLabel(nullFlag, "Anomalie:");
    expect(nullAnomalie.textContent).toBe("Anomalie: No");
    expect(nullAnomalie.lastElementChild?.className).toBe("text-gray-700");
  });
});
