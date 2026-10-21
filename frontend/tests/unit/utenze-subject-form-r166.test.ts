import { describe, expect, test } from "vitest";

import {
  buildCompanyUpdatePayload,
  buildPersonUpdatePayload,
  getCompanyFormDetails,
  getPersonFormDetails,
  type SubjectCompanyFormDetails,
  type SubjectPersonFormDetails,
} from "@/lib/utenze-subject-form";
import type { AnagraficaCompany, AnagraficaPerson } from "@/types/api";

const timestamp = "2026-10-21T09:00:00Z";

function person(overrides: Partial<AnagraficaPerson> = {}): AnagraficaPerson {
  return {
    subject_id: "subject-r166", cognome: "Rossi", nome: "Mario", codice_fiscale: "RSSMRA80A01H501U",
    anpr_id: null, stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
    last_anpr_check_at: null, last_c030_check_at: null, data_nascita: null, comune_nascita: null,
    indirizzo: null, comune_residenza: null, cap: null, email: null, telefono: null, note: null,
    created_at: timestamp, updated_at: timestamp, ...overrides,
  };
}

function company(overrides: Partial<AnagraficaCompany> = {}): AnagraficaCompany {
  return {
    subject_id: "subject-r166", ragione_sociale: "Azienda R166", partita_iva: "12345678901",
    codice_fiscale: null, forma_giuridica: null, sede_legale: null, comune_sede: null, cap: null,
    email_pec: null, telefono: null, note: null, created_at: timestamp, updated_at: timestamp, ...overrides,
  };
}

const emptyPersonDetails: SubjectPersonFormDetails = {
  data_nascita: "", comune_nascita: "", indirizzo: "", comune_residenza: "", cap: "", email: "",
  telefono: "", note: "", stato_anpr: "", data_decesso: "", luogo_decesso_comune: "",
};
const filledPersonDetails: SubjectPersonFormDetails = {
  data_nascita: "1980-01-01", comune_nascita: "Roma", indirizzo: "Via A 1", comune_residenza: "Latina",
  cap: "04100", email: "a@example.invalid", telefono: "06123", note: "nota p", stato_anpr: "deceased",
  data_decesso: "2026-01-02", luogo_decesso_comune: "Viterbo",
};
const emptyCompanyDetails: SubjectCompanyFormDetails = {
  codice_fiscale: "", sede_legale: "", comune_sede: "", cap: "", email_pec: "", telefono: "", note: "",
};
const filledCompanyDetails: SubjectCompanyFormDetails = {
  codice_fiscale: "99887766554", sede_legale: "Via S 2", comune_sede: "Viterbo", cap: "01100",
  email_pec: "pec@example.invalid", telefono: "0761", note: "nota c",
};

describe("R166 subject form model: record -> form values", () => {
  test("person null fields become empty strings and non-deceased ANPR states map to empty", () => {
    expect(getPersonFormDetails(person())).toStrictEqual(emptyPersonDetails);
    expect(getPersonFormDetails(person({ stato_anpr: "alive", data_decesso: "2026-01-02" }))).toStrictEqual({
      ...emptyPersonDetails,
      data_decesso: "2026-01-02",
    });
  });

  test("person filled fields are copied and deceased is preserved", () => {
    expect(getPersonFormDetails(person({ ...filledPersonDetails, stato_anpr: "deceased" }))).toStrictEqual(filledPersonDetails);
  });

  test("company null and filled fields", () => {
    expect(getCompanyFormDetails(company())).toStrictEqual(emptyCompanyDetails);
    expect(getCompanyFormDetails(company(filledCompanyDetails))).toStrictEqual(filledCompanyDetails);
  });
});

describe("R166 subject form model: form values -> update payload", () => {
  test("person empty values are sent as null, names are passed through verbatim", () => {
    expect(buildPersonUpdatePayload("Rossi", "", "CF", emptyPersonDetails)).toStrictEqual({
      cognome: "Rossi", nome: "", codice_fiscale: "CF", data_nascita: null, comune_nascita: null,
      indirizzo: null, comune_residenza: null, cap: null, email: null, telefono: null, note: null,
      stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
    });
  });

  test("person deceased sends death data, empty death data as null", () => {
    expect(buildPersonUpdatePayload("Rossi", "Mario", "CF", filledPersonDetails)).toStrictEqual({
      cognome: "Rossi", nome: "Mario", codice_fiscale: "CF", ...filledPersonDetails,
    });
    expect(buildPersonUpdatePayload("Rossi", "Mario", "CF", { ...emptyPersonDetails, stato_anpr: "deceased" })).toMatchObject({
      stato_anpr: "deceased", data_decesso: null, luogo_decesso_comune: null,
    });
  });

  test("person not deceased drops stale death data", () => {
    expect(buildPersonUpdatePayload("Rossi", "Mario", "CF", { ...filledPersonDetails, stato_anpr: "" })).toMatchObject({
      stato_anpr: null, data_decesso: null, luogo_decesso_comune: null,
    });
  });

  test("payload keys keep the original order", () => {
    expect(Object.keys(buildPersonUpdatePayload("a", "b", "c", emptyPersonDetails))).toStrictEqual([
      "cognome", "nome", "codice_fiscale", "data_nascita", "comune_nascita", "indirizzo", "comune_residenza",
      "cap", "email", "telefono", "note", "stato_anpr", "data_decesso", "luogo_decesso_comune",
    ]);
    expect(Object.keys(buildCompanyUpdatePayload("a", "b", "c", emptyCompanyDetails))).toStrictEqual([
      "ragione_sociale", "forma_giuridica", "partita_iva", "codice_fiscale", "sede_legale", "comune_sede",
      "cap", "email_pec", "telefono", "note",
    ]);
  });

  test("company empty and filled values", () => {
    expect(buildCompanyUpdatePayload("Azienda", "", "PIVA", emptyCompanyDetails)).toStrictEqual({
      ragione_sociale: "Azienda", forma_giuridica: null, partita_iva: "PIVA", codice_fiscale: null,
      sede_legale: null, comune_sede: null, cap: null, email_pec: null, telefono: null, note: null,
    });
    expect(buildCompanyUpdatePayload("Azienda", "SRL", "PIVA", filledCompanyDetails)).toStrictEqual({
      ragione_sociale: "Azienda", forma_giuridica: "SRL", partita_iva: "PIVA", ...filledCompanyDetails,
    });
  });
});
