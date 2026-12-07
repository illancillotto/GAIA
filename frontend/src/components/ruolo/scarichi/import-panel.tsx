"use client";

import { useState } from "react";

import { downloadScarichi, readScarichi, sendScarichi, uploadScarichi } from "@/lib/ruolo-scarichi-api";
import type { ImportPreview } from "@/types/ruolo-scarichi";
import { Card, ErrorNote, euro, ReasonButton, squareMetres, statusLabel, Table, useCommand } from "./shared";
import type { DetailProps } from "./year-detail";

const SEVERITY: Record<string, string> = { error: "Errore", warning: "Da controllare", info: "Nota" };

export function ImportPanel({ access, detail, onChange }: DetailProps) {
  const command = useCommand(onChange);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const load = (action: () => Promise<ImportPreview>) => void command.run(async () => setPreview(await action()));
  const post = (verb: string, body?: unknown) => load(() => sendScarichi(access.token, "POST", `/imports/${preview?.id}/${verb}`, body));
  const errors = preview?.anomalies.filter((item) => item.severity === "error").length;
  return <Card title={`Importazione Excel ${detail.year}`}>
    <ErrorNote error={command.error} />
    {access.canManage && <label className="block text-sm">File del riparto (.xlsx)
      <input type="file" accept=".xlsx" disabled={command.busy} className="mt-1 block" onChange={(event) => { const file = event.target.files?.[0]; if (file) load(() => uploadScarichi(access.token, `/years/${detail.year}/imports`, file)); }} />
    </label>}
    <ul className="text-sm">{detail.imports.map((item) => <li key={item.id}><button type="button" className="underline" onClick={() => load(() => readScarichi(access.token, `/imports/${item.id}`))}>{item.filename}</button> · {statusLabel(item.status)}</li>)}</ul>
    {preview && <div className="space-y-3">
      <p className="text-sm">Foglio «{preview.sheet}»: {preview.areas} superfici, {preview.payers} contribuenti, {squareMetres(preview.surface)}. Importo nel file: {euro(preview.suggested_amount)}. Stato: {statusLabel(preview.status)}.</p>
      {preview.anomalies.length > 0 && <Table head={["Gravità", "Riga", "Segnalazione"]}>
        {preview.anomalies.map((item, index) => <tr key={index}><td>{SEVERITY[item.severity]}</td><td>{item.row ?? "—"}</td><td>{item.message}</td></tr>)}
      </Table>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={command.busy} onClick={() => void command.run(() => downloadScarichi(access.token, `/imports/${preview.id}/anomalies.csv`, `anomalie_${detail.year}.csv`))}>Scarica anomalie</button>
        {access.canManage && preview.status !== "confirmed" && <button type="button" className="btn-primary" disabled={command.busy || errors !== 0} onClick={() => post("confirm")}>Conferma importazione</button>}
        {access.canApprove && preview.status === "confirmed" && <ReasonButton label="Annulla importazione" busy={command.busy} onConfirm={(reason) => post("rollback", { reason })} />}
      </div>
    </div>}
  </Card>;
}
