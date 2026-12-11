"use client";

import type { DraftOut } from "@/types/ruolo-crea-avviso";

import { PreviewTable } from "./preview-table";
import { Card, ErrorNote } from "./shared";
import { lineIssue, type LinePatch, type LineState } from "./state";

export const INDEX_CHOICES = ["0,6", "1,0", "1,2"];

type PreviewProps = { preview: DraftOut | null; error: string | null; pending: boolean };

type Props = {
  lines: LineState[];
  preview: PreviewProps;
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: LinePatch) => void;
};

export function LinesPanel({ lines, preview, onRemove, onUpdate }: Props) {
  return <Card title="Particelle dell'avviso">
    {lines.length === 0 && <p className="text-sm text-slate-600">Nessuna particella selezionata.</p>}
    {lines.map((line) => <LineEditor key={line.id} line={line} onRemove={onRemove} onUpdate={onUpdate} />)}
    <PreviewBox lines={lines} {...preview} />
  </Card>;
}

function PreviewBox({ lines, preview, error, pending }: PreviewProps & { lines: LineState[] }) {
  if (lines.length === 0) return null;
  if (lines.some((line) => lineIssue(line) !== null)) return <p className="text-sm text-amber-700">Completa le particelle per vedere il calcolo.</p>;
  if (pending) return <p role="status" className="text-sm text-slate-600">Calcolo in corso...</p>;
  return preview ? <PreviewTable draft={preview} /> : <ErrorNote error={error} />;
}

function TextField({ label, line, value, onChange }: { label: string; line: string; value: string; onChange: (value: string) => void }) {
  return <label className="text-sm text-slate-700">
    {label}
    <input aria-label={`${label} ${line}`} value={value} onChange={(event) => onChange(event.target.value)} className="form-control" />
  </label>;
}

function SurfaceField({ line, onUpdate }: { line: LineState; onUpdate: (id: string, patch: LinePatch) => void }) {
  if (!line.needsSurface) return null;
  return <TextField label="Superficie irrigabile mq" line={line.label} value={line.superficie} onChange={(superficie) => onUpdate(line.id, { superficie })} />;
}

function IndexField({ line, onUpdate }: { line: LineState; onUpdate: (id: string, patch: LinePatch) => void }) {
  if (!line.needsIndex) return <p className="text-sm text-slate-600">{line.needsSurface ? "Indice" : "Indice e superficie"} dall&apos;utenza irrigua dell&apos;anno.</p>;
  return <div className="flex flex-wrap items-end gap-2">
    <TextField label="Indice spese fisse" line={line.label} value={line.indice} onChange={(indice) => onUpdate(line.id, { indice })} />
    {INDEX_CHOICES.map((choice) => <button key={choice} type="button" className="btn-secondary" aria-pressed={line.indice === choice} onClick={() => onUpdate(line.id, { indice: choice })}>{choice}</button>)}
  </div>;
}

function LineEditor({ line, onRemove, onUpdate }: { line: LineState; onRemove: (id: string) => void; onUpdate: (id: string, patch: LinePatch) => void }) {
  const issue = lineIssue(line);
  const set = (patch: LinePatch) => onUpdate(line.id, patch);
  return <article aria-label={line.label} className="space-y-3 rounded-2xl border border-slate-200 p-4">
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold text-slate-900">{line.label}</h3>
      <button type="button" className="btn-secondary" onClick={() => onRemove(line.id)}>Rimuovi {line.label}</button>
    </div>
    <SurfaceField line={line} onUpdate={onUpdate} />
    <IndexField line={line} onUpdate={onUpdate} />
    <div className="grid gap-3 md:grid-cols-4">
      <TextField label="Correzione 0648" line={line.label} value={line.override0648} onChange={(override0648) => set({ override0648 })} />
      <TextField label="Correzione 0985" line={line.label} value={line.override0985} onChange={(override0985) => set({ override0985 })} />
      <TextField label="Importo 0668" line={line.label} value={line.importo0668} onChange={(importo0668) => set({ importo0668 })} />
      <TextField label="Motivazione" line={line.label} value={line.motivazione} onChange={(motivazione) => set({ motivazione })} />
    </div>
    {issue && <p className="text-sm text-amber-700">{issue}</p>}
  </article>;
}
