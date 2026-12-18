"use client";

import type { SurveyLetterTable } from "@/types/riordino-survey";

const replaceAt = <T,>(list: T[], index: number, value: T) => list.map((item, at) => (at === index ? value : item));

type Props = { table: SurveyLetterTable; onChange: (table: SurveyLetterTable) => void };

/** Reception days as they are printed: the first line holds the names of the columns. */
export function LetterTableEditor({ table, onChange }: Props) {
  const { headers, rows } = table;
  const setRow = (index: number, row: string[]) => onChange({ headers, rows: replaceAt(rows, index, row) });
  const addColumn = () => onChange({ headers: [...headers, ""], rows: rows.map((row) => [...row, ""]) });
  const dropColumn = () => onChange({ headers: headers.slice(0, -1), rows: rows.map((row) => row.slice(0, headers.length - 1)) });
  return (
    <fieldset className="space-y-3 md:col-span-2">
      <legend className="text-sm text-gray-700">Giorni e orari di ricevimento</legend>
      <div className="overflow-x-auto">
        <table aria-label="Giorni e orari" className="min-w-full text-sm">
          <thead>
            <tr>
              {headers.map((header, index) => (
                <th key={index} scope="col" className="p-1"><input aria-label={`Titolo colonna ${index + 1}`} className="form-control font-semibold" value={header} onChange={(event) => onChange({ headers: replaceAt(headers, index, event.target.value), rows })} /></th>
              ))}
              <th scope="col"><span className="sr-only">Azioni</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, at) => (
              <tr key={at}>
                {headers.map((_, index) => (
                  <td key={index} className="p-1"><input aria-label={`Riga ${at + 1}, colonna ${index + 1}`} className="form-control min-w-28" value={row[index] ?? ""} onChange={(event) => setRow(at, headers.map((__, cell) => (cell === index ? event.target.value : row[cell] ?? "")))} /></td>
                ))}
                <td className="p-1"><button type="button" className="btn-secondary" aria-label={`Togli riga ${at + 1}`} onClick={() => onChange({ headers, rows: rows.filter((__, index) => index !== at) })}>Togli</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={headers.length === 0} onClick={() => onChange({ headers, rows: [...rows, headers.map(() => "")] })}>Aggiungi giorno</button>
        <button type="button" className="btn-secondary" onClick={addColumn}>Aggiungi colonna</button>
        <button type="button" className="btn-secondary" disabled={headers.length === 0} onClick={dropColumn}>Togli ultima colonna</button>
      </div>
    </fieldset>
  );
}
