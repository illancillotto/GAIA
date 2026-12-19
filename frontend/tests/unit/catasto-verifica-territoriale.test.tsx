import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { AppShellProvider } from "@/components/layout/app-shell-context";
import { ApiError } from "@/lib/api";
import { VerificaSidebar } from "@/components/catasto/gis/verifica/VerificaSidebar";
import {
  MIN_LAYER_ZOOM,
  mapView,
  useVerificaTerritoriale,
  type VerificaTerritoriale,
} from "@/components/catasto/gis/verifica/use-verifica-territoriale";
import { bozzaDa, buildSalvataggio, readBozza } from "@/components/catasto/gis/verifica/use-verifica-wizard";
import type { CurrentUser } from "@/types/api";
import type { VerificaDettaglio, VerificaElenco, VerificaParticellaCollegata, VerificaRiepilogo, VerificaStato } from "@/types/verifiche";

const api = vi.hoisted(() => ({
  getVerificheRiepilogo: vi.fn(),
  getVerificheElenco: vi.fn(),
  getVerificheLayer: vi.fn(),
  getVerificheOperatori: vi.fn(),
  getVerificaDettaglio: vi.fn(),
  saveVerifica: vi.fn(),
  parcelControlRequest: vi.fn(),
  downloadCatastoDocumentBlob: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  downloadCatastoDocumentBlob: api.downloadCatastoDocumentBlob,
}));

vi.mock("@/lib/api/catasto-verifiche", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/catasto-verifiche")>()),
  getVerificheRiepilogo: api.getVerificheRiepilogo,
  getVerificheElenco: api.getVerificheElenco,
  getVerificheLayer: api.getVerificheLayer,
  getVerificheOperatori: api.getVerificheOperatori,
  getVerificaDettaglio: api.getVerificaDettaglio,
  saveVerifica: api.saveVerifica,
}));

vi.mock("@/lib/parcel-control-api", () => ({
  parcelControlRequest: api.parcelControlRequest,
  controlCommand: (reason: string, data: Record<string, unknown>) => ({ command_id: "cmd", reason, data, expected_version: 1 }),
}));

const RIF = { comune: "ARBOREA", codice_catastale: "A357", sezione: null, foglio: "12", particella: "100", subalterno: null };

const RIEPILOGO: VerificaRiepilogo = {
  totale: 3,
  da_verificare: 2,
  in_lavorazione: 1,
  verificata: 0,
  attesa_documenti: 0,
  non_verificabile: 0,
  pratiche_in_attesa: 1,
  avanzamento_pct: 0,
  perimetro_richiesto: true,
};

function riga(id: string, particella: string, extra: Partial<VerificaElenco["items"][number]> = {}) {
  return {
    particella_id: id,
    riferimento: { ...RIF, particella },
    distretto: "8",
    stato: "da_verificare" as const,
    registrata: false,
    motivazione: null,
    assegnataria_id: null,
    assegnataria: null,
    aggiornata_il: null,
    version: 0,
    accorpamento: null,
    ...extra,
  };
}

const ELENCO: VerificaElenco = {
  items: [riga("p1", "100"), riga("p2", "200", { stato: "in_lavorazione", assegnataria: "Anna" })],
  total: 30,
  page: 1,
  page_size: 25,
  perimetro_richiesto: true,
};

function stato(extra: Partial<VerificaStato> = {}): VerificaStato {
  return {
    id: "v1",
    particella_id: "p1",
    stato: "in_lavorazione",
    motivazione: "non_rilevata_ruolo",
    note: "Prima nota",
    anno_riferimento: 2025,
    assegnataria_id: 2,
    assegnataria: "Anna",
    data_verifica: null,
    prossima_attivita: null,
    prossima_attivita_entro: null,
    documento_ids: [],
    pratica_id: null,
    version: 1,
    aperta_da: "Anna",
    aperta_il: null,
    aggiornata_da: "Anna",
    aggiornata_il: null,
    ...extra,
  };
}

