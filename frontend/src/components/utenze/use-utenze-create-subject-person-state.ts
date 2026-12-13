"use client";

import { useState } from "react";

export function useCreateSubjectPersonState() {
  const [personSurname, setPersonSurname] = useState("");
  const [personName, setPersonName] = useState("");
  const [personCf, setPersonCf] = useState("");
  const [personBirthDate, setPersonBirthDate] = useState("");
  const [personComuneNascita, setPersonComuneNascita] = useState("");
  const [personIndirizzo, setPersonIndirizzo] = useState("");
  const [personComuneResidenza, setPersonComuneResidenza] = useState("");
  const [personCap, setPersonCap] = useState("");
  const [personEmail, setPersonEmail] = useState("");
  const [personTelefono, setPersonTelefono] = useState("");
  const [personNote, setPersonNote] = useState("");

  return {
    personSurname,
    setPersonSurname,
    personName,
    setPersonName,
    personCf,
    setPersonCf,
    personBirthDate,
    setPersonBirthDate,
    personComuneNascita,
    setPersonComuneNascita,
    personIndirizzo,
    setPersonIndirizzo,
    personComuneResidenza,
    setPersonComuneResidenza,
    personCap,
    setPersonCap,
    personEmail,
    setPersonEmail,
    personTelefono,
    setPersonTelefono,
    personNote,
    setPersonNote,
  };
}

export function useCreateSubjectAnprState() {
  const [resolvedAnprId, setResolvedAnprId] = useState<string | null>(null);
  const [anprLookupMessage, setAnprLookupMessage] = useState<string | null>(null);
  const [anprLookupLoading, setAnprLookupLoading] = useState(false);
  const [personStatoAnpr, setPersonStatoAnpr] = useState("");
  const [personDataDecesso, setPersonDataDecesso] = useState("");
  const [personLuogoDecesso, setPersonLuogoDecesso] = useState("");

  return {
    resolvedAnprId,
    setResolvedAnprId,
    anprLookupMessage,
    setAnprLookupMessage,
    anprLookupLoading,
    setAnprLookupLoading,
    personStatoAnpr,
    setPersonStatoAnpr,
    personDataDecesso,
    setPersonDataDecesso,
    personLuogoDecesso,
    setPersonLuogoDecesso,
  };
}

export type CreateSubjectPersonState = ReturnType<typeof useCreateSubjectPersonState>;
export type CreateSubjectAnprState = ReturnType<typeof useCreateSubjectAnprState>;
