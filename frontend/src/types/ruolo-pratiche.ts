/** Mirror of the schemas in backend/app/modules/ruolo/pratiche. Decimals may arrive as strings or numbers. */
export type Decimal = string | number;

export type Tributo = "648" | "668" | "985";
export type PerTributo = Partial<Record<Tributo, Decimal>>;
export type TipoRiga = "ruolo" | "ader" | "bollettino";
export type MetodoInteressi = "ufficio_tributi" | "regole_gaia";
export type StatoPratica = "bozza" | "confermata" | "annullata";
export type TipoDocumento = "istanza" | "ricevuta" | "riepilogo";

export type AvvisoGaia = {
  avviso_id: string;
  numero: string;
  subject_id: string | null;
  ruolo: string;
  tipo: TipoRiga;
  data_scadenza: string | null;
  carico: Decimal;
  sgravio: Decimal;
  riscosso: Decimal;
  rateizzato: Decimal;
  annullato: Decimal;
  residuo: Decimal;
  rimborso_presente: boolean;
  carichi: PerTributo | null;
  sgravi: PerTributo | null;
};

export type ImportiRiga = { carichi: PerTributo; sgravi: PerTributo; rimborso: Decimal; oneri: Decimal };

export type OpzioniRiga = {
  applica_maggiorazione: boolean;
  interessi: boolean;
  acconto_su: Tributo[];
  selezionata: boolean;
  data_inizio: string | null;
  data_fine: string | null;
  notifica?: string | null;
};

export type RigaIn = OpzioniRiga & { avviso_id: string | null; importi: ImportiRiga | null; motivo: string | null };

export type OpzioniCalcolo = {
  data_calcolo: string;
  metodo_interessi: MetodoInteressi;
  euribor_manuale: Decimal | null;
  acconto_importo: Decimal;
  acconto_data: string | null;
  spese_notifica: Decimal;
  spese_postali: Decimal;
  n_rate: number;
  data_prima_rata: string | null;
  spese_rata: Decimal | null;
  escludi_interessi_rate: boolean;
};

export type CalcoloIn = OpzioniCalcolo & { righe: RigaIn[] };

export type Istanza = {
  nome: string | null;
  codice_fiscale: string | null;
  luogo_nascita: string | null;
  data_nascita: string | null;
  residenza: string | null;
  indirizzo: string | null;
  telefono: string | null;
  email: string | null;
  qualita: string | null;
  bollettino: string | null;
};

export type PraticaIn = { subject_id: string; calcolo: CalcoloIn; istanza: Istanza; note: string | null };

export type RigaRisultato = {
  ruolo: string;
  tipo: TipoRiga;
  tasso: Decimal;
  inizio: string | null;
  fine: string;
  residui: Record<Tributo, Decimal>;
  maggiorazione: Decimal;
  interessi: Decimal;
  totale: Decimal;
};

export type RataPiano = {
  numero: number;
  scadenza: string | null;
  capitale: Decimal;
  interessi: Decimal;
  spese: Decimal;
  rata: Decimal;
  residuo: Decimal;
};

export type Risultato = {
  euribor_calcolo: { valore: Decimal; data: string; fonte: string } | null;
  righe: RigaRisultato[];
  bollettino: { codice: string; voce: string; importo: Decimal }[];
  totale: Decimal;
  rateizzazione: {
    max_rate: number;
    n_rate: number;
    tasso: Decimal | null;
    rata_con_spese: Decimal;
    totale: Decimal;
    piano: RataPiano[];
  };
  avvisi: string[];
};

/** What the registry of the old app keeps of a calculation: totals only. */
export type RisultatoRegistro = { totale: Decimal; n_rate: number; rata: Decimal | null; bollettino: Record<string, Decimal> | null };

export type CalcoloOut = { parametri_id: string; valido_dal: string; risultato: Risultato };

export type PraticaSintesi = {
  id: string;
  subject_id: string;
  codice_fiscale: string | null;
  intestatario: string | null;
  stato: StatoPratica;
  origine: "gaia" | "registro_app";
  data_calcolo: string;
  metodo_interessi: MetodoInteressi;
  totale: Decimal;
  n_rate: number;
  totale_rateizzato: Decimal | null;
  versione: number;
  updated_at: string;
};

export type RigaPratica = {
  avviso_id: string | null;
  numero_avviso: string | null;
  ruolo: string;
  tipo: TipoRiga;
  opzioni: OpzioniRiga;
  importi: ImportiRiga;
  importi_manuali: boolean;
  motivo: string | null;
};

export type Pratica = PraticaSintesi & {
  righe: RigaPratica[];
  input_json: OpzioniCalcolo;
  istanza_json: Partial<Istanza> | null;
  risultato_json: Risultato | RisultatoRegistro;
  note: string | null;
  motivo_annullamento: string | null;
};

export type EventoPratica = { tipo: string; versione: number; created_at: string };

export type ParametriVigenti = {
  versione: {
    valido_dal: string;
    note: string | null;
    config: {
      spread_pre: Decimal;
      spread_post: Decimal;
      primo_ruolo_ridotto: number;
      spread_rate: Decimal;
      spese_rata: Decimal;
      ruoli: { ruolo: string; scadenza: string | null; maggiorazione: Decimal; interessi: boolean }[];
    };
  };
  tassi_regole_gaia: Record<string, Decimal | null>;
};

export type PuntoEuribor = { data: string; valore: Decimal; fonte: string | null };
export type EsitoEuribor = { inseriti: number; aggiornati: number; invariati: number; scartati: number };

export type EsitoImport = "importata" | "gia_presente" | "doppione" | "soggetto_mancante" | "soggetto_ambiguo";
export type DifferenzaRiga = { ruolo: string; avviso: string | null; motivo: string };
export type EsitoRegistro = {
  prova: boolean;
  pratiche: { legacy_id: string; esito: EsitoImport; totale: Decimal; totale_ricalcolato: Decimal | null; differenze: DifferenzaRiga[] }[];
};
