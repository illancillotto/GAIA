"use client";

import { useState, type DragEvent } from "react";

import { previewScarichi, sendScarichi, uploadScarichiForm } from "@/lib/ruolo-scarichi-api";
import type { AttachmentKind, ScarichiAttachment, ScarichiPayer, UploadOutcome } from "@/types/ruolo-scarichi";
import { Card, ErrorNote, message, Table, useCommand, useResource, type Command } from "./shared";
import type { DetailProps } from "./year-detail";

export const KINDS: Record<AttachmentKind, string> = { detail: "Dettaglio aree", map: "Planimetria", other: "Altro" };
const METHODS: Record<string, string> = { tax_code: "CF/P.IVA nel testo", filename: "Nome file", manual: "Manuale" };

type Progress = { done: number; total: number; current: string; outcomes: UploadOutcome[] };

/** One request per file: large archives stay below the proxy limit and progress is visible. */
function useUpload(token: string, year: number, onDone: () => void) {
  const [progress, setProgress] = useState<Progress | null>(null);
  async function upload(files: File[]) {
    const outcomes: UploadOutcome[] = [];
    for (const [index, file] of files.entries()) {
      setProgress({ done: index, total: files.length, current: file.name, outcomes: [...outcomes] });
      try {
        const result = await uploadScarichiForm<{ items: UploadOutcome[] }>(token, `/years/${year}/attachments`, { files: file });
        outcomes.push(...result.items);
      } catch (error) {
        outcomes.push({ filename: file.name, error: message(error) });
      }
    }
    setProgress({ done: files.length, total: files.length, current: "", outcomes });
    onDone();
  }
  return { progress, upload: (files: File[]) => void upload(files) };
}

export function AttachmentsPanel({ access, detail, revision, onChange }: DetailProps) {
  const command = useCommand(onChange);
  const [unmatched, setUnmatched] = useState(false);
  const { progress, upload } = useUpload(access.token, detail.year, onChange);
  const { data, error } = useResource<{ items: ScarichiAttachment[] }>(access.token, `/years/${detail.year}/attachments`, revision);
  const rows = (data?.items ?? []).filter((row) => !unmatched || row.tax_code === null);
  const uploading = progress !== null && progress.done < progress.total;
  return <Card title="Allegati">
    <ErrorNote error={command.error ?? error} />
    <p className="text-sm text-slate-600">Planimetrie e dettagli aree in PDF o ZIP. Si caricano una volta sola e valgono per gli avvisi di tutti gli anni. Un file nuovo con lo stesso nome sostituisce il precedente. GAIA abbina il dettaglio leggendo il CF/P.IVA e la mappa dal nome del file; i casi incerti restano da assegnare.</p>
    {access.canManage && <UploadBox disabled={uploading} onFiles={upload} />}
    {progress && <UploadProgress progress={progress} />}
    <label className="text-sm"><input type="checkbox" checked={unmatched} onChange={() => setUnmatched(!unmatched)} /> Solo non abbinati</label>
    {data && <Table head={["File", "Contribuente", "Tipo", "Pagine", "Abbinamento", "Azioni"]}>
      {rows.map((row) => <AttachmentRow key={row.id} row={row} token={access.token} payers={access.canManage ? detail.payer_rows : null} command={command} />)}
    </Table>}
    {data && rows.length === 0 && <p className="text-sm text-slate-500">Nessun allegato.</p>}
  </Card>;
}

