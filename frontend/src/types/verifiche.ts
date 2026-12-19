/** Verifica territoriale delle particelle: contratto con `/catasto/verifiche`. */

export type VerificaStatoKey =
  | "da_verificare"
  | "in_lavorazione"
  | "verificata"
  | "attesa_documenti"
  | "non_verificabile";

export type VerificaMotivazione =
  | "non_rilevata_ruolo"
  | "intestatario_da_verificare"
  | "possibile_errore_catastale"
  | "possibile_mancato_assoggettamento"
  | "verifica_avviso"
  | "verifica_pagamento"
  | "necessaria_visura"
  | "altra_anomalia";

export type VerificaAzione = "salva" | "in_lavorazione" | "approfondimento" | "completa" | "non_verificabile";

/** Esito di un'annualità: l'assenza di righe non è mai una prova di omissione. */
export type VerificaEsitoAnno = "presente" | "assente_attestata" | "non_disponibile" | "non_verificabile" | "ambiguo";

export interface VerificaFiltri {
  distretto: string;
  comune: string;
  foglio: string;
  particella: string;
  anno: number;
  stato: VerificaStatoKey | "";
  assegnataria_id: string;
  /** Solo particelle che ne hanno assorbite altre e iscritte a ruolo solo in parte. */
  accorpamenti: boolean;
}

export interface VerificaRiferimento {
  comune: string | null;
  codice_catastale: string | null;
  sezione: string | null;
  foglio: string;
  particella: string;
  subalterno: string | null;
}

export interface VerificaRiga {
  particella_id: string;
  riferimento: VerificaRiferimento;
  distretto: string | null;
  stato: VerificaStatoKey;
  registrata: boolean;
  motivazione: VerificaMotivazione | null;
  assegnataria_id: number | null;
  assegnataria: string | null;
  aggiornata_il: string | null;
  version: number;
  /** Presente solo con il filtro degli accorpamenti. */
  accorpamento: { assorbite: number; superficie_mancante_mq: number } | null;
}

export interface VerificaElenco {
  items: VerificaRiga[];
  total: number;
  page: number;
  page_size: number;
  perimetro_richiesto: boolean;
}

export interface VerificaRiepilogo {
  totale: number;
  da_verificare: number;
  in_lavorazione: number;
  verificata: number;
  attesa_documenti: number;
  non_verificabile: number;
  pratiche_in_attesa: number;
  avanzamento_pct: number;
  perimetro_richiesto: boolean;
}

export interface VerificaLayerData {
  type: "FeatureCollection";
  features: Array<GeoJSON.Feature<GeoJSON.Geometry, { id: string; stato: VerificaStatoKey; registrata: boolean }>>;
  truncated: boolean;
  limit: number;
}

export interface VerificaOperatore {
  id: number;
  nome: string;
}

export interface VerificaStato {
  id: string;
  particella_id: string;
  stato: VerificaStatoKey;
  motivazione: VerificaMotivazione | null;
  note: string | null;
  anno_riferimento: number;
  assegnataria_id: number | null;
  assegnataria: string | null;
  data_verifica: string | null;
  prossima_attivita: string | null;
  prossima_attivita_entro: string | null;
  documento_ids: string[];
  pratica_id: string | null;
  version: number;
  aperta_da: string | null;
  aperta_il: string | null;
  aggiornata_da: string | null;
  aggiornata_il: string | null;
}

export interface VerificaEvento {
  version: number;
  azione: string;
  autore: string | null;
  creato_il: string | null;
  modifiche: Record<string, [unknown, unknown]>;
}

export interface VerificaAnno {
  anno: number;
  esito: VerificaEsitoAnno;
  spiegazione: string;
}

export interface VerificaRigaRuolo {
  anno: number;
  riga_id: string;
  avviso_id: string;
  codice_cnc: string | null;
  contribuente: string | null;
  codice_fiscale: string | null;
  codice_partita: string | null;
  riferimento_fonte: string;
  riferimento_diverso: boolean;
  abbinamento: string | null;
  importo_manutenzione: number | null;
  importo_irrigazione: number | null;
  importo_istituzionale: number | null;
  stato_pagamento_avviso: string | null;
  saldo_avviso: number | null;
}

/** «visura»: soppressione provata; «probabile»: la mostrano solo le mappe. */
export type VerificaCertezza = "visura" | "probabile";

export interface VerificaParticellaCollegata {
  particella_id: string;
  riferimento: VerificaRiferimento;
  certezza: VerificaCertezza;
  soppressa_dal: string | null;
  documento_id: string | null;
  /** Parte della vecchia particella finita nell'altra: 1 quando è intera. */
  quota: number;
  superficie_mq: number;
  superficie_ruolo_mq: number | null;
}

export interface VerificaAccorpamentoData {
  superficie_attuale_mq: number;
  superficie_ruolo_mq: number | null;
  totale_ruolo_mq: number;
  superficie_mancante_mq: number;
  da_controllare: boolean;
  assorbite: VerificaParticellaCollegata[];
}

export interface VerificaDettaglio {
  particella_id: string;
  riferimento: VerificaRiferimento;
  distretto: string | null;
  nome_distretto: string | null;
  superficie_mq: number | null;
  stato_catastale: string;
  intestatari: Array<{ nome: string | null; codice_fiscale: string | null; anno: number }>;
  utenze: number;
  anomalie_aperte: string[];
  anno: number;
  presenza_anno: VerificaEsitoAnno;
  storico: VerificaAnno[];
  righe_ruolo: VerificaRigaRuolo[];
  righe_ambigue: number;
  documenti: Array<{ id: string; creato_il: string | null; descrizione: string }>;
  pratiche: Array<{ id: string; stato: string; version: number; collegata: boolean }>;
  pratiche_apribili: Array<{ indice_id: string; etichetta: string }>;
  geometria: GeoJSON.Geometry | null;
  accorpamento: VerificaAccorpamentoData | null;
  confluita_in: VerificaParticellaCollegata | null;
  verifica: VerificaStato | null;
  eventi: VerificaEvento[];
}

export interface VerificaBozza {
  motivazione: VerificaMotivazione | "";
  note: string;
  data_verifica: string;
  prossima_attivita: string;
  prossima_attivita_entro: string;
  documento_ids: string[];
  pratica_id: string;
}

export interface VerificaSalvataggio {
  expected_version: number;
  azione: VerificaAzione;
  stato: VerificaStatoKey;
  motivazione: VerificaMotivazione | null;
  note: string | null;
  anno_riferimento: number;
  data_verifica: string | null;
  prossima_attivita: string | null;
  prossima_attivita_entro: string | null;
  documento_ids: string[];
  pratica_id: string | null;
}
