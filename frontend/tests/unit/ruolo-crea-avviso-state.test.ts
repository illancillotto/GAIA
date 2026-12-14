import { describe, expect, it } from "vitest";

import { isProvisionalCode, subjectPayload } from "@/components/ruolo/crea-avviso/new-subject-form";
import { parcelSearchPath } from "@/components/ruolo/crea-avviso/parcels-step";
import { subjectCode } from "@/components/ruolo/crea-avviso/subject-step";
import { documentName } from "@/components/ruolo/crea-avviso/summary-step";
import { conflictSubjectId, decimal, errorMessage, euro, toDecimalInput } from "@/components/ruolo/crea-avviso/shared";
import {
  changeNote, districtNote, initialState, lineFromDraft, lineFromParcel, lineIssue, parcelLabel, toDraftIn, toSurfaceInput, wizardReducer, type WizardState,
} from "@/components/ruolo/crea-avviso/state";
import { blockingIssues } from "@/components/ruolo/crea-avviso/use-wizard-data";
import { visibleStep } from "@/components/ruolo/crea-avviso/workspace";
import { parseYear } from "@/components/ruolo/crea-avviso/year-step";
import { ApiError } from "@/lib/api";
import type { DraftLineOut, DraftOut, ParcelOption, SubjectOption } from "@/types/ruolo-crea-avviso";

const SUBJECT: SubjectOption = { subject_id: "s1", subject_type: "person", codice_fiscale: "RSSMRA80A01H501U", partita_iva: null, display_name: "Rossi Mario", indirizzo: null, comune: null, cap: null };
const PARCEL: ParcelOption = {
  cat_particella_id: "p1", comune_nome: "Arborea", codice_catastale: "A357", cod_comune_capacitas: 1, sezione_catastale: null, foglio: "5", particella: "10", subalterno: null,
  superficie_mq: "1000", num_distretto: "8", utenza: { sup_irrigabile_mq: "900", ind_spese_fisse: "1", esente_0648: false, num_distretto: 8 }, distretto: "8", distretto_source: "utenza", distretto_anno: null, distretto_attuale: null, distretti_ruolo: [], indice_distretto: "0.6", available: true, conflicts: [],
};
const LINE_OUT: DraftLineOut = {
  cat_particella_id: "p2", comune_nome: "Arborea", codice_catastale: null, sezione_catastale: null, foglio: "5", particella: "11", subalterno: "2", num_distretto: "08", distretto_source: "operatore", distretto_anno: 2022, distretto_attuale: null, distretti_ruolo: ["08", "19"],
  superficie_mq: 500, sup_irrigabile_mq: 500, superficie_source: "operatore", indice_spese_fisse: 1.2, indice_source: "distretto", imponibile: 600, esente_0648: false,
  calc_0648: "1.83", calc_0985: "1.30", coltura: "MAIS", seconda_coltura: true, sup_irrigata_mq: "200", tariffa_0668_ha: "46.08", calc_0668: "0.92", importo_0648: "2.00", importo_0985: "1.30", importo_0668: "5", motivazione: "accordo",
};
const DRAFT: DraftOut = {
  id: "d1", status: "draft", anno_tributario: 2024, subject: SUBJECT, aliquota_0648: "0.003", aliquota_0985: "0.002",
  partite: [{ codice_partita: "P1", comune_nome: "Arborea", comune_codice: null, importo_0648: 2, importo_0985: 1.3, importo_0668: 5, lines: [LINE_OUT] }],
  totale_0648: 2, totale_0985: 1.3, totale_0668: 5, totale: 8.3,
};

