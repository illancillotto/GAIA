import { createUtenzeSubject, previewLookupUtenzeAnprByCf } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { AnagraficaSubjectDetail, UtenzeSubjectCreateInput } from "@/types/api";

import { normalizeCfForAnpr } from "./utenze-create-subject-sections";
import type { CreateSubjectAnprState, CreateSubjectPersonState } from "./use-utenze-create-subject-person-state";
import type { CreateSubjectCompanyState, CreateSubjectState } from "./use-utenze-create-subject-state";

function strOrNull(raw: string): string | null {
  const t = raw.trim();
  return t || null;
}

function buildPersonPayload(person: CreateSubjectPersonState, anpr: CreateSubjectAnprState): UtenzeSubjectCreateInput["person"] {
  return {
    cognome: person.personSurname,
    nome: person.personName,
    codice_fiscale: person.personCf,
    data_nascita: strOrNull(person.personBirthDate),
    comune_nascita: strOrNull(person.personComuneNascita),
    indirizzo: strOrNull(person.personIndirizzo),
    comune_residenza: strOrNull(person.personComuneResidenza),
    cap: strOrNull(person.personCap),
    email: strOrNull(person.personEmail),
    telefono: strOrNull(person.personTelefono),
    note: strOrNull(person.personNote),
    anpr_id: anpr.resolvedAnprId,
    stato_anpr: strOrNull(anpr.personStatoAnpr),
    data_decesso: strOrNull(anpr.personDataDecesso),
    luogo_decesso_comune: strOrNull(anpr.personLuogoDecesso),
  };
}

function buildCompanyPayload(company: CreateSubjectCompanyState): UtenzeSubjectCreateInput["company"] {
  return {
    ragione_sociale: company.companyName,
    partita_iva: company.companyVat,
    codice_fiscale: strOrNull(company.companyCf),
    forma_giuridica: strOrNull(company.companyFormaGiuridica),
    sede_legale: strOrNull(company.companySedeLegale),
    comune_sede: strOrNull(company.companyComuneSede),
    cap: strOrNull(company.companyCap),
    email_pec: strOrNull(company.companyEmailPec),
    telefono: strOrNull(company.companyTelefono),
    note: strOrNull(company.companyNote),
  };
}

function resetFormFields(state: CreateSubjectState) {
  state.meta.setSourceExternalId("");
  state.meta.setRequiresReview(false);
  state.meta.setSourceNameRawOverride("");
  state.person.setPersonSurname("");
  state.person.setPersonName("");
  state.person.setPersonCf("");
  state.person.setPersonBirthDate("");
  state.person.setPersonComuneNascita("");
  state.person.setPersonIndirizzo("");
  state.person.setPersonComuneResidenza("");
  state.person.setPersonCap("");
  state.person.setPersonEmail("");
  state.person.setPersonTelefono("");
  state.person.setPersonNote("");
  state.anpr.setResolvedAnprId(null);
  state.anpr.setAnprLookupMessage(null);
  state.anpr.setAnprLookupLoading(false);
  state.anpr.setPersonStatoAnpr("");
  state.anpr.setPersonDataDecesso("");
  state.anpr.setPersonLuogoDecesso("");
  state.company.setCompanyName("");
  state.company.setCompanyVat("");
  state.company.setCompanyCf("");
  state.company.setCompanyFormaGiuridica("");
  state.company.setCompanySedeLegale("");
  state.company.setCompanyComuneSede("");
  state.company.setCompanyCap("");
  state.company.setCompanyEmailPec("");
  state.company.setCompanyTelefono("");
  state.company.setCompanyNote("");
  state.save.setSaveError(null);
}

export function createAnprPreviewAction(state: CreateSubjectState, token: string) {
  return async function fetchAnprPreview() {
    const cfNorm = normalizeCfForAnpr(state.person.personCf);
    state.anpr.setAnprLookupLoading(true);
    state.anpr.setAnprLookupMessage(null);
    try {
      const res = await previewLookupUtenzeAnprByCf(token, cfNorm);
      state.anpr.setResolvedAnprId(res.anpr_id?.trim() || null);
      if (res.stato_anpr) {
        state.anpr.setPersonStatoAnpr(res.stato_anpr);
      }
      if (res.data_decesso) {
        state.anpr.setPersonDataDecesso(res.data_decesso.slice(0, 10));
      }
      const suffix = res.calls_made > 0 ? ` · ${res.calls_made} chiamata/e PDND` : "";
      state.anpr.setAnprLookupMessage(`${res.message}${suffix}`);
    } catch (error) {
      const message = errorMessageOr(error, "Errore interrogazione ANPR");
      state.anpr.setAnprLookupMessage(message);
      state.anpr.setResolvedAnprId(null);
    } finally {
      state.anpr.setAnprLookupLoading(false);
    }
  };
}

export function createSubmitActions(
  state: CreateSubjectState,
  token: string,
  onCreated?: (subject: AnagraficaSubjectDetail) => void | Promise<void>,
) {
  function openModal() {
    state.save.setSaveError(null);
    state.save.setDuplicateCfMessage(null);
    state.meta.setModalOpen(true);
  }

  async function submit() {
    if (!state.derived.effectiveSourceNameRaw || !state.derived.derivedLetter) {
      state.save.setSaveError("Compila i dati principali dell'utente (nome/cognome o ragione sociale e identificativi) prima del salvataggio.");
      state.save.setDuplicateCfMessage(null);
      return;
    }

    state.save.setIsSaving(true);
    state.save.setSaveError(null);
    state.save.setDuplicateCfMessage(null);

    const payload: UtenzeSubjectCreateInput = {
      subject_type: state.meta.createType,
      source_name_raw: state.derived.effectiveSourceNameRaw,
      source_external_id: strOrNull(state.meta.sourceExternalId),
      nas_folder_letter: state.derived.derivedLetter,
      requires_review: state.meta.requiresReview,
    };

    if (state.meta.createType === "person") {
      payload.person = buildPersonPayload(state.person, state.anpr);
    } else {
      payload.company = buildCompanyPayload(state.company);
    }

    try {
      const subject = await createUtenzeSubject(token, payload);
      state.meta.setModalOpen(false);
      resetFormFields(state);
      await onCreated?.(subject);
    } catch (error) {
      const message = errorMessageOr(error, "Errore creazione utente");
      if (message.toLowerCase().includes("codice fiscale")) {
        state.save.setDuplicateCfMessage(message);
      } else {
        state.save.setSaveError(message);
      }
    } finally {
      state.save.setIsSaving(false);
    }
  }

  return {
    openModal,
    submit,
  };
}
