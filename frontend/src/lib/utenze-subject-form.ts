import type {
  AnagraficaCompany,
  AnagraficaPerson,
  AnagraficaPersonInput,
  AnagraficaSubjectUpdateInput,
} from "@/types/api";

// Form model of the subject detail card ("Scheda anagrafica"): maps the stored
// person/company record to the editable form values and the edited values back
// to the update payload. Empty form strings are sent as null.

export type SubjectPersonFormDetails = {
  data_nascita: string;
  comune_nascita: string;
  indirizzo: string;
  comune_residenza: string;
  cap: string;
  email: string;
  telefono: string;
  note: string;
  stato_anpr: "" | "deceased";
  data_decesso: string;
  luogo_decesso_comune: string;
};

export type SubjectCompanyFormDetails = {
  codice_fiscale: string;
  sede_legale: string;
  comune_sede: string;
  cap: string;
  email_pec: string;
  telefono: string;
  note: string;
};

export type SubjectCompanyUpdatePayload = NonNullable<AnagraficaSubjectUpdateInput["company"]>;

export function getPersonFormDetails(person: AnagraficaPerson): SubjectPersonFormDetails {
  return {
    data_nascita: person.data_nascita || "",
    comune_nascita: person.comune_nascita || "",
    indirizzo: person.indirizzo || "",
    comune_residenza: person.comune_residenza || "",
    cap: person.cap || "",
    email: person.email || "",
    telefono: person.telefono || "",
    note: person.note || "",
    stato_anpr: person.stato_anpr === "deceased" ? "deceased" : "",
    data_decesso: person.data_decesso || "",
    luogo_decesso_comune: person.luogo_decesso_comune || "",
  };
}

export function getCompanyFormDetails(company: AnagraficaCompany): SubjectCompanyFormDetails {
  return {
    codice_fiscale: company.codice_fiscale || "",
    sede_legale: company.sede_legale || "",
    comune_sede: company.comune_sede || "",
    cap: company.cap || "",
    email_pec: company.email_pec || "",
    telefono: company.telefono || "",
    note: company.note || "",
  };
}

export function buildPersonUpdatePayload(
  cognome: string,
  nome: string,
  codiceFiscale: string,
  details: SubjectPersonFormDetails,
): AnagraficaPersonInput {
  const isDeceased = details.stato_anpr === "deceased";
  return {
    cognome,
    nome,
    codice_fiscale: codiceFiscale,
    data_nascita: details.data_nascita || null,
    comune_nascita: details.comune_nascita || null,
    indirizzo: details.indirizzo || null,
    comune_residenza: details.comune_residenza || null,
    cap: details.cap || null,
    email: details.email || null,
    telefono: details.telefono || null,
    note: details.note || null,
    stato_anpr: isDeceased ? "deceased" : null,
    data_decesso: isDeceased ? details.data_decesso || null : null,
    luogo_decesso_comune: isDeceased ? details.luogo_decesso_comune || null : null,
  };
}

export function buildCompanyUpdatePayload(
  ragioneSociale: string,
  formaGiuridica: string,
  partitaIva: string,
  details: SubjectCompanyFormDetails,
): SubjectCompanyUpdatePayload {
  return {
    ragione_sociale: ragioneSociale,
    forma_giuridica: formaGiuridica || null,
    partita_iva: partitaIva,
    codice_fiscale: details.codice_fiscale || null,
    sede_legale: details.sede_legale || null,
    comune_sede: details.comune_sede || null,
    cap: details.cap || null,
    email_pec: details.email_pec || null,
    telefono: details.telefono || null,
    note: details.note || null,
  };
}
