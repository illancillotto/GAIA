"use client";

import { EVENT_SOURCES, FILES_SOURCE, type ImportBatch, type ImportRow } from "./import-client";
import { ImportConflict } from "./import-conflict";
import { ImportReview } from "./import-review";
import { PdfPreview } from "./pdf-preview";
import { AnomalyLabels, JsonDetails, panelClass } from "./presentation";

export const OUTCOMES: Record<string, string> = { new: "Nuovo", duplicate: "Duplicato", conflict: "Conflitto da verificare", review: "Da abbinare", imported: "Importato" };

type RowCardProps = { token: string; batch: ImportBatch; row: ImportRow; canEdit: boolean; onSelect: (id: string) => void; onSaved: () => void };

export function ImportRowCard({ token, batch, row, canEdit, onSelect, onSaved }: RowCardProps) {
  const isEvent = EVENT_SOURCES.includes(batch.source);
  const identity = isEvent ? `Nominativo: ${row.payload.name ?? "non indicato"}` : `CF: ${row.payload.tax_code ?? "Assente"}`;
  return <article className={panelClass}>
    <h4 className="break-all font-semibold">Riga {row.row_number} | {row.payload.document_number}</h4>
    <p className="my-2 text-sm">{rowStatus(row)} | {identity}</p>
    <AnomalyLabels values={row.anomalies} />
    <JsonDetails title="Dati originali e normalizzati" value={row.payload} />
    {row.payload.file && batch.source === FILES_SOURCE && <PdfPreview token={token} path={`/importazioni/${batch.id}/righe/${row.id}/file`} name={row.payload.file.name} />}
    {row.document_id && <button className="btn-secondary mt-3" onClick={() => onSelect(row.document_id!)}>{row.outcome === "conflict" ? "Apri documento esistente da confrontare" : "Apri documento nel registro"}</button>}
    {row.outcome === "conflict" && batch.status === "confirmed" && row.document_id && <ImportConflict token={token} batchId={batch.id} row={row} canEdit={canEdit} onSaved={onSaved} />}
    {row.outcome === "review" && <ImportReview token={token} batch={batch} row={row} canEdit={canEdit} onSaved={onSaved} />}
  </article>;
}

function rowStatus(row: ImportRow): string {
  if (!row.resolution) return OUTCOMES[row.outcome];
  return row.outcome === "review" ? "Abbinamento deciso" : "Conflitto risolto";
}
