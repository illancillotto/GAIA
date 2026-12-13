import { describe, expect, it } from "vitest";

import { daRipartire, formDaPratica, formNuovo, problema, rigaNuova, toCalcolo, toFraction, toNumber, toPratica, toText, type PraticaForm } from "@/components/ruolo/pratiche/form";
import { leggiEuribor, leggiParametri, leggiPratiche } from "@/components/ruolo/pratiche/legacy-files";
import type { AvvisoGaia, Pratica, RigaPratica } from "@/types/ruolo-pratiche";

const AVVISO: AvvisoGaia = {
  avviso_id: "a1", numero: "020220000000017", subject_id: "s1", ruolo: "2022", tipo: "ruolo", data_scadenza: "2023-06-30", carico: "150.00", sgravio: "0",
  riscosso: "0", rateizzato: "0", annullato: "0", residuo: "150.00", rimborso_presente: false, carichi: { "648": "120.00", "985": "30.00" }, sgravi: {},
};
const PAGATO: AvvisoGaia = { ...AVVISO, avviso_id: "a2", numero: "020210000000019", ruolo: "2021", residuo: "0" };
const ACCORPATO: AvvisoGaia = { ...AVVISO, avviso_id: "a3", numero: "025250000000011", ruolo: "2525", tipo: "bollettino", carichi: null, sgravi: null };
const CONTRIBUENTE = { id: "s1", nome: "Prova Persona", codice: "RSSMRA80A01H501U" };

const form = (campi: Partial<PraticaForm["campi"]> = {}, righe = [AVVISO, PAGATO].map(rigaNuova)): PraticaForm => {
  const base = formNuovo(CONTRIBUENTE, [], "2026-12-11");
  return { ...base, righe, campi: { ...base.campi, ...campi } };
};

describe("amounts typed by the operator", () => {
  it("accepts Italian and plain decimals and refuses anything ambiguous", () => {
    expect(["1.234,56", "1234.5", " 10 "].map((text) => toNumber(text))).toEqual(["1234.56", "1234.5", "10"]);
    expect(["1.234", "-5", "abc", "", "1,234"].map((text) => toNumber(text))).toEqual([null, null, null, null, null]);
  });

  it("reads percentages as fractions, also negative", () => {
    expect([toFraction("2,618"), toFraction("-0,393"), toFraction("x")]).toEqual(["0.026180", "-0.003930", null]);
  });

  it("shows zero and missing values as empty fields", () => {
    expect([toText("1234.5"), toText("0.00"), toText(null)]).toEqual(["1234,50", "", ""]);
  });
});

describe("new pratica", () => {
  it("includes the notices still to pay and asks to split the totals GAIA cannot", () => {
    const { righe } = formNuovo(CONTRIBUENTE, [AVVISO, PAGATO, ACCORPATO], "2026-12-11");
    expect(righe.map((riga) => [riga.inclusa, riga.manuale])).toEqual([[true, false], [false, false], [true, true]]);
    expect(daRipartire(ACCORPATO)).toEqual(["il carico", "lo sgravio"]);
  });

  it("sends only the included notices, leaving the amounts to GAIA", () => {
    const calcolo = toCalcolo(form({ nRate: "2", euribor: "2,5", speseRata: "0" }));
    expect(calcolo.righe).toHaveLength(1);
    expect(calcolo.righe[0]).toMatchObject({ avviso_id: "a1", importi: null, motivo: null, selezionata: true, data_inizio: null, notifica: null });
    expect(calcolo).toMatchObject({ n_rate: 2, euribor_manuale: "0.025000", spese_rata: "0", acconto_importo: "0", acconto_data: null });
    expect(toCalcolo(form())).toMatchObject({ n_rate: 0, euribor_manuale: null, spese_rata: null });
  });

  it("sends the amounts and the reason of a corrected row and of the AdE-R row", () => {
    const corretta = { ...rigaNuova(AVVISO), manuale: true, motivo: " errore " };
    const ader = rigaNuova(null);
    const righe = toCalcolo(form({}, [corretta, { ...ader, importi: { ...ader.importi, oneri: "12,5" } }])).righe;
    expect(righe[0]).toMatchObject({ motivo: "errore", importi: { carichi: { "648": "120.00", "668": "0", "985": "30.00" }, oneri: "0" } });
    expect(righe[1]).toMatchObject({ avviso_id: null, importi: { oneri: "12.5" } });
  });

  it("always sends the applicant so that GAIA completes it from the registry", () => {
    expect(toPratica(form()).istanza).toMatchObject({ nome: null, telefono: null });
    const compilata = { ...form({ note: "nota" }), istanza: { ...form().istanza, telefono: " 0783 " } };
    expect(toPratica(compilata)).toMatchObject({ subject_id: "s1", note: "nota", istanza: { nome: null, telefono: "0783" } });
  });
});

describe("what blocks the calculation", () => {
  it.each([
    [form({}, []), "Scegli almeno un avviso"],
    [form({ dataCalcolo: "" }), "Indica la data di calcolo"],
    [form({ speseNotifica: "x" }), "«Spese di notifica» non è un importo valido"],
    [form({ euribor: "x" }), "L'Euribor manuale non è una percentuale valida"],
    [form({ accontoImporto: "10" }), "Indica la data dell'acconto"],
    [form({ nRate: "due" }), "Il numero di rate non è valido"],
    [form({}, [{ ...rigaNuova(ACCORPATO), importi: { ...rigaNuova(ACCORPATO).importi, c648: "x" } }]), "Avviso 025250000000011: «Carico 648» non è un importo valido"],
    [form({}, [{ ...rigaNuova(null), importi: { ...rigaNuova(null).importi, oneri: "x" } }]), "Riga AdE-R: «Oneri» non è un importo valido"],
    [form({ accontoImporto: "10", accontoData: "2026-01-01" }), null],
  ])("case %#", (value, atteso) => expect(problema(value)).toBe(atteso));
});

