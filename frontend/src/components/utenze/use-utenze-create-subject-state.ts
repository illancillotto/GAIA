"use client";

import { useEffect, useMemo, useState } from "react";

import {
  useCreateSubjectAnprState,
  useCreateSubjectPersonState,
} from "./use-utenze-create-subject-person-state";

function normalizeIdentifierPart(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
}

function deriveArchiveLetter(value: string): string {
  const normalized = value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  const firstLetter = normalized.match(/[A-Z]/);
  return firstLetter?.[0] ?? "";
}

function buildSourceNameRaw(
  createType: "person" | "company",
  values: {
    personSurname: string;
    personName: string;
    personCf: string;
    companyName: string;
    companyVat: string;
  },
): string {
  const parts = createType === "person"
    ? [values.personSurname, values.personName, values.personCf]
    : [values.companyName, values.companyVat];

  return parts.map(normalizeIdentifierPart).filter(Boolean).join("_");
}

function useCreateSubjectMetaState() {
  const [modalOpen, setModalOpen] = useState(false);
  const [createType, setCreateType] = useState<"person" | "company">("person");

  const [sourceExternalId, setSourceExternalId] = useState("");
  const [requiresReview, setRequiresReview] = useState(false);
  const [sourceNameRawOverride, setSourceNameRawOverride] = useState("");

  return {
    modalOpen,
    setModalOpen,
    createType,
    setCreateType,
    sourceExternalId,
    setSourceExternalId,
    requiresReview,
    setRequiresReview,
    sourceNameRawOverride,
    setSourceNameRawOverride,
  };
}

function useCreateSubjectCompanyState() {
  const [companyName, setCompanyName] = useState("");
  const [companyVat, setCompanyVat] = useState("");
  const [companyCf, setCompanyCf] = useState("");
  const [companyFormaGiuridica, setCompanyFormaGiuridica] = useState("");
  const [companySedeLegale, setCompanySedeLegale] = useState("");
  const [companyComuneSede, setCompanyComuneSede] = useState("");
  const [companyCap, setCompanyCap] = useState("");
  const [companyEmailPec, setCompanyEmailPec] = useState("");
  const [companyTelefono, setCompanyTelefono] = useState("");
  const [companyNote, setCompanyNote] = useState("");

  return {
    companyName,
    setCompanyName,
    companyVat,
    setCompanyVat,
    companyCf,
    setCompanyCf,
    companyFormaGiuridica,
    setCompanyFormaGiuridica,
    companySedeLegale,
    setCompanySedeLegale,
    companyComuneSede,
    setCompanyComuneSede,
    companyCap,
    setCompanyCap,
    companyEmailPec,
    setCompanyEmailPec,
    companyTelefono,
    setCompanyTelefono,
    companyNote,
    setCompanyNote,
  };
}

function useCreateSubjectSaveState() {
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [duplicateCfMessage, setDuplicateCfMessage] = useState<string | null>(null);

  return {
    saveError,
    setSaveError,
    isSaving,
    setIsSaving,
    duplicateCfMessage,
    setDuplicateCfMessage,
  };
}

function useCreateSubjectDerivedValues({
  createType,
  personSurname,
  personName,
  personCf,
  companyName,
  companyVat,
  sourceNameRawOverride,
}: {
  createType: "person" | "company";
  personSurname: string;
  personName: string;
  personCf: string;
  companyName: string;
  companyVat: string;
  sourceNameRawOverride: string;
}) {
  const derivedLetter = useMemo(
    () => deriveArchiveLetter(createType === "person" ? personSurname : companyName),
    [companyName, createType, personSurname],
  );

  const derivedSourceNameRaw = useMemo(
    () =>
      buildSourceNameRaw(createType, {
        personSurname,
        personName,
        personCf,
        companyName,
        companyVat,
      }),
    [companyName, companyVat, createType, personCf, personName, personSurname],
  );

  const effectiveSourceNameRaw = useMemo(() => {
    const o = sourceNameRawOverride.trim();
    return o || derivedSourceNameRaw;
  }, [derivedSourceNameRaw, sourceNameRawOverride]);

  return {
    derivedLetter,
    derivedSourceNameRaw,
    effectiveSourceNameRaw,
  };
}

function useCreateSubjectEscapeKey({
  modalOpen,
  duplicateCfMessage,
  setModalOpen,
  setDuplicateCfMessage,
}: {
  modalOpen: boolean;
  duplicateCfMessage: string | null;
  setModalOpen: (open: boolean) => void;
  setDuplicateCfMessage: (message: string | null) => void;
}) {
  useEffect(() => {
    if (!modalOpen && !duplicateCfMessage) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;

      if (duplicateCfMessage) {
        setDuplicateCfMessage(null);
        return;
      }

      setModalOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [duplicateCfMessage, modalOpen, setDuplicateCfMessage, setModalOpen]);
}

export function useUtenzeCreateSubjectState() {
  const meta = useCreateSubjectMetaState();
  const person = useCreateSubjectPersonState();
  const anpr = useCreateSubjectAnprState();
  const company = useCreateSubjectCompanyState();
  const save = useCreateSubjectSaveState();

  const derived = useCreateSubjectDerivedValues({
    createType: meta.createType,
    personSurname: person.personSurname,
    personName: person.personName,
    personCf: person.personCf,
    companyName: company.companyName,
    companyVat: company.companyVat,
    sourceNameRawOverride: meta.sourceNameRawOverride,
  });

  useCreateSubjectEscapeKey({
    modalOpen: meta.modalOpen,
    duplicateCfMessage: save.duplicateCfMessage,
    setModalOpen: meta.setModalOpen,
    setDuplicateCfMessage: save.setDuplicateCfMessage,
  });

  return {
    meta,
    person,
    anpr,
    company,
    save,
    derived,
  };
}

export type CreateSubjectState = ReturnType<typeof useUtenzeCreateSubjectState>;
export type CreateSubjectMetaState = CreateSubjectState["meta"];
export type CreateSubjectCompanyState = CreateSubjectState["company"];
export type CreateSubjectDerivedValues = CreateSubjectState["derived"];