function dettaglio(extra: Partial<VerificaDettaglio> = {}): VerificaDettaglio {
  return {
    particella_id: "p1",
    riferimento: RIF,
    distretto: "8",
    nome_distretto: null,
    superficie_mq: 1234,
    stato_catastale: "corrente",
    intestatari: [{ nome: "Rossi Maria", codice_fiscale: "RSSMRA", anno: 2025 }, { nome: null, codice_fiscale: null, anno: 2025 }],
    utenze: 1,
    anomalie_aperte: ["Superficie incoerente"],
    anno: 2025,
    presenza_anno: "non_verificabile",
    storico: [
      { anno: 2025, esito: "non_verificabile", spiegazione: "Nessuna riga trovata" },
      { anno: 2024, esito: "presente", spiegazione: "Riga collegata" },
      { anno: 2023, esito: "assente_attestata", spiegazione: "Annualità attestata" },
      { anno: 2022, esito: "non_disponibile", spiegazione: "Ruolo non importato" },
      { anno: 2021, esito: "ambiguo", spiegazione: "Riga non attribuita" },
    ],
    righe_ruolo: [
      {
        anno: 2024,
        riga_id: "r1",
        avviso_id: "a1",
        codice_cnc: "CNC1",
        contribuente: "Rossi Maria",
        codice_fiscale: "RSSMRA",
        codice_partita: "P1",
        riferimento_fonte: "Fg.12 Part.0100",
        riferimento_diverso: true,
        abbinamento: null,
        importo_manutenzione: 10,
        importo_irrigazione: null,
        importo_istituzionale: 2,
        stato_pagamento_avviso: null,
        saldo_avviso: null,
      },
      {
        anno: 2023,
        riga_id: "r2",
        avviso_id: "a2",
        codice_cnc: null,
        contribuente: null,
        codice_fiscale: null,
        codice_partita: null,
        riferimento_fonte: "Fg.12 Part.100",
        riferimento_diverso: false,
        abbinamento: null,
        importo_manutenzione: null,
        importo_irrigazione: null,
        importo_istituzionale: null,
        stato_pagamento_avviso: "pagato",
        saldo_avviso: 0,
      },
    ],
    righe_ambigue: 1,
    documenti: [{ id: "d1", creato_il: null, descrizione: "Visura del 2026" }],
    pratiche: [{ id: "c1", stato: "open", version: 1, collegata: false }],
    pratiche_apribili: [{ indice_id: "i2", etichetta: "Ruolo 2024 · P2" }],
    geometria: { type: "Point", coordinates: [8.6, 39.8] },
    accorpamento: null,
    confluita_in: null,
    verifica: null,
    eventi: [
      { version: 1, azione: "apertura", autore: "Anna", creato_il: "2026-12-12T10:00:00", modifiche: {} },
      { version: 2, azione: "salva", autore: null, creato_il: null, modifiche: {} },
    ],
    ...extra,
  };
}

const ADMIN = { id: 9, username: "admin", role: "super_admin" } as unknown as CurrentUser;
const READER = { id: 1, username: "lettore", role: "viewer" } as unknown as CurrentUser;
const ANNA = { id: 2, username: "anna.r", role: "reviewer" } as unknown as CurrentUser;

function Harness({ user, keys, selectedId = null, onFocus = vi.fn() }: { user: CurrentUser; keys: string[]; selectedId?: string | null; onFocus?: (g: GeoJSON.FeatureCollection) => void }) {
  const verifica = useVerificaTerritoriale("tok");
  return (
    <AppShellProvider currentUser={user} grantedSectionKeys={keys}>
      <VerificaSidebar token="tok" verifica={verifica} selectedId={selectedId} onFocus={onFocus} />
    </AppShellProvider>
  );
}

async function openPanel() {
  fireEvent.click(screen.getByRole("button", { name: /Verifica territoriale/ }));
  await screen.findByLabelText("Particelle da verificare");
}

async function openWizard(name = /Part\.100/) {
  await openPanel();
  fireEvent.click(screen.getByRole("button", { name }));
  await screen.findByLabelText("Scheda di verifica");
}

function goTo(step: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(step) }));
}

