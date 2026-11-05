"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { DocumentIcon } from "@/components/ui/icons";
import { RiordinoDocumentListItem } from "@/components/riordino/documents/document-list-item";
import { RiordinoDocumentUploadForm } from "@/components/riordino/documents/document-upload-form";
import { createRiordinoDocumentActions, useRiordinoDocumentPanelState } from "@/components/riordino/documents/use-document-panel";
import { RiordinoConfirmDialog } from "@/components/riordino/shared/confirm-dialog";
import type { RiordinoDocument, RiordinoPhase } from "@/types/riordino";

type RiordinoDocumentPanelProps = {
  token: string;
  practiceId: string;
  phases: RiordinoPhase[];
  documents: RiordinoDocument[];
  onUpdated: () => Promise<void>;
};

export function RiordinoDocumentPanel({ token, practiceId, phases, documents, onUpdated }: RiordinoDocumentPanelProps) {
  const state = useRiordinoDocumentPanelState(token, phases);
  const { documentType, setDocumentType, phaseId, stepId, setStepId, notes, setNotes, file, setFile, busy, error } = state;
  const { confirmDelete, setConfirmDelete, steps, availableDocumentTypes, handlePhaseChange } = state;
  const { handleUpload, handleDownload, handleDelete } = createRiordinoDocumentActions(state, token, practiceId, onUpdated);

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
