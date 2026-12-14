/** Mirror of backend/app/modules/ruolo/crea_avviso/schemas.py. Decimals may arrive as strings or numbers. */
export type Decimal = string | number;

export type DraftStatus = "preview" | "draft" | "confirmed" | "discarded";
export type ConflictReason = "same" | "whole_blocks_sub" | "sub_blocks_whole";
export type IndexSource = "utenza" | "distretto";
export type DistrictSource = "utenza" | "catasto" | "ruolo" | "operatore";
export type SurfaceSource = "utenza" | "catasto" | "operatore";
export type ChangeStatus = "da_confermare" | "confermata" | "scartata";
export type ChangeOrigin = "ruolo" | "catasto";

/** The parcel's latest district change: between two ruoli, or from the last ruolo to GAIA (anno_a null). */
export type DistrictChangeRef = {
  distretto_da: string;
  distretto_a: string;
  anno_da: number;
  anno_a: number | null;
  origine: ChangeOrigin;
  stato: ChangeStatus;
};

export type RateIn = { aliquota_0648: string; aliquota_0985: string; costo_0668?: string | null; notes?: string | null };

export type RateOut = {
  anno_tributario: number;
  aliquota_0648: Decimal;
  /** Null for the years whose ruolo does not tell it: an administrator enters it. */
  aliquota_0985: Decimal | null;
  costo_0668: Decimal | null;
  notes: string | null;
  updated_at: string | null;
};

export type DistrictOption = { codice: string; nome: string | null; gruppo: string };
export type CropOption = { nome: string; indice: Decimal };
export type TariffOptions = { distretti: DistrictOption[]; colture: CropOption[] };

export type SubjectOption = {
  subject_id: string;
  subject_type: string;
  codice_fiscale: string | null;
  partita_iva: string | null;
  display_name: string;
  indirizzo: string | null;
  comune: string | null;
  cap: string | null;
};

export type SubjectType = "person" | "company";

export type SubjectCreate = {
  subject_type: SubjectType;
  /** Person without codice fiscale: GAIA assigns a fictitious one (CODFISCASS + 6 digits). */
  codice_provvisorio?: boolean;
  codice_fiscale?: string | null;
  partita_iva?: string | null;
  cognome?: string | null;
  nome?: string | null;
  ragione_sociale?: string | null;
  indirizzo?: string | null;
  comune?: string | null;
  cap?: string | null;
  email?: string | null;
  pec?: string | null;
};

/** Current values of the completion form: an unknown subject gets them from its import row. */
export type SubjectDetail = SubjectCreate & { subject_id: string; type_locked: boolean };

export type SubjectYearIssue = {
  code: "avviso_esistente" | "bozza_esistente" | "avviso_incass_esistente";
  message: string;
  avviso_id?: string | null;
  codice_cnc?: string | null;
  draft_id?: string | null;
};

export type SubjectYearCheck = {
  codice_fiscale: string;
  anno_tributario: number;
  allowed: boolean;
  issues: SubjectYearIssue[];
};

export type ParcelConflict = {
  avviso_id: string;
  codice_cnc: string;
  nominativo: string | null;
  codice_fiscale: string | null;
  foglio: string;
  particella: string;
  subalterno: string | null;
  reason: ConflictReason;
};

export type UtenzaValues = {
  sup_irrigabile_mq: Decimal | null;
  ind_spese_fisse: Decimal | null;
  esente_0648: boolean;
  num_distretto: number | null;
};

export type ParcelOption = {
  cat_particella_id: string;
  comune_nome: string | null;
  codice_catastale: string | null;
  cod_comune_capacitas: number | null;
  sezione_catastale: string | null;
  foglio: string;
  particella: string;
  subalterno: string | null;
  superficie_mq: Decimal | null;
  num_distretto: string | null;
  utenza: UtenzaValues | null;
  distretto: string | null;
  distretto_source: DistrictSource | null;
  /** Ruolo year the district comes from; current district when it has changed; districts to choose from. */
  distretto_anno: number | null;
  distretto_attuale: string | null;
  distretti_ruolo: string[];
  cambio_distretto?: DistrictChangeRef | null;
  /** Index of 0648 and 0985 for the district in the chosen year. */
  indice_distretto: Decimal | null;
  available: boolean;
  conflicts: ParcelConflict[];
};