describe("formatting helpers", () => {
  it("formats amounts and reads errors", () => {
    expect(euro(null)).toBe("—");
    expect(euro("1234.5")).toContain("1.234,50");
    expect(decimal(undefined)).toBe("—");
    expect(decimal(0.0030421, 6)).toBe("0,003042");
    expect(errorMessage(new Error("x"))).toBe("x");
    expect(errorMessage("boom")).toBe("Operazione non riuscita");
    expect(toDecimalInput(" 0,6 ")).toBe("0.6");
    expect(toDecimalInput("  ")).toBeNull();
  });

  it("finds the conflicting subject only in a 409", () => {
    expect(conflictSubjectId(new Error("x"))).toBeNull();
    expect(conflictSubjectId(new ApiError("x", { detail: { subject_id: "a" } }, 422))).toBeNull();
    expect(conflictSubjectId(new ApiError("x", { message: "x", detail: { subject_id: "a" } }, 409))).toBe("a");
    expect(conflictSubjectId(new ApiError("x", { subject_id: "b" }, 409))).toBe("b");
    expect(conflictSubjectId(new ApiError("x", { detail: null, subject_id: 3 }, 409))).toBeNull();
    expect(conflictSubjectId(new ApiError("x", undefined, 409))).toBeNull();
  });

  it("validates years and builds paths and payloads", () => {
    expect(parseYear("2024")).toBe(2024);
    expect(parseYear("1980")).toBeNull();
    expect(parseYear("20x4")).toBeNull();
    const form = new FormData();
    form.set("comune", " Arborea ");
    form.set("foglio", "5");
    expect(parcelSearchPath(2024, form)).toBe("/particelle?anno=2024&comune=Arborea&foglio=5");
    const subject = new FormData();
    subject.set("ragione_sociale", "Acme");
    subject.set("partita_iva", "01234567890");
    subject.set("email", " ");
    expect(subjectPayload("company", subject)).toEqual({ subject_type: "company", ragione_sociale: "Acme", partita_iva: "01234567890" });
  });

  it("asks for a fictitious codice fiscale only for a person", () => {
    const person = new FormData();
    person.set("cognome", "Mura");
    person.set("nome", "Luigi");
    person.set("codice_fiscale", "M");
    expect(subjectPayload("person", person, true)).toEqual({ subject_type: "person", cognome: "Mura", nome: "Luigi", codice_provvisorio: true });
    const company = new FormData();
    company.set("ragione_sociale", "Acme");
    expect(subjectPayload("company", company, true)).toEqual({ subject_type: "company", ragione_sociale: "Acme" });
    expect(isProvisionalCode("codfiscass000001")).toBe(true);
    expect(isProvisionalCode("RSSMRA80A01H501U")).toBe(false);
    expect(isProvisionalCode(null)).toBe(false);
  });

  it("names subjects and documents", () => {
    expect(subjectCode({ ...SUBJECT, codice_fiscale: null, partita_iva: "01234567890" })).toBe("01234567890");
    expect(subjectCode({ ...SUBJECT, codice_fiscale: null })).toBe("—");
    expect(documentName({ ...DRAFT, notice_number: null })).toBe("avviso-d1.pdf");
    expect(documentName({ ...DRAFT, notice_number: "2026000001" })).toBe("avviso-2026000001.pdf");
  });

  it("keeps blocking issues except the edited draft", () => {
    const check = { codice_fiscale: "X", anno_tributario: 2024, allowed: false, issues: [
      { code: "bozza_esistente" as const, message: "bozza", draft_id: "d1" },
      { code: "avviso_esistente" as const, message: "avviso" },
    ] };
    expect(blockingIssues(check, "d1").map((issue) => issue.message)).toEqual(["avviso"]);
    expect(blockingIssues(check, null)).toHaveLength(2);
  });

  it("shows the last reachable step", () => {
    const enabled = { contribuente: true, anno: true, particelle: false, riepilogo: false };
    expect(visibleStep("riepilogo", enabled)).toBe("anno");
    expect(visibleStep("contribuente", enabled)).toBe("contribuente");
  });
});

