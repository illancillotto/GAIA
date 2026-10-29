"use client";

import { useEffect, useMemo, useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";
import { RiordinoDocumentListItem } from "@/components/riordino/documents/document-list-item";
import { RiordinoDocumentUploadForm } from "@/components/riordino/documents/document-upload-form";
import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import { deleteRiordinoDocument, downloadRiordinoDocument, listRiordinoDocumentTypes, uploadRiordinoDocument } from "@/lib/riordino-api";
import { ApiError } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { RiordinoDocument, RiordinoDocumentTypeConfig, RiordinoPhase } from "@/types/riordino";

type RiordinoDocumentPanelProps = {
  token: string;
  practiceId: string;
  phases: RiordinoPhase[];
  documents: RiordinoDocument[];
  onUpdated: () => Promise<void>;
};

function resolveActionError(currentError: unknown, fallback: string): string {
  if (currentError instanceof ApiError && currentError.status === 409) {
    return "Dati modificati da un altro utente. Ricarica la pratica e riprova.";
  }
  return errorMessageOr(currentError, fallback);
}

export function RiordinoDocumentPanel({ token, practiceId, phases, documents, onUpdated }: RiordinoDocumentPanelProps) {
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

  async function handleUpload() {
    setBusy(true);
    setError(null);
    try {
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
    } catch (currentError) {
      setError(resolveActionError(currentError, "Impossibile caricare il documento"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(documentId: string, originalFilename: string) {
    setBusy(true);
    setError(null);
    try {
      const blob = await downloadRiordinoDocument(token, documentId);
      const blobUrl = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = blobUrl;
      link.download = originalFilename;
      link.click();
      URL.revokeObjectURL(blobUrl);
    } catch (currentError) {
      setError(resolveActionError(currentError, "Impossibile scaricare il documento"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(documentId: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteRiordinoDocument(token, documentId);
      await onUpdated();
      setConfirmDelete(null);
    } catch (currentError) {
      setError(resolveActionError(currentError, "Impossibile eliminare il documento"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1.4fr_0.9fr]">
      <article className="panel-card">
        <p className="section-title">Documenti</p>
        <div className="mt-4 space-y-3">
          {documents.length === 0 ? (
            <EmptyState icon={DocumentIcon} title="Nessun documento" description="I documenti caricati per la pratica compariranno qui." />
          ) : (
            documents.map((document) => (
              <RiordinoDocumentListItem
                key={document.id}
                document={document}
                busy={busy}
                onDownload={() => void handleDownload(document.id, document.original_filename)}
                onDelete={() => setConfirmDelete(document)}
              />
            ))
          )}
        </div>
      </article>

      <RiordinoDocumentUploadForm
        documentTypes={availableDocumentTypes}
        documentType={documentType}
        onDocumentTypeChange={setDocumentType}
        phases={phases}
        phaseId={phaseId}
        onPhaseChange={handlePhaseChange}
        steps={steps}
        stepId={stepId}
        onStepChange={setStepId}
        onFileChange={setFile}
        notes={notes}
        onNotesChange={setNotes}
        busy={busy}
        file={file}
        error={error}
        onUpload={() => void handleUpload()}
      />

      <RiordinoConfirmDialog
        open={confirmDelete !== null}
        title="Confermare soft delete documento?"
        description={confirmDelete ? `Il documento ${confirmDelete.original_filename} verrà marcato come eliminato ma resterà tracciato nello storico.` : ""}
        confirmLabel="Conferma delete"
        cancelLabel="Annulla"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => handleDelete(confirmDelete!.id)} // Dialog renders only while confirmDelete is set.
      />
    </div>
  );
}
