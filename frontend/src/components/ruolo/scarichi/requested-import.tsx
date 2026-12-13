"use client";

import { useState, type ChangeEvent } from "react";

import { downloadScarichi, uploadScarichi } from "@/lib/ruolo-scarichi-api";
import type { RequestedPreview, RequestedStatus } from "@/types/ruolo-scarichi";
import { ErrorNote, euro, Table, useCommand } from "./shared";

const STATUS: Record<RequestedStatus, string> = { rejected: "Scartata", conflict: "In conflitto", valid: "Da registrare", equal: "Già uguale" };

/** The same file is sent twice: the server writes only if its hash matches the preview. */
export function RequestedImport({ token, onChange }: { token: string; onChange: () => void }) {
  const command = useCommand(onChange);
  const [pending, setPending] = useState<{ file: File; preview: RequestedPreview } | null>(null);
  const [saved, setSaved] = useState<number | null>(null);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    // Allows choosing the same file again after a correction.
    event.target.value = "";
    setPending(null);
    setSaved(null);
    void command.run(async () => setPending({ file, preview: await uploadScarichi<RequestedPreview>(token, "/requested/preview", file) }));
  }

  function confirm(file: File, sha256: string) {
    void command.run(async () => {
      const result = await uploadScarichi<RequestedPreview>(token, "/requested/confirm", file, { sha256 });
      setPending(null);
      setSaved(result.counts.valid);
    });
  }

  return <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
    <legend className="px-1 text-sm font-medium">Importi già richiesti</legend>
    <p className="text-xs text-slate-500">Carica gli avvisi emessi in passato: GAIA non li chiederà di nuovo.</p>
    <ErrorNote error={command.error} />
    <div className="flex flex-wrap items-end gap-3">
      <label className="block text-sm">File degli importi (.xlsx o .csv)
        <input type="file" accept=".xlsx,.csv" disabled={command.busy} className="mt-1 block" onChange={choose} />
      </label>
      <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => downloadScarichi(token, "/requested/template.xlsx", "importi_scarichi_richiesti.xlsx"))}>Scarica modello</button>
    </div>
    {saved !== null && <p role="status" className="text-sm">Importi registrati: {saved}.</p>}
    {pending && <Preview {...pending} busy={command.busy} onConfirm={() => confirm(pending.file, pending.preview.sha256)} />}
  </fieldset>;
}

function Preview({ file, preview, busy, onConfirm }: { file: File; preview: RequestedPreview; busy: boolean; onConfirm: () => void }) {
  const { counts, rows, sha256, total } = preview;
  const wrong = counts.rejected + counts.conflict;
  return <div className="space-y-3">
    <p className="text-sm">{file.name}: {counts.valid} da registrare ({euro(total)}), {counts.equal} già uguali, {counts.conflict} in conflitto, {counts.rejected} scartate.</p>
    <p className="break-all text-xs text-slate-500">SHA-256: {sha256}</p>
    {wrong > 0 && <p className="text-sm text-amber-800">Correggi il file e ricaricalo. I valori in conflitto si modificano dalla scheda contribuente.</p>}
    <Table head={["Riga", "Esito", "Contribuente", "Anno", "Importo", "Riferimento", "Motivo"]}>
      {rows.map((row) => <tr key={row.row}>
        <td>{row.row}</td><td>{STATUS[row.status]}</td><td>{row.name}<br /><small>{row.tax_code}</small></td><td>{row.year}</td><td>{euro(row.amount)}</td><td>{row.reference}</td><td>{row.message}</td>
      </tr>)}
    </Table>
    <button type="button" className="btn-primary" disabled={busy || wrong > 0 || counts.valid === 0} onClick={onConfirm}>Registra {counts.valid} importi</button>
  </div>;
}
