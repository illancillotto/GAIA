"use client";

import type { SurveyLetterArea } from "@/types/riordino-survey";
import { Field } from "./shared";

/** One line of the form: the sheets stay as typed until the form is sent. */
export type AreaRow = { comune: string; fogli: string };

export const EMPTY_AREA_ROW: AreaRow = { comune: "", fogli: "" };
const MAX_RANGE = 200;

function expandRange(part: string): string[] {
  const range = /^(\d+)-(\d+)$/.exec(part);
  if (!range) return [part];
  const [from, to] = [Number(range[1]), Number(range[2])];
  if (to < from || to - from > MAX_RANGE) return [part];
  return Array.from({ length: to - from + 1 }, (_, index) => String(from + index));
}

/** "8, 9, 13-15" to the list of sheets, each one once. */
export function parseFogli(text: string): string[] {
  const parts = text.replace(/\s*[-–]\s*/g, "-").split(/[\s,;]+/).filter(Boolean);
  return [...new Set(parts.flatMap(expandRange))];
}

export function toAreaRows(area: SurveyLetterArea[]): AreaRow[] {
  return area.length > 0 ? area.map(({ comune, fogli }) => ({ comune, fogli: fogli.join(", ") })) : [EMPTY_AREA_ROW];
}

/** Empty lines are left out; null when a line has only one of the two values. */
export function toLetterArea(rows: AreaRow[]): SurveyLetterArea[] | null {
  const filled = rows
    .map(({ comune, fogli }) => ({ comune: comune.trim(), fogli: parseFogli(fogli) }))
    .filter(({ comune, fogli }) => comune || fogli.length > 0);
  return filled.every(({ comune, fogli }) => comune && fogli.length > 0) ? filled : null;
}

export function LetterAreaFields({ rows, onChange }: { rows: AreaRow[]; onChange: (rows: AreaRow[]) => void }) {
  const edit = (index: number, changes: Partial<AreaRow>) => onChange(rows.map((row, at) => (at === index ? { ...row, ...changes } : row)));
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-gray-900">Fogli della lettera</legend>
      <p className="text-sm text-gray-500">Chi ha terreni in questi fogli viene già scelto per la convocazione. Esempio: 8, 9, 10 oppure 8-10.</p>
      {rows.map((row, index) => (
        <div key={index} className="grid items-end gap-3 md:grid-cols-[1fr,2fr,auto]">
          <Field label={`Comune ${index + 1}`}>
            <input className="form-control" maxLength={100} value={row.comune} onChange={(event) => edit(index, { comune: event.target.value })} />
          </Field>
          <Field label={`Fogli ${index + 1}`}>
            <input className="form-control" placeholder="8, 9, 10" value={row.fogli} onChange={(event) => edit(index, { fogli: event.target.value })} />
          </Field>
          <button type="button" className="btn-secondary" aria-label={`Togli comune ${index + 1}`} disabled={rows.length === 1} onClick={() => onChange(rows.filter((_, at) => at !== index))}>Togli</button>
        </div>
      ))}
      <button type="button" className="btn-secondary" onClick={() => onChange([...rows, EMPTY_AREA_ROW])}>Aggiungi comune</button>
    </fieldset>
  );
}
