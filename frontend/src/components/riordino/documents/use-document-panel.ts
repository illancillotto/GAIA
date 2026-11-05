"use client";

import { useEffect, useMemo, useState } from "react";

import { deleteRiordinoDocument, downloadRiordinoDocument, listRiordinoDocumentTypes, uploadRiordinoDocument } from "@/lib/riordino-api";
import { ApiError } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { RiordinoDocument, RiordinoDocumentTypeConfig, RiordinoPhase } from "@/types/riordino";

function resolveActionError(currentError: unknown, fallback: string): string {
  if (currentError instanceof ApiError && currentError.status === 409) {
    return "Dati modificati da un altro utente. Ricarica la pratica e riprova.";
  }
  return errorMessageOr(currentError, fallback);
}

export function useRiordinoDocumentPanelState(token: string, phases: RiordinoPhase[]) {
  const [documentType, setDocumentType] = useState("decreto");
  const [phaseId, setPhaseId] = useState("");
  const [stepId, setStepId] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RiordinoDocument | null>(null);
  const [documentTypes, setDocumentTypes] = useState<RiordinoDocumentTypeConfig[]>([]);

  const selectedPhase = useMemo(() => phases.find((phase) => phase.id === phaseId), [phaseId, phases]);
  const steps = selectedPhase?.steps ?? [];
  const availableDocumentTypes = useMemo(
    () => documentTypes.filter((item) => item.is_active),
    [documentTypes],
  );

  useEffect(() => {
    async function loadDocumentTypes() {
      try {
        const items = await listRiordinoDocumentTypes(token);
        setDocumentTypes(items);
        setDocumentType((current) => {
          if (items.length === 0) {
            return current;
          }
          const activeItems = items.filter((item) => item.is_active);
          if (activeItems.some((item) => item.code === current)) {
            return current;
          }
          const firstActive = activeItems[0] ?? items[0];
          return firstActive.code;
        });
      } catch (currentError) {
        setError(resolveActionError(currentError, "Impossibile caricare le tipologie documento"));
      }
    }

    void loadDocumentTypes();
  }, [token]);

  function handlePhaseChange(value: string) {
    setPhaseId(value);
    setStepId("");
  }

  return {
    documentType, setDocumentType, phaseId, stepId, setStepId, notes, setNotes, file, setFile, busy, setBusy,
    error, setError, confirmDelete, setConfirmDelete, steps, availableDocumentTypes, handlePhaseChange,
  };
}

type RiordinoDocumentPanelState = ReturnType<typeof useRiordinoDocumentPanelState>;

export function createRiordinoDocumentActions(
  state: RiordinoDocumentPanelState,
  token: string,
  practiceId: string,
  onUpdated: () => Promise<void>,
) {
  const { documentType, phaseId, stepId, notes, file, setStepId, setNotes, setFile, setBusy, setError, setConfirmDelete } = state;

  async function runAction(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (currentError) {
      setError(resolveActionError(currentError, fallback));
    } finally {
      setBusy(false);
    }
  }

  function handleUpload() {
    return runAction(async function uploadDocument() {
      await uploadRiordinoDocument(token, practiceId, {
        file: file!, // Upload button is disabled while file is null.
        document_type: documentType,
        phase_id: phaseId || null,
        step_id: stepId || null,
        notes: notes || null,
      });
      setFile(null);
      setNotes("");
      setStepId("");
      await onUpdated();
    }, "Impossibile caricare il documento");
  }

  function handleDownload(documentId: string, originalFilename: string) {
    return runAction(async function downloadDocument() {
      const blob = await downloadRiordinoDocument(token, documentId);
      const blobUrl = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = blobUrl;
      link.download = originalFilename;
      link.click();
      URL.revokeObjectURL(blobUrl);
    }, "Impossibile scaricare il documento");
  }

  function handleDelete(documentId: string) {
    return runAction(async function deleteDocument() {
      await deleteRiordinoDocument(token, documentId);
      await onUpdated();
      setConfirmDelete(null);
    }, "Impossibile eliminare il documento");
  }

  return { handleUpload, handleDownload, handleDelete };
}
