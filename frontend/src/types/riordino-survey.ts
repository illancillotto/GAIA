/** Mirror of backend/app/modules/riordino/schemas/survey.py. */
export type SurveyContactKind = "PF" | "PG";
export type SurveyContactFilter = "all" | "letter_area" | "selected" | "incomplete" | "deceased" | "no_declaration";
export type SurveyDeclarationStatus = "none" | "draft" | "signed";

export interface SurveyDistrict {
  code: string;
  name: string | null;
  parcel_count: number;
}

export interface SurveyLetterArea {
  comune: string;
  fogli: string[];
}

export interface SurveyLetterTable {
  headers: string[];
  rows: string[][];
}

export interface SurveyLetterConfig {
  protocol_number: string;
  protocol_date: string | null;
  subject: string;
  intro: string;
  request: string;
  reception: string;
  table: SurveyLetterTable;
  contacts: string;
  closing: string;
  signatory_title: string;
  signatory: string;
  internal_note: string;
}

export interface SurveyDeclarationConfig {
  plan_reference: string;
  default_place: string;
  privacy_text: string;
  notes: string;
}

export interface SurveySummary {
  id: string;
  title: string;
  district_code: string;
  district_name: string | null;
  contacts_total: number;
  selected_total: number;
  incomplete_total: number;
  letters_sent: number;
  declarations_total: number;
  declarations_signed: number;
  created_at: string;
}

export interface SurveyDetail extends SurveySummary {
  letter_area: SurveyLetterArea[];
  letter_config: SurveyLetterConfig;
  declaration_config: SurveyDeclarationConfig;
  parcels_total: number;
  parcels_without_holder: number;
}

export interface SurveyRefreshResult {
  added: number;
  parcels_added: number;
}

export interface SurveyParcel {
  id: string;
  comune: string;
  sezione: string | null;
  foglio: string;
  particella: string;
  sub: string | null;
  maglia: string | null;
  lotto: string | null;
  riordino_code: string | null;
  area_sqm: number | null;
  in_letter_area: boolean;
}

export interface SurveyContactInput {
  tax_code?: string | null;
  kind?: SurveyContactKind | null;
  last_name?: string | null;
  first_name?: string | null;
  company_name?: string | null;
  birth_date?: string | null;
  birth_place?: string | null;
  address?: string | null;
  city?: string | null;
  cap?: string | null;
  province?: string | null;
  phone?: string | null;
  email?: string | null;
  deceased?: boolean | null;
  notes?: string | null;
}

export interface SurveyContactCreate extends SurveyContactInput {
  source: "puntofisco" | "manuale";
}

export interface SurveyContactRow {
  id: string;
  tax_code: string;
  kind: SurveyContactKind;
  display_name: string;
  last_name: string | null;
  first_name: string | null;
  birth_date: string | null;
  birth_place: string | null;
  address: string | null;
  city: string | null;
  cap: string | null;
  province: string | null;
  phone: string | null;
  email: string | null;
  deceased: boolean;
  source: "catasto" | "puntofisco" | "manuale";
  selected_for_letter: boolean;
  notes: string | null;
  parcels_count: number;
  in_letter_area: boolean;
  address_complete: boolean;
  /** Status of the last letter that was not cancelled; null when there is none. */
  letter_status: string | null;
  declaration_status: SurveyDeclarationStatus;
}

export interface SurveyDeclarationInput {
  parcels_text: string;
  provenance: string;
  possession_over_20_years: boolean;
  authorizes_merge: boolean;
  place: string | null;
  signed_on: string | null;
  official_name: string | null;
}

export interface SurveyDeclaration extends SurveyDeclarationInput {
  id: string;
  contact_id: string;
  has_signed_pdf: boolean;
  signed_filename: string | null;
  updated_at: string;
}

export interface SurveyContactDetail extends SurveyContactRow {
  parcels: SurveyParcel[];
  declaration: SurveyDeclaration | null;
}

export interface SurveyContactPage {
  items: SurveyContactRow[];
  total: number;
}

export interface SurveySelectionResult {
  changed: number;
  selected_total: number;
}

export interface SurveyPuntoFiscoResult {
  fields: SurveyContactInput;
  warnings: string[];
}

export interface SurveyPosteAccount {
  id: number;
  label: string;
  username: string;
}
