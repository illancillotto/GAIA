"use client";

import { type ReactNode } from "react";

import type { AnagraficaSubjectDetail } from "@/types/api";

import { createAnprPreviewAction, createSubmitActions } from "./utenze-create-subject-actions";
import {
  UtenzeCreateSubjectAnprSection,
  UtenzeCreateSubjectCompanySection,
  UtenzeCreateSubjectMetaSection,
  UtenzeCreateSubjectModal,
  UtenzeCreateSubjectPersonSection,
} from "./utenze-create-subject-sections";
import { useUtenzeCreateSubjectState } from "./use-utenze-create-subject-state";

type UtenzeCreateSubjectTriggerProps = {
  token: string;
  onCreated?: (subject: AnagraficaSubjectDetail) => void | Promise<void>;
  variant?: "primary" | "secondary";
  buttonClassName?: string;
  buttonContent?: ReactNode;
};

export function UtenzeCreateSubjectTrigger({
  token,
  onCreated,
  variant = "primary",
  buttonClassName = "",
  buttonContent,
}: UtenzeCreateSubjectTriggerProps) {
  const state = useUtenzeCreateSubjectState();
  const fetchAnprPreview = createAnprPreviewAction(state, token);
  const actions = createSubmitActions(state, token, onCreated);

  const btnClass = `${variant === "primary" ? "btn-primary" : "btn-secondary"} ${buttonClassName}`.trim();

  return (
    <>
      <button className={btnClass} type="button" onClick={actions.openModal}>
        {buttonContent ?? "Crea nuovo utente"}
      </button>

      {state.meta.modalOpen ? (
        <UtenzeCreateSubjectModal
          saveError={state.save.saveError}
          isSaving={state.save.isSaving}
          setModalOpen={state.meta.setModalOpen}
          submit={actions.submit}
        >
          <UtenzeCreateSubjectMetaSection meta={state.meta} anpr={state.anpr} derived={state.derived} />

          {state.meta.createType === "person" ? (
            <>
              <UtenzeCreateSubjectPersonSection person={state.person} anpr={state.anpr} />

              <UtenzeCreateSubjectAnprSection
                personCf={state.person.personCf}
                isSaving={state.save.isSaving}
                resolvedAnprId={state.anpr.resolvedAnprId}
                anprLookupMessage={state.anpr.anprLookupMessage}
                anprLookupLoading={state.anpr.anprLookupLoading}
                onLookup={fetchAnprPreview}
                personStatoAnpr={state.anpr.personStatoAnpr}
                setPersonStatoAnpr={state.anpr.setPersonStatoAnpr}
                personDataDecesso={state.anpr.personDataDecesso}
                setPersonDataDecesso={state.anpr.setPersonDataDecesso}
                personLuogoDecesso={state.anpr.personLuogoDecesso}
                setPersonLuogoDecesso={state.anpr.setPersonLuogoDecesso}
              />
            </>
          ) : (
            <UtenzeCreateSubjectCompanySection company={state.company} />
          )}
        </UtenzeCreateSubjectModal>
      ) : null}

      {state.save.duplicateCfMessage ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 px-4 py-6">
          <button aria-label="Chiudi avviso duplicato" className="absolute inset-0" onClick={() => state.save.setDuplicateCfMessage(null)} type="button" />
          <div className="relative z-10 w-full max-w-lg rounded-[28px] border border-red-100 bg-white p-6 shadow-[0_24px_64px_rgba(15,25,19,0.18)]">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-red-500">Codice fiscale duplicato</p>
            <h3 className="mt-2 text-xl font-medium text-gray-900">Utente gia presente nel registro</h3>
            <p className="mt-3 text-sm text-gray-600">{state.save.duplicateCfMessage}</p>
            <div className="mt-5 flex justify-end">
              <button className="btn-secondary" onClick={() => state.save.setDuplicateCfMessage(null)} type="button">
                Chiudi
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