beforeEach(() => {
  api.getVerificheRiepilogo.mockResolvedValue(RIEPILOGO);
  api.getVerificheElenco.mockResolvedValue(ELENCO);
  api.getVerificheLayer.mockResolvedValue({ type: "FeatureCollection", features: [], truncated: false, limit: 4000 });
  api.getVerificheOperatori.mockResolvedValue([{ id: 2, nome: "Anna" }, { id: 3, nome: "Bruna" }]);
  api.getVerificaDettaglio.mockResolvedValue(dettaglio());
  api.saveVerifica.mockResolvedValue(stato({ stato: "verificata", version: 1 }));
  api.parcelControlRequest.mockResolvedValue({ id: "c2" });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

function collegata(id: string, particella: string, extra: Partial<VerificaParticellaCollegata> = {}): VerificaParticellaCollegata {
  return {
    particella_id: id,
    riferimento: { ...RIF, particella },
    certezza: "visura",
    soppressa_dal: "2025-11-03",
    documento_id: "doc-1",
    quota: 1,
    superficie_mq: 900,
    superficie_ruolo_mq: 880,
    ...extra,
  };
}

describe("accorpamenti nella verifica territoriale", () => {
  test("il filtro elenca gli accorpamenti con la superficie mancante", async () => {
    render(<Harness user={READER} keys={["catasto.verifiche"]} />);
    await openPanel();
    api.getVerificheElenco.mockResolvedValue({ ...ELENCO, items: [riga("p1", "100", { accorpamento: { assorbite: 8, superficie_mancante_mq: 456.4 } })] });
    fireEvent.click(screen.getByLabelText("Accorpamenti da controllare"));
    fireEvent.click(screen.getByRole("button", { name: "Cerca" }));
    expect(await screen.findByText("Assorbite: 8 · a ruolo mancano 456 m²")).toBeInTheDocument();
    expect(api.getVerificheElenco).toHaveBeenLastCalledWith("tok", expect.objectContaining({ accorpamenti: true }), 1);
  });

  test("la particella grande mostra le assorbite, il confronto e apre le altre schede", async () => {
    api.getVerificaDettaglio.mockResolvedValue(
      dettaglio({
        accorpamento: {
          superficie_attuale_mq: 950,
          superficie_ruolo_mq: null,
          totale_ruolo_mq: 440,
          superficie_mancante_mq: 510,
          da_controllare: true,
          assorbite: [
            collegata("v1", "7", { quota: 0.5 }),
            collegata("v2", "8", { certezza: "probabile", soppressa_dal: null, documento_id: null, superficie_ruolo_mq: null }),
          ],
        },
      }),
    );
    render(<Harness user={READER} keys={["catasto.verifiche"]} />);
    await openWizard();
    const box = screen.getByRole("region", { name: "Particelle assorbite" });
    expect(within(box).getByRole("heading", { name: "Ha assorbito 2 particelle" })).toBeInTheDocument();
    expect(within(box).getByText("950 m²")).toBeInTheDocument();
    expect(within(box).getByText("Totale a ruolo 2025 con le assorbite")).toBeInTheDocument();
    expect(within(box).getByText("nessuna superficie")).toBeInTheDocument();
    expect(within(box).getByText(/A ruolo mancano 510 m².*non una prova di omissione/)).toBeInTheDocument();
    expect(within(box).getByText("a ruolo: 880 m² per il 50%")).toBeInTheDocument();
    expect(within(box).getByText("a ruolo: nessuna superficie")).toBeInTheDocument();
    expect(within(box).getByText("Soppressa dal 03/11/2025")).toBeInTheDocument();
    expect(within(box).getByText("Confermato da visura")).toBeInTheDocument();
    expect(within(box).getByText("Probabile, visura da richiedere")).toBeInTheDocument();
    expect(within(box).getAllByRole("button", { name: /Vedi la visura/ })).toHaveLength(1);

    fireEvent.click(within(box).getByRole("button", { name: "Apri la particella 12/8" }));
    await waitFor(() => expect(api.getVerificaDettaglio).toHaveBeenLastCalledWith("tok", "v2", 2025));
  });

  test("la particella soppressa indica data e destinazione e apre la visura", async () => {
    api.downloadCatastoDocumentBlob.mockRejectedValue(new Error("manca"));
    api.getVerificaDettaglio.mockResolvedValue(dettaglio({ confluita_in: collegata("g1", "1274") }));
    render(<Harness user={READER} keys={["catasto.verifiche"]} />);
    await openWizard();
    const box = screen.getByRole("region", { name: "Particella soppressa" });
    expect(box).toHaveTextContent("Soppressa dal 03/11/2025, confluita nella 12/1274");
    fireEvent.click(within(box).getByRole("button", { name: "Vedi la visura della 12/100" }));
    expect(await screen.findByRole("dialog", { name: "Visura della soppressione 12/100" })).toBeInTheDocument();
    expect(api.downloadCatastoDocumentBlob).toHaveBeenCalledWith("tok", "doc-1");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi il documento" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test.each([
    [{ soppressa_dal: null, quota: 0.78 }, "Soppressa, confluita per il 78% nella 12/1274"],
    [{ certezza: "probabile" as const, soppressa_dal: null, documento_id: null }, "Probabilmente soppressa e confluita nella 12/1274"],
  ])("testo della soppressione %#", async (extra, atteso) => {
    api.getVerificaDettaglio.mockResolvedValue(dettaglio({ confluita_in: collegata("g1", "1274", extra) }));
    render(<Harness user={READER} keys={["catasto.verifiche"]} />);
    await openWizard();
    expect(screen.getByRole("region", { name: "Particella soppressa" })).toHaveTextContent(atteso);
  });

  test("una sola assorbita e superficie coperta: nessun avviso", async () => {
    api.getVerificaDettaglio.mockResolvedValue(
      dettaglio({
        accorpamento: { superficie_attuale_mq: 900, superficie_ruolo_mq: 20, totale_ruolo_mq: 900, superficie_mancante_mq: 0, da_controllare: false, assorbite: [collegata("v1", "7")] },
      }),
    );
    render(<Harness user={READER} keys={["catasto.verifiche"]} />);
    await openWizard();
    expect(screen.getByRole("heading", { name: "Ha assorbito 1 particella" })).toBeInTheDocument();
    expect(screen.queryByText(/A ruolo mancano/)).not.toBeInTheDocument();
  });
});

describe("pannello della verifica territoriale", () => {
  test("senza permesso di lettura il pannello non compare", () => {
    render(<Harness user={READER} keys={[]} />);
    expect(screen.queryByRole("button", { name: /Verifica territoriale/ })).not.toBeInTheDocument();
  });

  test("filtri, contatori, legenda ed elenco", async () => {
    render(<Harness user={READER} keys={["catasto.verifiche"]} />);
    await openPanel();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByText("Pratiche in attesa")).toBeInTheDocument();
    expect(screen.getByText("Pagina 1 di 2 · 30 particelle")).toBeInTheDocument();
    expect(await screen.findByRole("option", { name: "Bruna" })).toBeInTheDocument();

    const filtri = screen.getByRole("form", { name: "Filtri della verifica" });
    fireEvent.change(within(filtri).getByLabelText("Distretto"), { target: { value: "8" } });
    fireEvent.change(within(filtri).getByLabelText("Comune"), { target: { value: "Arborea" } });
    fireEvent.change(within(filtri).getByLabelText("Foglio"), { target: { value: "12" } });
    fireEvent.change(within(filtri).getByLabelText("Particella"), { target: { value: "100" } });
    fireEvent.change(within(filtri).getByLabelText("Annualità"), { target: { value: "2024" } });
    fireEvent.change(within(filtri).getByLabelText("Stato"), { target: { value: "verificata" } });
    fireEvent.change(within(filtri).getByLabelText("Operatore"), { target: { value: "3" } });
    fireEvent.click(within(filtri).getByRole("button", { name: "Cerca" }));
    await waitFor(() =>
      expect(api.getVerificheElenco).toHaveBeenLastCalledWith(
        "tok",
        { distretto: "8", comune: "Arborea", foglio: "12", particella: "100", anno: 2024, stato: "verificata", assegnataria_id: "3", accorpamenti: false },
        1,
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Successive" }));
    await waitFor(() => expect(api.getVerificheElenco).toHaveBeenLastCalledWith("tok", expect.anything(), 2));
    fireEvent.click(screen.getByRole("button", { name: "Precedenti" }));
    await waitFor(() => expect(api.getVerificheElenco).toHaveBeenLastCalledWith("tok", expect.anything(), 1));

    fireEvent.change(screen.getByLabelText("Colore per Verificata"), { target: { value: "#000000" } });
    expect(JSON.parse(window.localStorage.getItem("gaia.catasto.verifica.colori") ?? "{}").verificata).toBe("#000000");
    fireEvent.click(screen.getByLabelText("Mostra i colori della verifica sulla mappa"));
    expect(screen.getByLabelText("Mostra i colori della verifica sulla mappa")).not.toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi la verifica territoriale" }));
    expect(screen.getByRole("button", { name: /Verifica territoriale/ })).toBeInTheDocument();
  });

  test("elenco vuoto, perimetro mancante ed errori", async () => {
    api.getVerificheElenco.mockResolvedValueOnce({ ...ELENCO, items: [], total: 0, perimetro_richiesto: false });
    render(<Harness user={READER} keys={["catasto.verifiche"]} />);
    fireEvent.click(screen.getByRole("button", { name: /Verifica territoriale/ }));
    expect(await screen.findByText(/Scegli un distretto o un comune/)).toBeInTheDocument();

    api.getVerificheElenco.mockResolvedValueOnce({ ...ELENCO, items: [], total: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Cerca" }));
    expect(await screen.findByText("Nessuna particella per questi filtri.")).toBeInTheDocument();

    api.getVerificheRiepilogo.mockRejectedValueOnce(new Error("Servizio non raggiungibile"));
    fireEvent.click(screen.getByRole("button", { name: "Cerca" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Servizio non raggiungibile");

    api.getVerificheRiepilogo.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Cerca" }));
    expect(await screen.findByText("Dati non disponibili")).toBeInTheDocument();
  });

  test("la scheda guidata mostra identificazione e storico senza trasformare l'assenza in omissione", async () => {
    const onFocus = vi.fn();
    render(<Harness user={READER} keys={["catasto.verifiche"]} onFocus={onFocus} />);
    await openWizard();
    expect(screen.getByText("ARBOREA · Fg.12 Part.100")).toBeInTheDocument();
    expect(onFocus).toHaveBeenCalledOnce();
    expect(onFocus.mock.calls[0][0].features[0].geometry.type).toBe("Point");
    expect(screen.getByText(/^1\.?234 m²$/)).toBeInTheDocument();
    expect(screen.getByText("Rossi Maria · RSSMRA")).toBeInTheDocument();
    expect(screen.getByText("Nome mancante · CF mancante")).toBeInTheDocument();
    expect(screen.getByText("Superficie incoerente")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Avanti" }));
    const storico = screen.getByRole("list", { name: "Storico del ruolo per anno" });
    expect(within(storico).getByText("Non trovata: assenza non provata")).toBeInTheDocument();
    expect(within(storico).getByText("Assente (annualità attestata completa)")).toBeInTheDocument();
    expect(within(storico).getByText("Ruolo non disponibile in GAIA")).toBeInTheDocument();
    expect(within(storico).getByText("Abbinamento incerto")).toBeInTheDocument();
    expect(within(storico).getByText("Presente nel ruolo")).toBeInTheDocument();
    expect(screen.getByText(/non è una prova di omissione/)).toBeInTheDocument();
    expect(screen.getByText(/1 righe del ruolo hanno un abbinamento incerto/)).toBeInTheDocument();
    expect(screen.getByText(/identificativo diverso da oggi/)).toBeInTheDocument();
    expect(screen.getAllByText(/Pagamento dell'intero avviso \(non della sola particella\)/)).toHaveLength(2);
    expect(screen.getByText(/non noto/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Indietro" }));
    expect(screen.getByRole("button", { name: /1\. Identificazione/ })).toHaveAttribute("aria-current", "step");
    goTo("4\\. Esito");
    expect(screen.getByText("Puoi consultare la verifica, ma non registrarla.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Apri pratica/ })).not.toBeInTheDocument();
    goTo("3\\. Registrazione");
    expect(screen.getByLabelText("Note")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Torna all'elenco" }));
    expect(screen.getByLabelText("Particelle da verificare")).toBeInTheDocument();
  });

  test("registrazione completa con salvataggio, versioni e particella successiva", async () => {
    render(<Harness user={ADMIN} keys={[]} />);
    await openWizard();
    goTo("3\\. Registrazione");
    fireEvent.change(screen.getByLabelText("Motivo della verifica"), { target: { value: "verifica_avviso" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Controllato l'avviso" } });
    expect(screen.getByLabelText("Operatore")).toHaveValue("admin");
    expect(screen.getByLabelText("Operatore")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Data del controllo"), { target: { value: "2026-12-12" } });
    fireEvent.change(screen.getByLabelText("Entro il"), { target: { value: "2026-12-20" } });
    fireEvent.change(screen.getByLabelText("Prossima attività"), { target: { value: "Chiedere visura" } });
    fireEvent.click(screen.getByLabelText("Visura del 2026"));
    expect(readBozza("p1")?.documento_ids).toEqual(["d1"]);
    goTo("4\\. Esito");
    fireEvent.click(screen.getByRole("radio"));
    const riepiloghi = api.getVerificheRiepilogo.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /Segna come verificata/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("Salvato: Verificata (versione 1).");
    expect(api.saveVerifica).toHaveBeenCalledWith("tok", "p1", {
      expected_version: 0,
      azione: "completa",
      stato: "verificata",
      motivazione: "verifica_avviso",
      note: "Controllato l'avviso",
      anno_riferimento: 2025,
      data_verifica: "2026-12-12",
      prossima_attivita: "Chiedere visura",
      prossima_attivita_entro: "2026-12-20",
      documento_ids: ["d1"],
      pratica_id: "c1",
    });
    expect(readBozza("p1")).toBeNull();
    await waitFor(() => expect(api.getVerificheRiepilogo.mock.calls.length).toBeGreaterThan(riepiloghi));
    expect(screen.getByText("Cronologia delle modifiche")).toBeInTheDocument();

    api.getVerificaDettaglio.mockResolvedValueOnce(dettaglio({ particella_id: "p2", distretto: null, riferimento: { ...RIF, particella: "200" } }));
    fireEvent.click(screen.getByRole("button", { name: "Vai alla particella successiva" }));
    expect(await screen.findByText("ARBOREA · Fg.12 Part.200")).toBeInTheDocument();
    expect(screen.getByText("fuori distretto")).toBeInTheDocument();
    expect(api.getVerificaDettaglio).toHaveBeenLastCalledWith("tok", "p2", 2025);
    goTo("4\\. Esito");
    expect(screen.queryByRole("button", { name: "Vai alla particella successiva" })).not.toBeInTheDocument();
  });

  test("un conflitto conserva le note e il secondo salvataggio usa la versione aggiornata", async () => {
    api.getVerificaDettaglio.mockResolvedValue(dettaglio({ verifica: stato() }));
    render(<Harness user={ADMIN} keys={[]} />);
    await openWizard();
    goTo("3\\. Registrazione");
    expect(screen.getByLabelText("Note")).toHaveValue("Prima nota");
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "La mia nota" } });
    goTo("4\\. Esito");
    api.saveVerifica.mockRejectedValueOnce(
      new ApiError("Verifica modificata", { message: "m", verifica: stato({ version: 4, aggiornata_da: "Bruna" }) }, 409),
    );
    fireEvent.click(screen.getByRole("button", { name: /Metti in lavorazione/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Un altro operatore (Bruna)");
    goTo("3\\. Registrazione");
    expect(screen.getByLabelText("Note")).toHaveValue("La mia nota");
    goTo("4\\. Esito");
    fireEvent.click(screen.getByRole("button", { name: /^Salva/ }));
    await screen.findByText(/Salvato:/);
    expect(api.saveVerifica).toHaveBeenLastCalledWith("tok", "p1", expect.objectContaining({ expected_version: 4, azione: "salva", stato: "in_lavorazione", note: "La mia nota" }));
  });

  test("conflitto senza stato, errori di validazione e apertura della pratica", async () => {
    render(<Harness user={ADMIN} keys={[]} />);
    await openWizard();
    goTo("4\\. Esito");
    api.saveVerifica.mockRejectedValueOnce(new ApiError("Verifica modificata", { message: "m", verifica: null }, 409));
    const loads = api.getVerificaDettaglio.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /Chiedi approfondimento/ }));
    await waitFor(() => expect(api.getVerificaDettaglio.mock.calls.length).toBe(loads + 1));
    expect(screen.getByRole("alert")).toHaveTextContent("Verifica modificata");

    api.saveVerifica.mockRejectedValueOnce(new ApiError("Verifica modificata", { message: "m", verifica: stato({ version: 2, aggiornata_da: null }) }, 409));
    fireEvent.click(screen.getByRole("button", { name: /Metti in lavorazione/ }));
    expect(await screen.findByText(/Un altro operatore \(sconosciuto\)/)).toBeInTheDocument();

    api.saveVerifica.mockRejectedValueOnce("errore");
    fireEvent.click(screen.getByRole("button", { name: /Non verificabile/ }));
    expect(await screen.findByText("Operazione non riuscita")).toBeInTheDocument();

    api.getVerificaDettaglio.mockResolvedValueOnce(dettaglio({ pratiche: [{ id: "c2", stato: "open", version: 1, collegata: false }], pratiche_apribili: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Apri pratica: Ruolo 2024 · P2" }));
    await waitFor(() => expect(screen.getByRole("radio")).toBeChecked());
    expect(api.parcelControlRequest).toHaveBeenCalledWith("tok", "/i2/pratica", expect.objectContaining({ reason: "Apertura istruttoria dalla verifica territoriale" }));

  });

  test("errore di apertura della pratica e particella senza ruolo", async () => {
    api.parcelControlRequest.mockRejectedValueOnce(new Error("Permesso negato"));
    render(<Harness user={ADMIN} keys={[]} />);
    await openWizard();
    goTo("4\\. Esito");
    fireEvent.click(screen.getByRole("button", { name: "Apri pratica: Ruolo 2024 · P2" }));
    expect(await screen.findByText("Permesso negato")).toBeInTheDocument();

    api.getVerificaDettaglio.mockResolvedValueOnce(dettaglio({ pratiche: [], pratiche_apribili: [], eventi: [], documenti: [], intestatari: [], anomalie_aperte: [], righe_ruolo: [], righe_ambigue: 0, superficie_mq: null, nome_distretto: "Distretto 8", riferimento: { ...RIF, comune: null, sezione: "A", subalterno: "3" } }));
    fireEvent.click(screen.getByRole("button", { name: "Torna all'elenco" }));
    fireEvent.click(screen.getByRole("button", { name: /Part\.200/ }));
    expect(await screen.findByText("Distretto 8")).toBeInTheDocument();
    expect(screen.getByText("Nessun intestatario registrato")).toBeInTheDocument();
    expect(screen.getByText("A / 3")).toBeInTheDocument();
    goTo("2\\. Storico");
    expect(screen.queryByText(/abbinamento incerto/)).not.toBeInTheDocument();
    expect(screen.queryByText("Righe del ruolo collegate")).not.toBeInTheDocument();
    goTo("3\\. Registrazione");
    expect(screen.getByText("Nessuna visura per questa particella.")).toBeInTheDocument();
    goTo("4\\. Esito");
    expect(screen.getByText(/Nessuna pratica istruttoria/)).toBeInTheDocument();
    expect(screen.queryByText("Cronologia delle modifiche")).not.toBeInTheDocument();
  });

  test("la bozza sopravvive a un ricaricamento e il clic sulla mappa apre la scheda", async () => {
    const { unmount } = render(<Harness user={ADMIN} keys={[]} />);
    await openWizard();
    goTo("3\\. Registrazione");
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Non perdere" } });
    fireEvent.click(screen.getByLabelText("Visura del 2026"));
    fireEvent.click(screen.getByLabelText("Visura del 2026"));
    unmount();

    render(<Harness user={ADMIN} keys={[]} selectedId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: /Verifica territoriale/ }));
    expect(await screen.findByLabelText("Scheda di verifica")).toBeInTheDocument();
    goTo("3\\. Registrazione");
    expect(screen.getByLabelText("Note")).toHaveValue("Non perdere");
  });

  test("errore di caricamento della scheda", async () => {
    api.getVerificaDettaglio.mockRejectedValueOnce(new Error("Particella non trovata"));
    render(<Harness user={ADMIN} keys={[]} />);
    await openPanel();
    fireEvent.click(screen.getByRole("button", { name: /Part\.100/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Particella non trovata");
    fireEvent.click(screen.getByRole("button", { name: "Torna all'elenco" }));
    api.getVerificaDettaglio.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: /Part\.100/ }));
    expect(await screen.findByText("Operazione non riuscita")).toBeInTheDocument();
  });
});

describe("risposte arrivate dopo la chiusura", () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((ok, ko) => {
      resolve = ok;
      reject = ko;
    });
    return { promise, resolve, reject };
  }

  test("senza sessione il pannello non compare", () => {
    function NoToken() {
      const verifica = useVerificaTerritoriale(null);
      return (
        <AppShellProvider currentUser={ADMIN} grantedSectionKeys={[]}>
          <VerificaSidebar token={null} verifica={{ ...verifica, open: true }} selectedId={null} onFocus={vi.fn()} />
        </AppShellProvider>
      );
    }
    const { container } = render(<NoToken />);
    expect(container).toBeEmptyDOMElement();
    expect(api.getVerificheElenco).not.toHaveBeenCalled();
  });

  test("le risposte tardive non aggiornano un pannello chiuso", async () => {
    const coda = deferred<VerificaRiepilogo>();
    const operatori = deferred<never>();
    api.getVerificheRiepilogo.mockReturnValueOnce(coda.promise);
    api.getVerificheOperatori.mockReturnValueOnce(operatori.promise);
    render(<Harness user={ADMIN} keys={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /Verifica territoriale/ }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi la verifica territoriale" }));
    await act(async () => {
      coda.resolve(RIEPILOGO);
      operatori.reject(new Error("tardi"));
    });

    const errore = deferred<VerificaRiepilogo>();
    const lista = deferred<never>();
    api.getVerificheRiepilogo.mockReturnValueOnce(errore.promise);
    api.getVerificheOperatori.mockReturnValueOnce(lista.promise);
    fireEvent.click(screen.getByRole("button", { name: /Verifica territoriale/ }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi la verifica territoriale" }));
    await act(async () => {
      errore.reject(new Error("tardi"));
      lista.resolve([] as never);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("la scheda chiusa ignora il dettaglio arrivato dopo", async () => {
    const primo = deferred<VerificaDettaglio>();
    const secondo = deferred<VerificaDettaglio>();
    api.getVerificaDettaglio.mockReturnValueOnce(primo.promise).mockReturnValueOnce(secondo.promise);
    render(<Harness user={ADMIN} keys={[]} />);
    await openPanel();
    fireEvent.click(screen.getByRole("button", { name: /Part\.100/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Torna all'elenco" }));
    fireEvent.click(screen.getByRole("button", { name: /Part\.100/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Torna all'elenco" }));
    await act(async () => {
      primo.resolve(dettaglio());
      secondo.reject(new Error("tardi"));
    });
    expect(screen.getByLabelText("Particelle da verificare")).toBeInTheDocument();
  });
});

describe("funzioni della scheda", () => {
  test("bozza iniziale e corpo del salvataggio", () => {
    expect(bozzaDa(null)).toMatchObject({ motivazione: "", documento_ids: [] });
    expect(bozzaDa(stato())).not.toHaveProperty("assegnataria_id");
    const body = buildSalvataggio(bozzaDa(null), "salva", 2024, null);
    expect(body).toMatchObject({ expected_version: 0, stato: "in_lavorazione", note: null, pratica_id: null });
    expect(buildSalvataggio(bozzaDa(null), "approfondimento", 2024, stato()).stato).toBe("attesa_documenti");
  });

  test("archivio di sessione non disponibile", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloccato");
    });
    expect(readBozza("p1")).toBeNull();
    get.mockRestore();
  });
});

type Handler = () => void;

function fakeMap(zoom: number) {
  const handlers: Handler[] = [];
  let currentZoom = zoom;
  return {
    handlers,
    setZoom: (value: number) => {
      currentZoom = value;
    },
    map: {
      on: (_event: string, handler: Handler) => handlers.push(handler),
      getZoom: () => currentZoom,
      getBounds: () => ({ getWest: () => 8.5, getSouth: () => 39.7, getEast: () => 8.6123456, getNorth: () => 39.8 }),
    },
  };
}

describe("layer di avanzamento sulla mappa", () => {
  test("senza mappa il layer non viene chiesto", () => {
    const { result } = renderHook(() => useVerificaTerritoriale("tok"));
    act(() => result.current.setOpen(true));
    expect(result.current.zoomTooLow).toBe(false);
    expect(api.getVerificheLayer).not.toHaveBeenCalled();
  });

  test("riquadro arrotondato", () => {
    expect(mapView(fakeMap(14).map as never)).toEqual({ bbox: "8.5000,39.7000,8.6123,39.8000", zoom: 14 });
  });

  test("carica il layer solo aperto, abbastanza vicino e con i colori scelti", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getVerificheLayer.mockResolvedValue({
      type: "FeatureCollection",
      truncated: true,
      limit: 1,
      features: [{ type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { id: "p1", stato: "da_verificare", registrata: false } }],
    });
    const fake = fakeMap(MIN_LAYER_ZOOM - 1);
    const { result, unmount } = renderHook(() => useVerificaTerritoriale("tok"));
    act(() => result.current.onMapReady(null));
    act(() => result.current.onMapReady(fake.map as never));
    act(() => result.current.setOpen(true));
    expect(result.current.zoomTooLow).toBe(true);
    expect(api.getVerificheLayer).not.toHaveBeenCalled();

    fake.setZoom(MIN_LAYER_ZOOM + 2);
    act(() => fake.handlers.forEach((handler) => handler()));
    act(() => fake.handlers.forEach((handler) => handler()));
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    await waitFor(() => expect(result.current.layers).toHaveLength(1));
    expect(api.getVerificheLayer).toHaveBeenCalledWith("tok", expect.objectContaining({ anno: 2025 }), "8.5000,39.7000,8.6123,39.8000", expect.any(AbortSignal));
    expect(result.current.truncated).toBe(true);
    act(() => result.current.setColor("da_verificare", "#111111"));
    expect(result.current.layers[0].color).toBe("#111111");

    act(() => result.current.setLayerVisible(false));
    expect(result.current.layers).toEqual([]);
    act(() => result.current.setLayerVisible(true));

    api.getVerificheLayer.mockImplementationOnce(
      (_token: string, _filtri: unknown, _bbox: string, signal: AbortSignal) =>
        new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("annullata")))),
    );
    act(() => result.current.refresh());
    act(() => result.current.refresh());
    await waitFor(() => expect(api.getVerificheLayer.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(result.current.layerError).toBeNull();

    api.getVerificheLayer.mockRejectedValueOnce(new Error("Timeout"));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.layerError).toBe("Timeout"));
    api.getVerificheLayer.mockRejectedValueOnce("x");
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.layerError).toBe("Layer non disponibile"));
    unmount();
  });

  test("messaggi sullo stato del layer", async () => {
    const base = { open: true, filtri: { distretto: "", comune: "", foglio: "", particella: "", anno: 2025, stato: "", assegnataria_id: "" }, colors: {}, setColor: vi.fn(), layerVisible: true, setLayerVisible: vi.fn(), setOpen: vi.fn(), setFiltri: vi.fn(), refresh: vi.fn(), revision: 0, layers: [], onMapReady: vi.fn(), layerError: null, zoomTooLow: false, truncated: false };
    const view = (extra: Partial<VerificaTerritoriale>) => (
      <AppShellProvider currentUser={ADMIN} grantedSectionKeys={[]}>
        <VerificaSidebar token="tok" verifica={{ ...base, ...extra } as unknown as VerificaTerritoriale} selectedId={null} onFocus={vi.fn()} />
      </AppShellProvider>
    );
    const { rerender } = render(view({ layerError: "Timeout" }));
    expect(screen.getByText(/Colori sulla mappa non disponibili: Timeout/)).toBeInTheDocument();
    rerender(view({ zoomTooLow: true }));
    expect(screen.getByText(/Avvicina la mappa/)).toBeInTheDocument();
    rerender(view({ truncated: true }));
    expect(screen.getByText(/troppe particelle/)).toBeInTheDocument();
    await screen.findByLabelText("Particelle da verificare");
  });

  test("l'operatore è l'utente collegato, con il nome dell'elenco quando c'è", async () => {
    render(<Harness user={ANNA} keys={["catasto.verifiche", "catasto.verifiche.manage"]} />);
    await openWizard();
    goTo("3\\. Registrazione");
    await waitFor(() => expect(screen.getByLabelText("Operatore")).toHaveValue("Anna"));
    expect(screen.getByText(/chi salva risulta operatore/)).toBeInTheDocument();
  });

  test("senza utente collegato il campo operatore resta vuoto", async () => {
    render(<Harness user={null as unknown as CurrentUser} keys={["catasto.verifiche"]} />);
    await openWizard();
    goTo("3\\. Registrazione");
    expect(screen.getByLabelText("Operatore")).toHaveValue("");
  });

  test("i documenti si aprono in un modale anche in sola lettura", async () => {
    const blob = new Blob(["%PDF"], { type: "application/pdf" });
    api.downloadCatastoDocumentBlob.mockResolvedValue(blob);
    const create = vi.fn(() => "blob:visura");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    render(<Harness user={READER} keys={["catasto.verifiche"]} />);
    await openWizard();
    goTo("3\\. Registrazione");
    expect(screen.getByLabelText("Visura del 2026")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Visualizza Visura del 2026" }));
    const dialog = await screen.findByRole("dialog", { name: "Visura del 2026" });
    expect(await within(dialog).findByTitle("Visura del 2026")).toHaveAttribute("src", "blob:visura");
    expect(within(dialog).getByRole("link", { name: "Scarica" })).toHaveAttribute("download", "Visura del 2026.pdf");
    expect(api.downloadCatastoDocumentBlob).toHaveBeenCalledWith("tok", "d1");
    fireEvent.click(dialog);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(revoke).toHaveBeenCalledWith("blob:visura");

    fireEvent.click(screen.getByRole("button", { name: "Visualizza Visura del 2026" }));
    await screen.findByTitle("Visura del 2026");
    fireEvent.click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    api.downloadCatastoDocumentBlob.mockRejectedValueOnce(new Error("404"));
    fireEvent.click(screen.getByRole("button", { name: "Visualizza Visura del 2026" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Documento non disponibile");
    expect(screen.queryByRole("link", { name: "Scarica" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi il documento" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("una risposta arrivata dopo la chiusura del modale viene ignorata", async () => {
    let resolve: (blob: Blob) => void = () => undefined;
    let reject: (error: Error) => void = () => undefined;
    api.downloadCatastoDocumentBlob
      .mockReturnValueOnce(new Promise<Blob>((ok) => { resolve = ok; }))
      .mockReturnValueOnce(new Promise<Blob>((_, ko) => { reject = ko; }));
    const create = vi.fn(() => "blob:tardi");
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    render(<Harness user={ADMIN} keys={[]} />);
    await openWizard();
    goTo("3\\. Registrazione");
    fireEvent.click(screen.getByRole("button", { name: "Visualizza Visura del 2026" }));
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento del documento…");
    fireEvent.click(screen.getByRole("button", { name: "Chiudi il documento" }));
    await act(async () => resolve(new Blob(["x"])));
    fireEvent.click(screen.getByRole("button", { name: "Visualizza Visura del 2026" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi il documento" }));
    await act(async () => reject(new Error("tardi")));
    expect(create).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

