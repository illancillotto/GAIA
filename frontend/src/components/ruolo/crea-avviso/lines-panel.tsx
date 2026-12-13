"use client";

import type { DraftOut, TariffOptions } from "@/types/ruolo-crea-avviso";

import { PreviewTable } from "./preview-table";
import { Card, decimal, ErrorNote } from "./shared";
import { lineIssue, type LinePatch, type LineState } from "./state";

export const NO_OPTIONS: TariffOptions = { distretti: [], colture: [] };

type PreviewProps = { preview: DraftOut | null; error: string | null; pending: boolean };

type Props = {
  lines: LineState[];
  options: TariffOptions;
  preview: PreviewProps;
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: LinePatch) => void;
};

export function LinesPanel({ lines, options, preview, onRemove, onUpdate }: Props) {
  return <Card title="Particelle dell'avviso">
    {lines.length === 0 && <p className="text-sm text-slate-600">Nessuna particella selezionata.</p>}
    {lines.map((line) => <LineEditor key={line.id} line={line} options={options} onRemove={onRemove} onUpdate={onUpdate} />)}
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

type Choice = { value: string; label: string };

function SelectField({ label, line, value, empty, choices, onChange }: { label: string; line: string; value: string; empty: string; choices: Choice[]; onChange: (value: string) => void }) {
  return <label className="text-sm text-slate-700">
    {label}
    <select aria-label={`${label} ${line}`} value={value} onChange={(event) => onChange(event.target.value)} className="form-control">
      <option value="">{empty}</option>
      {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </select>
  </label>;
}

type FieldProps = { line: LineState; options: TariffOptions; set: (patch: LinePatch) => void };

function DistrictField({ line, options, set }: FieldProps) {
  if (!line.needsDistrict) return <p className="text-sm text-slate-600">{line.districtNote}</p>;
  const listed = line.distrettiRuolo.length === 0 ? options.distretti : options.distretti.filter((item) => line.distrettiRuolo.includes(item.codice));
  const choices = listed.map((item) => ({ value: item.codice, label: `${item.codice}${item.nome ? ` ${item.nome}` : ""} (${item.gruppo})` }));
  return <SelectField label="Distretto irriguo" line={line.label} value={line.distretto} empty="Scegli il distretto" choices={choices} onChange={(distretto) => set({ distretto })} />;
}

function CropFields({ line, options, set }: FieldProps) {
  const choices = options.colture.map((crop) => ({ value: crop.nome, label: `${crop.nome} (indice ${decimal(crop.indice)})` }));
  return <div className="grid items-end gap-3 md:grid-cols-3">
    <SelectField label="Coltura irrigata (0668)" line={line.label} value={line.coltura} empty="Non irrigata" choices={choices} onChange={(coltura) => set({ coltura })} />
    {line.coltura && <>
      <TextField label="Superficie irrigata mq, se diversa" line={line.label} value={line.supIrrigata} onChange={(supIrrigata) => set({ supIrrigata })} />
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" aria-label={`Seconda coltura ${line.label}`} checked={line.secondaColtura} onChange={(event) => set({ secondaColtura: event.target.checked })} />
        Seconda coltura (+10%)
      </label>
    </>}
  </div>;
}

function LineEditor({ line, options, onRemove, onUpdate }: { line: LineState; options: TariffOptions; onRemove: (id: string) => void; onUpdate: (id: string, patch: LinePatch) => void }) {
  const issue = lineIssue(line);
  const set = (patch: LinePatch) => onUpdate(line.id, patch);
  return <article aria-label={line.label} className="space-y-3 rounded-2xl border border-slate-200 p-4">
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold text-slate-900">{line.label}</h3>
      <button type="button" className="btn-secondary" onClick={() => onRemove(line.id)}>Rimuovi {line.label}</button>
    </div>
    <SurfaceField line={line} onUpdate={onUpdate} />
    <DistrictField line={line} options={options} set={set} />
    <CropFields line={line} options={options} set={set} />
    <div className="grid gap-3 md:grid-cols-4">
      <TextField label="Correzione 0648" line={line.label} value={line.override0648} onChange={(override0648) => set({ override0648 })} />
      <TextField label="Correzione 0985" line={line.label} value={line.override0985} onChange={(override0985) => set({ override0985 })} />
      <TextField label="Correzione 0668" line={line.label} value={line.importo0668} onChange={(importo0668) => set({ importo0668 })} />
      <TextField label="Motivazione" line={line.label} value={line.motivazione} onChange={(motivazione) => set({ motivazione })} />
    </div>
    {issue && <p className="text-sm text-amber-700">{issue}</p>}
  </article>;
}