const RIGA: RigaPratica = {
  avviso_id: "a1", numero_avviso: AVVISO.numero, ruolo: "2022", tipo: "ruolo", importi_manuali: true, motivo: "errore",
  importi: { carichi: { "648": "100.00" }, sgravi: {}, rimborso: "0", oneri: "0" },
  opzioni: { applica_maggiorazione: false, interessi: false, acconto_su: ["648"], selezionata: true, data_inizio: "2024-01-01", data_fine: "2025-01-01", notifica: "PEC" },
};
const VUOTE = { applica_maggiorazione: true, interessi: true, acconto_su: [], selezionata: true, data_inizio: null, data_fine: null };
const PRATICA = {
  id: "p1", subject_id: "s1", intestatario: "Prova Persona", codice_fiscale: CONTRIBUENTE.codice, versione: 3, note: "nota",
  righe: [RIGA, { ...RIGA, avviso_id: null, numero_avviso: null, tipo: "ader", motivo: null, opzioni: VUOTE }, { ...RIGA, avviso_id: "perso" }, { ...RIGA, avviso_id: "perso2", numero_avviso: null }],
  istanza_json: { telefono: "0783", email: null },
  input_json: {
    data_calcolo: "2026-10-28", metodo_interessi: "regole_gaia", euribor_manuale: "0.02618", acconto_importo: "20.00", acconto_data: "2026-01-01",
    spese_notifica: "5", spese_postali: "0", n_rate: 2, data_prima_rata: "2026-11-30", spese_rata: "0", escludi_interessi_rate: true,
  },
} as unknown as Pratica;

describe("saved pratica", () => {
  it("comes back as it was typed, with the notices GAIA no longer gives listed apart", () => {
    const aperta = formDaPratica(PRATICA, [AVVISO, PAGATO]);
    expect(aperta).toMatchObject({ praticaId: "p1", versione: 3, perduti: [AVVISO.numero, "2022"] });
    expect(aperta.campi).toMatchObject({ euribor: "2,618", accontoImporto: "20,00", speseRata: "0", nRate: "2", escludiInteressi: true, metodo: "regole_gaia" });
    expect(aperta.istanza).toMatchObject({ telefono: "0783", email: "" });
    expect(aperta.righe.map((riga) => [riga.key, riga.inclusa])).toEqual([["a1", true], ["a2", false], ["ader", true]]);
    const calcolo = toCalcolo(aperta);
    expect(calcolo.righe[0]).toMatchObject({ importi: { carichi: { "648": "100.00", "668": "0" } }, motivo: "errore", applica_maggiorazione: false, acconto_su: ["648"], data_inizio: "2024-01-01", notifica: "PEC" });
    expect(calcolo).toMatchObject({ euribor_manuale: "0.026180", spese_rata: "0", n_rate: 2 });
  });

  it("handles everything left empty", () => {
    const vuota = {
      ...PRATICA, intestatario: null, codice_fiscale: null, note: null, istanza_json: null, righe: [{ ...RIGA, opzioni: VUOTE }],
      input_json: { ...PRATICA.input_json, euribor_manuale: null, acconto_data: null, n_rate: 0, data_prima_rata: null, spese_rata: null },
    };
    const aperta = formDaPratica(vuota, [AVVISO]);
    expect(aperta.contribuente).toEqual({ id: "s1", nome: "", codice: "" });
    expect(aperta.campi).toMatchObject({ euribor: "", accontoData: "", nRate: "", primaRata: "", speseRata: "", note: "" });
    expect(formDaPratica({ ...vuota, input_json: { ...vuota.input_json, spese_rata: "2.5" } }, []).campi.speseRata).toBe("2,50");
    expect(aperta.perduti).toEqual([]);
  });
});

describe("files of the office app", () => {
  const file = (nome: string, testo: string) => Object.assign(new File([testo], nome), { text: () => Promise.resolve(testo) });

  it("reads parameters, the Euribor script and the pratiche", async () => {
    expect(await leggiParametri(file("parametri.json", "{\"config\":{\"base\":360}}"))).toEqual({ base: 360 });
    expect(await leggiEuribor(file("euribor_3m.js", "window.EURIBOR_3M = {\"serie\":[{\"date\":\"2026-01-01\"}]};"))).toHaveLength(1);
    expect(await leggiPratiche([file("pratica_1.json", "{\"id\":\"1\",\"cf\":\"X\",\"pratica\":{}}")])).toHaveLength(1);
  });

  it("names the file that is not the expected one", async () => {
    await expect(leggiParametri(file("a.json", "{}"))).rejects.toThrow("a.json: non è il file dei parametri");
    await expect(leggiEuribor(file("b.js", "{}"))).rejects.toThrow("b.js: non è la serie");
    await expect(leggiPratiche([file("Pratica_unica.json", "{\"gruppo\":{}}")])).rejects.toThrow("Pratica_unica.json: non è una pratica singola");
    await expect(leggiParametri(file("c.json", "niente"))).rejects.toThrow("c.json: il contenuto non è leggibile");
  });
});