describe("wizard state", () => {
  it("builds lines from parcels and drafts", () => {
    expect(parcelLabel({ comune_nome: null, foglio: "1", particella: "2", subalterno: "3" })).toBe("Comune n.d. — fg. 1 part. 2 sub 3");
    expect(lineFromParcel(PARCEL)).toMatchObject({ id: "p1", districtNote: "Distretto 8 dall'utenza irrigua dell'anno, indice 1.", needsDistrict: false, distretto: "", coltura: "", needsSurface: false, superficie: "" });
    expect(lineFromParcel({ ...PARCEL, utenza: null, distretto_source: "ruolo" }).districtNote).toBe("Distretto 8 dall'ultimo ruolo della particella, indice 0,6.");
    expect(lineFromParcel({ ...PARCEL, utenza: null, distretto_source: "ruolo", distretto_anno: 2018, distretto_attuale: "35" }).districtNote).toBe("Distretto 8 dal ruolo 2018, indice 0,6. Oggi in GAIA è il 35.");
    expect(districtNote("8", { distretto_source: null, distretto_anno: null, distretto_attuale: null }, null)).toBe("Distretto 8, indice —.");
    const moved = { distretto_da: "08", distretto_a: "35", anno_da: 2018, anno_a: 2019, origine: "ruolo" as const, stato: "confermata" as const };
    expect(lineFromParcel({ ...PARCEL, utenza: null, distretto_source: "ruolo", distretto_anno: 2018, cambio_distretto: moved }).districtNote)
      .toBe("Distretto 8 dal ruolo 2018, indice 0,6. Cambio di distretto: 08 fino al 2018, 35 dal 2019 (confermato dall'ufficio).");
    expect(changeNote({ ...moved, anno_a: null, origine: "catasto", stato: "da_confermare" })).toBe("Cambio di distretto: 08 fino al 2018, 35 in GAIA oggi (da confermare).");
    expect(changeNote({ ...moved, stato: "scartata" })).toContain("(scartato dall'ufficio)");
    expect(changeNote(undefined)).toBe("");
    expect(lineFromParcel({ ...PARCEL, utenza: null, distretto: null, distretto_source: null, indice_distretto: null })).toMatchObject({ needsDistrict: true, districtNote: "" });
    expect(lineFromParcel({ ...PARCEL, utenza: null }).needsSurface).toBe(false);
    expect(lineFromParcel({ ...PARCEL, superficie_mq: null, utenza: null }).needsSurface).toBe(true);
    expect(lineFromParcel({ ...PARCEL, superficie_mq: null }).needsSurface).toBe(false);
    expect(lineFromDraft({ ...LINE_OUT, superficie_source: "catasto" })).toMatchObject({ needsSurface: false, superficie: "" });
    expect(lineFromDraft(LINE_OUT)).toMatchObject({ needsDistrict: true, distrettiRuolo: ["08", "19"], annoRuolo: 2022, distretto: "08", coltura: "MAIS", secondaColtura: true, supIrrigata: "200", needsSurface: true, superficie: "500", override0648: "2.00", override0985: "", importo0668: "5", motivazione: "accordo" });
    expect(lineFromDraft({ ...LINE_OUT, distretto_source: "catasto", sup_irrigata_mq: "500.00", importo_0668: "0.92", motivazione: null })).toMatchObject({ needsDistrict: false, distretto: "", supIrrigata: "", importo0668: "", motivazione: "" });
    expect(lineFromDraft({ ...LINE_OUT, coltura: null, seconda_coltura: false, sup_irrigata_mq: null })).toMatchObject({ coltura: "", secondaColtura: false, supIrrigata: "" });
  });

  it("reads square metres with Italian thousands", () => {
    expect(toSurfaceInput("1.250")).toBe("1250");
    expect(toSurfaceInput(" 1.250,5 ")).toBe("1250.5");
    expect(toSurfaceInput("12.345.678")).toBe("12345678");
    expect(toSurfaceInput("2500")).toBe("2500");
    expect(toSurfaceInput("1250,5")).toBe("1250.5");
    expect(toSurfaceInput("12.5")).toBe("12.5");
    expect(toSurfaceInput("")).toBeNull();
  });

  it("validates lines and builds the request", () => {
    const unknown = { ...PARCEL, utenza: null, distretto: null, distretto_source: null, indice_distretto: null };
    const bare = lineFromParcel({ ...unknown, superficie_mq: null });
    expect(lineIssue(bare)).toContain("superficie");
    expect(lineIssue({ ...bare, superficie: "100" })).toContain("distretto");
    const line = lineFromParcel(unknown);
    expect(lineIssue(line)).toContain("distretto");
    expect(lineIssue({ ...line, distrettiRuolo: ["08", "19"], annoRuolo: 2022 })).toBe("Scegliere il distretto irriguo: nel ruolo 2022 la particella ne ha più di uno (08, 19).");
    expect(lineIssue({ ...line, distretto: "08", importo0668: "3", motivazione: "no" })).toContain("motivazione");
    expect(lineIssue({ ...line, distretto: "08", importo0668: "3", motivazione: "ok ok" })).toBeNull();
    const empty = initialState(2024);
    expect(toDraftIn(empty)).toBeNull();
    expect(toDraftIn({ ...empty, subject: SUBJECT })).toBeNull();
    expect(toDraftIn({ ...empty, subject: SUBJECT, lines: [line] })).toBeNull();
    const ready: WizardState = { ...empty, subject: SUBJECT, lines: [{ ...line, distretto: "08", coltura: "MAIS", secondaColtura: true, supIrrigata: "1.000", importo0668: "3", motivazione: " ok ok " }, lineFromParcel({ ...PARCEL, cat_particella_id: "p3" }), { ...bare, id: "p4", superficie: "1.250,5", distretto: "18", supIrrigata: "9" }] };
    expect(toDraftIn(ready)).toEqual({ anno_tributario: 2024, subject_id: "s1", lines: [
      { cat_particella_id: "p1", distretto: "08", sup_irrigabile_mq: null, coltura: "MAIS", seconda_coltura: true, sup_irrigata_mq: "1000", override_0648: null, override_0985: null, importo_0668: "3", motivazione: "ok ok" },
      { cat_particella_id: "p3", distretto: null, sup_irrigabile_mq: null, coltura: null, seconda_coltura: false, sup_irrigata_mq: null, override_0648: null, override_0985: null, importo_0668: null, motivazione: null },
      { cat_particella_id: "p4", distretto: "18", sup_irrigabile_mq: "1250.5", coltura: null, seconda_coltura: false, sup_irrigata_mq: null, override_0648: null, override_0985: null, importo_0668: null, motivazione: null },
    ] });
  });

  it("reduces every action", () => {
    let state = wizardReducer(initialState(2024), { type: "subject", subject: SUBJECT });
    expect(state.step).toBe("anno");
    state = wizardReducer(state, { type: "add", parcel: PARCEL });
    expect(wizardReducer(state, { type: "add", parcel: PARCEL })).toBe(state);
    expect(wizardReducer(state, { type: "year", anno: 2024 })).toBe(state);
    expect(wizardReducer(state, { type: "year", anno: 2023 }).lines).toEqual([]);
    state = wizardReducer(state, { type: "add", parcel: { ...PARCEL, cat_particella_id: "p9" } });
    state = wizardReducer(state, { type: "update", id: "p1", patch: { motivazione: "m" } });
    expect(state.lines.map((line) => line.motivazione)).toEqual(["m", ""]);
    state = wizardReducer(state, { type: "remove", id: "p9" });
    expect(state.lines).toHaveLength(1);
    expect(wizardReducer(state, { type: "step", step: "particelle" }).step).toBe("particelle");
    state = wizardReducer(state, { type: "saved", draft: DRAFT });
    expect(state.draftId).toBe("d1");
    expect(wizardReducer(state, { type: "discarded", id: "other" })).toBe(state);
    expect(wizardReducer(state, { type: "discarded", id: "d1" }).draftId).toBeNull();
    expect(wizardReducer(state, { type: "confirmed", draft: DRAFT }).confirmed).toBe(DRAFT);
    const restored = wizardReducer(state, { type: "restore", draft: DRAFT });
    expect(restored).toMatchObject({ step: "riepilogo", anno: 2024, draftId: "d1" });
    expect(restored.lines[0].id).toBe("p2");
    expect(wizardReducer(restored, { type: "reset" }).subject).toBeNull();
    expect(initialState().anno).toBe(new Date().getFullYear() - 1);
  });
});
