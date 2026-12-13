import type {
  AvvisoGaia, CalcoloIn, Decimal, ImportiRiga, Istanza, MetodoInteressi, Pratica, PraticaIn, RigaIn, RigaPratica, Tributo,
} from "@/types/ruolo-pratiche";

export const TRIBUTI: Tributo[] = ["648", "668", "985"];
export const ADER_KEY = "ader";

export type ImportoKey = `c${Tributo}` | `s${Tributo}` | "rimborso" | "oneri";
export const IMPORTI: Record<ImportoKey, string> = {
  c648: "Carico 648", c668: "Carico 668", c985: "Carico 985",
  s648: "Sgravio 648", s668: "Sgravio 668", s985: "Sgravio 985",
  rimborso: "Rimborso", oneri: "Oneri",
};
const IMPORTO_KEYS = Object.keys(IMPORTI) as ImportoKey[];

/** One notice of the taxpayer, or the AdE-R row that GAIA does not have (`avviso` is null). */
export type RigaForm = {
  key: string;
  avviso: AvvisoGaia | null;
  inclusa: boolean;
  manuale: boolean;
  importi: Record<ImportoKey, string>;
  motivo: string;
  maggiorazione: boolean;
  interessi: boolean;
  accontoSu: Tributo[];
  dataInizio: string;
  dataFine: string;
  notifica: string;
};

export type Campi = {
  dataCalcolo: string;
  metodo: MetodoInteressi;
  euribor: string;
  accontoImporto: string;
  accontoData: string;
  speseNotifica: string;
  spesePostali: string;
  nRate: string;
  primaRata: string;
  speseRata: string;
  escludiInteressi: boolean;
  note: string;
};

export type Contribuente = { id: string; nome: string; codice: string };

export type PraticaForm = {
  contribuente: Contribuente;
  praticaId: string | null;
  versione: number | null;
  campi: Campi;
  istanza: Record<keyof Istanza, string>;
  righe: RigaForm[];
  /** Saved notices that GAIA no longer gives to this taxpayer: saving would drop them. */
  perduti: string[];
};

const ISTANZA_VUOTA: Record<keyof Istanza, string> = {
  nome: "", codice_fiscale: "", luogo_nascita: "", data_nascita: "", residenza: "", indirizzo: "", telefono: "", email: "", qualita: "", bollettino: "",
};