function UploadBox({ disabled, onFiles }: { disabled: boolean; onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false);
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    if (!disabled) onFiles(Array.from(event.dataTransfer.files));
  }
  return <div data-testid="upload-drop" onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
    className={`rounded-xl border-2 border-dashed p-4 text-sm ${over ? "border-emerald-500 bg-emerald-50" : "border-slate-300"}`}>
    <label>Trascina qui i file o selezionali (PDF o ZIP, uno per richiesta, massimo 120 MB ciascuno)
      <input type="file" multiple accept=".pdf,.zip,application/pdf,application/zip" disabled={disabled} className="mt-2 block"
        onChange={(event) => { onFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
    </label>
  </div>;
}

function UploadProgress({ progress }: { progress: Progress }) {
  const failed = progress.outcomes.filter((outcome) => outcome.error);
  return <div className="space-y-1 text-sm">
    <p role="status">{progress.done < progress.total
      ? `Caricamento ${progress.done + 1} di ${progress.total}: ${progress.current}`
      : `Caricati ${progress.total} file: ${progress.outcomes.length - failed.length} PDF registrati, ${failed.length} errori.`}</p>
    {failed.length > 0 && <ul role="alert" className="list-disc pl-5 text-rose-800">{failed.map((outcome, index) => <li key={index}>{outcome.filename}: {outcome.error}</li>)}</ul>}
  </div>;
}

function AttachmentRow({ row, token, payers, command }: { row: ScarichiAttachment; token: string; payers: ScarichiPayer[] | null; command: Command }) {
  const [mode, setMode] = useState<"assign" | "withdraw" | null>(null);
  const send = (action: () => Promise<unknown>) => void command.run(async () => { await action(); setMode(null); });
  return <tr>
    <td>{row.filename}{row.source_archive && <small className="block">da {row.source_archive}</small>}</td>
    <td>{row.tax_code ?? <span className="text-amber-700">Non abbinato</span>}</td>
    <td>{KINDS[row.kind]}</td>
    <td>{row.pages}</td>
    <td>{row.match_method ? METHODS[row.match_method] ?? row.match_method : "—"}{row.match_note && <small className="block">{row.match_note}</small>}</td>
    <td><div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => previewScarichi(token, `/attachments/${row.id}/pdf`))}>Anteprima</button>
      {payers && mode === null && <>
        <button type="button" className="btn-secondary" onClick={() => setMode("assign")}>Assegna</button>
        <button type="button" className="btn-secondary" onClick={() => setMode("withdraw")}>Ritira</button>
      </>}
      {payers && mode === "assign" && <AssignForm row={row} payers={payers} busy={command.busy} onCancel={() => setMode(null)}
        onSave={(body) => send(() => sendScarichi(token, "PUT", `/attachments/${row.id}`, body))} />}
      {mode === "withdraw" && <>
        <button type="button" className="btn-primary" disabled={command.busy} onClick={() => send(() => sendScarichi(token, "DELETE", `/attachments/${row.id}`))}>Conferma ritiro</button>
        <button type="button" className="btn-secondary" onClick={() => setMode(null)}>Chiudi</button>
      </>}
    </div></td>
  </tr>;
}

function AssignForm({ row, payers, busy, onSave, onCancel }: {
  row: ScarichiAttachment; payers: ScarichiPayer[]; busy: boolean; onSave: (body: { tax_code: string | null; kind: AttachmentKind }) => void; onCancel: () => void;
}) {
  const [taxCode, setTaxCode] = useState(row.tax_code ?? "");
  const [kind, setKind] = useState<AttachmentKind>(row.kind);
  return <span className="inline-flex flex-wrap items-center gap-2">
    <select aria-label={`Contribuente per ${row.filename}`} className="form-control w-56" value={taxCode} onChange={(event) => setTaxCode(event.target.value)}>
      <option value="">Nessuno (non abbinato)</option>
      {payers.map((payer) => <option key={payer.tax_code} value={payer.tax_code}>{payer.name} ({payer.tax_code})</option>)}
    </select>
    <select aria-label={`Tipo per ${row.filename}`} className="form-control w-40" value={kind} onChange={(event) => setKind(event.target.value as AttachmentKind)}>
      {Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
    <button type="button" className="btn-primary" disabled={busy} onClick={() => onSave({ tax_code: taxCode || null, kind })}>Salva abbinamento</button>
    <button type="button" className="btn-secondary" onClick={onCancel}>Chiudi</button>
  </span>;
}