export type DraftLineIn = {
  cat_particella_id: string;
  distretto?: string | null;
  sup_irrigabile_mq?: string | null;
  coltura?: string | null;
  seconda_coltura?: boolean;
  sup_irrigata_mq?: string | null;
  override_0648?: string | null;
  override_0985?: string | null;
  importo_0668?: string | null;
  motivazione?: string | null;
};

export type DraftIn = { anno_tributario: number; subject_id: string; lines: DraftLineIn[] };

export type DraftLineOut = {
  cat_particella_id: string;
  comune_nome: string;
  codice_catastale: string | null;
  sezione_catastale: string | null;
  foglio: string;
  particella: string;
  subalterno: string | null;
  num_distretto: string | null;
  distretto_source: DistrictSource | null;
  /** Ruolo year the district comes from; current district when it has changed; districts to choose from. */
  distretto_anno: number | null;
  distretto_attuale: string | null;
  distretti_ruolo: string[];
  /** Absent in the drafts saved before the register of district changes. */
  cambio_distretto?: DistrictChangeRef | null;
  superficie_mq: Decimal | null;
  sup_irrigabile_mq: Decimal;
  superficie_source: SurfaceSource;
  indice_spese_fisse: Decimal;
  indice_source: IndexSource;
  imponibile: Decimal;
  esente_0648: boolean;
  calc_0648: Decimal;
  calc_0985: Decimal;
  coltura: string | null;
  seconda_coltura: boolean;
  sup_irrigata_mq: Decimal | null;
  tariffa_0668_ha: Decimal | null;
  calc_0668: Decimal;
  importo_0648: Decimal;
  importo_0985: Decimal;
  importo_0668: Decimal;
  motivazione: string | null;
};

export type PartitaOut = {
  codice_partita: string;
  comune_nome: string;
  comune_codice: string | null;
  importo_0648: Decimal;
  importo_0985: Decimal;
  importo_0668: Decimal;
  lines: DraftLineOut[];
};

export type DraftOut = {
  id: string | null;
  status: DraftStatus;
  anno_tributario: number;
  subject: SubjectOption;
  aliquota_0648: Decimal;
  aliquota_0985: Decimal;
  partite: PartitaOut[];
  totale_0648: Decimal;
  totale_0985: Decimal;
  totale_0668: Decimal;
  totale: Decimal;
  avviso_id?: string | null;
  codice_cnc?: string | null;
  notice_number?: string | null;
  batch_item_id?: string | null;
  document_available?: boolean;
  created_by?: number | null;
  created_at?: string | null;
  confirmed_at?: string | null;
};

export type DraftSummary = {
  id: string;
  status: DraftStatus;
  anno_tributario: number;
  codice_fiscale: string;
  display_name: string;
  totale: Decimal;
  notice_number: string | null;
  avviso_id: string | null;
  created_at: string;
  confirmed_at: string | null;
};

export type DistrictChange = {
  id: string;
  cat_particella_id: string;
  comune: string | null;
  foglio: string;
  particella: string;
  subalterno: string | null;
  distretto_gaia: string | null;
  distretto_da: string;
  distretto_a: string;
  anno_da: number;
  anno_a: number | null;
  origine: ChangeOrigin;
  stato: ChangeStatus;
  motivo: string | null;
  deciso_da: number | null;
  deciso_il: string | null;
};

export type DistrictChangePage = { total: number; items: DistrictChange[] };

export type DistrictChangeGroup = {
  comune: string | null;
  distretto_da: string;
  distretto_a: string;
  stato: ChangeStatus;
  particelle: number;
  dal_anno: number | null;
};

export type DistrictChangeRefresh = { nuove: number; aggiornate: number; rimosse: number; da_confermare: number };

export type DistrictChangeDecision = {
  stato: "confermata" | "scartata";
  motivo: string;
  ids?: string[];
  gruppo?: { comune: string; distretto_da: string; distretto_a: string };
};