/** "1.234,56" or "1234.56" to "1234.56"; null when it is not a positive amount with at most `decimals` digits. */
export function toNumber(text: string, decimals = 2): string | null {
  const clean = text.trim();
  const plain = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  return new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`).test(plain) ? plain : null;
}

/** A saved decimal as the operator would type it; zero is an empty field. */
export function toText(value: Decimal | null | undefined): string {
  const number = Number(value ?? 0);
  return number === 0 ? "" : number.toLocaleString("it-IT", { useGrouping: false, minimumFractionDigits: 2 });
}

function testoImporti(importi: Partial<ImportiRiga>): Record<ImportoKey, string> {
  const { carichi = {}, sgravi = {}, rimborso, oneri } = importi;
  return {
    c648: toText(carichi["648"]), c668: toText(carichi["668"]), c985: toText(carichi["985"]),
    s648: toText(sgravi["648"]), s668: toText(sgravi["668"]), s985: toText(sgravi["985"]),
    rimborso: toText(rimborso), oneri: toText(oneri),
  };
}

/** What GAIA has only as a total, and the operator must split. */
export function daRipartire(avviso: AvvisoGaia): string[] {
  return [avviso.carichi === null ? "il carico" : "", avviso.sgravi === null ? "lo sgravio" : ""].filter(Boolean);
}

export function rigaNuova(avviso: AvvisoGaia | null): RigaForm {
  return {
    key: avviso?.avviso_id ?? ADER_KEY,
    avviso,
    inclusa: avviso === null || Number(avviso.residuo) > 0,
    manuale: avviso === null || daRipartire(avviso).length > 0,
    importi: testoImporti({ carichi: avviso?.carichi ?? {}, sgravi: avviso?.sgravi ?? {} }),
    motivo: "",
    maggiorazione: true,
    interessi: true,
    accontoSu: TRIBUTI,
    dataInizio: "",
    dataFine: "",
    notifica: "",
  };
}

function rigaSalvata(avviso: AvvisoGaia | null, riga: RigaPratica): RigaForm {
  const { opzioni } = riga;
  return {
    ...rigaNuova(avviso),
    inclusa: opzioni.selezionata,
    manuale: riga.importi_manuali,
    importi: testoImporti(riga.importi),
    motivo: riga.motivo ?? "",
    maggiorazione: opzioni.applica_maggiorazione,
    interessi: opzioni.interessi,
    accontoSu: opzioni.acconto_su,
    dataInizio: opzioni.data_inizio ?? "",
    dataFine: opzioni.data_fine ?? "",
    notifica: opzioni.notifica ?? "",
  };
}

export function formNuovo(contribuente: Contribuente, avvisi: AvvisoGaia[], oggi: string): PraticaForm {
  return {
    contribuente,
    praticaId: null,
    versione: null,
    campi: {
      dataCalcolo: oggi, metodo: "ufficio_tributi", euribor: "", accontoImporto: "", accontoData: "", speseNotifica: "", spesePostali: "",
      nRate: "", primaRata: "", speseRata: "", escludiInteressi: false, note: "",
    },
    istanza: ISTANZA_VUOTA,
    righe: avvisi.map(rigaNuova),
    perduti: [],
  };
}

export function formDaPratica(pratica: Pratica, avvisi: AvvisoGaia[]): PraticaForm {
  const salvate = new Map(pratica.righe.map((riga) => [riga.avviso_id, riga]));
  const note = new Set<string | null>([null, ...avvisi.map((avviso) => avviso.avviso_id)]);
  const ader = salvate.get(null);
  const righe = avvisi.map((avviso) => {
    const riga = salvate.get(avviso.avviso_id);
    return riga ? rigaSalvata(avviso, riga) : { ...rigaNuova(avviso), inclusa: false };
  });
  const input = pratica.input_json;
  return {
    contribuente: { id: pratica.subject_id, nome: pratica.intestatario ?? "", codice: pratica.codice_fiscale ?? "" },
    praticaId: pratica.id,
    versione: pratica.versione,
    campi: {
      dataCalcolo: input.data_calcolo,
      metodo: input.metodo_interessi,
      euribor: input.euribor_manuale === null ? "" : percentuale(input.euribor_manuale),
      accontoImporto: toText(input.acconto_importo),
      accontoData: input.acconto_data ?? "",
      speseNotifica: toText(input.spese_notifica),
      spesePostali: toText(input.spese_postali),
      nRate: input.n_rate ? String(input.n_rate) : "",
      primaRata: input.data_prima_rata ?? "",
      speseRata: input.spese_rata === null ? "" : toText(input.spese_rata) || "0",
      escludiInteressi: input.escludi_interessi_rate,
      note: pratica.note ?? "",
    },
    istanza: istanzaSalvata(pratica.istanza_json),
    righe: ader ? [...righe, rigaSalvata(null, ader)] : righe,
    perduti: pratica.righe.filter((riga) => !note.has(riga.avviso_id)).map((riga) => riga.numero_avviso ?? riga.ruolo),
  };
}

function istanzaSalvata(istanza: Partial<Istanza> | null): Record<keyof Istanza, string> {
  const valori = Object.entries(istanza ?? {}).map(([campo, valore]) => [campo, valore ?? ""]);
  return { ...ISTANZA_VUOTA, ...Object.fromEntries(valori) };
}

function percentuale(value: Decimal): string {
  return (Number(value) * 100).toLocaleString("it-IT", { maximumFractionDigits: 4 });
}

/** "2,618" (percent, also negative) to the fraction "0.026180"; null when it is not a rate. */
export function toFraction(text: string): string | null {
  const negative = text.trim().startsWith("-");
  const number = toNumber(text.trim().replace(/^-/, ""), 4);
  if (number === null) return null;
  return ((negative ? -1 : 1) * Number(number) / 100).toFixed(6);
}

function nonValido(text: string): boolean {
  return text.trim() !== "" && toNumber(text) === null;
}

function problemaRiga(riga: RigaForm): string | null {
  const nome = riga.avviso ? `Avviso ${riga.avviso.numero}` : "Riga AdE-R";
  const errato = riga.manuale ? IMPORTO_KEYS.find((key) => nonValido(riga.importi[key])) : undefined;
  return errato ? `${nome}: «${IMPORTI[errato]}» non è un importo valido` : null;
}

function problemaCampi(campi: Campi): string | null {
  if (!campi.dataCalcolo) return "Indica la data di calcolo";
  const importi: [string, string][] = [
    ["Acconto", campi.accontoImporto], ["Spese di notifica", campi.speseNotifica], ["Spese postali", campi.spesePostali], ["Spese per rata", campi.speseRata],
  ];
  const errato = importi.find(([, valore]) => nonValido(valore));
  if (errato) return `«${errato[0]}» non è un importo valido`;
  if (campi.euribor.trim() && toFraction(campi.euribor) === null) return "L'Euribor manuale non è una percentuale valida";
  if (campi.accontoImporto.trim() && !campi.accontoData) return "Indica la data dell'acconto";
  return /^\d*$/.test(campi.nRate.trim()) ? null : "Il numero di rate non è valido";
}

/** The first thing to fix before GAIA can calculate, in the operator's words. */
export function problema(form: PraticaForm): string | null {
  const incluse = form.righe.filter((riga) => riga.inclusa);
  if (incluse.length === 0) return "Scegli almeno un avviso";
  return problemaCampi(form.campi) ?? incluse.map(problemaRiga).find((testo) => testo !== null) ?? null;
}

function importo(text: string): string {
  return toNumber(text) ?? "0";
}

function testoONull(text: string): string | null {
  return text.trim() || null;
}

function importiIn(importi: Record<ImportoKey, string>): ImportiRiga {
  const perTributo = (prefisso: "c" | "s") =>
    Object.fromEntries(TRIBUTI.map((tributo) => [tributo, importo(importi[`${prefisso}${tributo}`])]));
  return { carichi: perTributo("c"), sgravi: perTributo("s"), rimborso: importo(importi.rimborso), oneri: importo(importi.oneri) };
}

function rigaIn(riga: RigaForm): RigaIn {
  return {
    avviso_id: riga.avviso?.avviso_id ?? null,
    importi: riga.manuale ? importiIn(riga.importi) : null,
    motivo: riga.manuale ? testoONull(riga.motivo) : null,
    applica_maggiorazione: riga.maggiorazione,
    interessi: riga.interessi,
    acconto_su: riga.accontoSu,
    selezionata: true,
    data_inizio: testoONull(riga.dataInizio),
    data_fine: testoONull(riga.dataFine),
    notifica: testoONull(riga.notifica),
  };
}

/** Only the notices included in the pratica are sent; call it when `problema` is null. */
export function toCalcolo({ campi, righe }: PraticaForm): CalcoloIn {
  return {
    data_calcolo: campi.dataCalcolo,
    metodo_interessi: campi.metodo,
    euribor_manuale: toFraction(campi.euribor),
    acconto_importo: importo(campi.accontoImporto),
    acconto_data: testoONull(campi.accontoData),
    spese_notifica: importo(campi.speseNotifica),
    spese_postali: importo(campi.spesePostali),
    n_rate: Number(campi.nRate),
    data_prima_rata: testoONull(campi.primaRata),
    spese_rata: toNumber(campi.speseRata),
    escludi_interessi_rate: campi.escludiInteressi,
    righe: righe.filter((riga) => riga.inclusa).map(rigaIn),
  };
}

/** The applicant is always sent, even blank: GAIA completes it from the registry when it prints the documents. */
export function toPratica(form: PraticaForm): PraticaIn {
  const istanza = Object.fromEntries(Object.entries(form.istanza).map(([campo, valore]) => [campo, testoONull(valore)])) as Istanza;
  return { subject_id: form.contribuente.id, calcolo: toCalcolo(form), istanza, note: testoONull(form.campi.note) };
}
