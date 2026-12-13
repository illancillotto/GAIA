import type { RiordinoDocumentTypeConfig, RiordinoPhase, RiordinoStep } from "@/types/riordino";

type RiordinoDocumentUploadFormProps = {
  documentTypes: RiordinoDocumentTypeConfig[];
  documentType: string;
  onDocumentTypeChange: (value: string) => void;
  phases: RiordinoPhase[];
  phaseId: string;
  onPhaseChange: (value: string) => void;
  steps: RiordinoStep[];
  stepId: string;
  onStepChange: (value: string) => void;
  onFileChange: (file: File | null) => void;
  notes: string;
  onNotesChange: (value: string) => void;
  busy: boolean;
  file: File | null;
  error: string | null;
  onUpload: () => void;
};

export function RiordinoDocumentUploadForm({
  documentTypes,
  documentType,
  onDocumentTypeChange,
  phases,
  phaseId,
  onPhaseChange,
  steps,
  stepId,
  onStepChange,
  onFileChange,
  notes,
  onNotesChange,
  busy,
  file,
  error,
  onUpload,
}: RiordinoDocumentUploadFormProps) {
  return (
    <article className="panel-card">
      <p className="section-title">Carica documento</p>
      <div className="mt-4 grid gap-3">
        <select className="form-control" value={documentType} onChange={(event) => onDocumentTypeChange(event.target.value)}>
          {documentTypes.map((item) => (
            <option key={item.id} value={item.code}>{item.label}</option>
          ))}
        </select>
        <select className="form-control" value={phaseId} onChange={(event) => onPhaseChange(event.target.value)}>
          <option value="">Fase opzionale</option>
          {phases.map((phase) => (
            <option key={phase.id} value={phase.id}>{phase.phase_code}</option>
          ))}
        </select>
        <select className="form-control" value={stepId} onChange={(event) => onStepChange(event.target.value)} disabled={!phaseId}>
          <option value="">Step opzionale</option>
          {steps.map((step) => (
            <option key={step.id} value={step.id}>{step.code} · {step.title}</option>
          ))}
        </select>
        <input className="form-control" type="file" onChange={(event) => onFileChange(event.target.files?.[0] ?? null)} />
        <textarea className="form-control min-h-24" placeholder="Note documento" value={notes} onChange={(event) => onNotesChange(event.target.value)} />
        <button className="btn-primary" disabled={busy || file === null} onClick={onUpload} type="button">
          Carica documento
        </button>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </div>
    </article>
  );
}
