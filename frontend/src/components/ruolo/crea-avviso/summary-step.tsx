"use client";

import Link from "next/link";
import { useState } from "react";

import { downloadCreaAvvisoDocument, sendCreaAvviso } from "@/lib/ruolo-crea-avviso-api";
import type { DraftIn, DraftOut } from "@/types/ruolo-crea-avviso";

import { PreviewTable } from "./preview-table";
import { Card, decimal, ErrorNote, errorMessage, euro, type Access } from "./shared";
import { subjectCode } from "./subject-step";

type Props = {
  access: Access;
  body: DraftIn;
  draftId: string | null;
  preview: DraftOut;
  onSaved: (draft: DraftOut) => void;
  onConfirmed: (draft: DraftOut) => void;
};

export function SummaryStep({ access, body, draftId, preview, onSaved, onConfirmed }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function save(): Promise<DraftOut> {
    const draft = draftId
      ? await sendCreaAvviso<DraftOut>(access.token, "PUT", `/bozze/${draftId}`, body)
      : await sendCreaAvviso<DraftOut>(access.token, "POST", "/bozze", body);
    onSaved(draft);
    return draft;
  }

  const saveDraft = () => run(async () => { await save(); setNotice("Bozza salvata."); });
  const confirm = () => run(async () => {
    setAsking(false);
    const draft = await save();
    onConfirmed(await sendCreaAvviso<DraftOut>(access.token, "POST", `/bozze/${draft.id}/conferma`));
  });

  return <Card title="Riepilogo">
    <SummaryHeader draft={preview} />
    <PreviewTable draft={preview} />
    <ErrorNote error={error} />
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    {access.canManage
      ? <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={busy} onClick={saveDraft}>Salva bozza</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => setAsking(true)}>Conferma ed emetti</button>
      </div>
      : <p className="text-sm text-slate-600">Consultazione: il salvataggio e l&apos;emissione richiedono l&apos;abilitazione alla gestione dei tributi.</p>}
    {asking && <ConfirmDialog busy={busy} onConfirm={confirm} onCancel={() => setAsking(false)} />}
  </Card>;
}

function SummaryHeader({ draft }: { draft: DraftOut }) {
  return <dl className="grid gap-2 text-sm md:grid-cols-3">
    <div><dt className="text-slate-500">Contribuente</dt><dd>{draft.subject.display_name} ({subjectCode(draft.subject)})</dd></div>
    <div><dt className="text-slate-500">Anno tributario</dt><dd>{draft.anno_tributario}</dd></div>
    <div><dt className="text-slate-500">Aliquote 0648 / 0985</dt><dd>{decimal(draft.aliquota_0648, 8)} / {decimal(draft.aliquota_0985, 8)}</dd></div>
  </dl>;
}

function ConfirmDialog({ busy, onConfirm, onCancel }: { busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  return <div role="dialog" aria-label="Conferma emissione" className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
    <p>La conferma scrive l&apos;avviso nel ruolo, assegna il numero avviso GAIA, genera PDF e bollettino e lo registra nel Registro avvisi. L&apos;operazione non si annulla da questa pagina.</p>
    <div className="flex gap-2">
      <button type="button" className="btn-primary" disabled={busy} onClick={onConfirm}>Emetti l&apos;avviso</button>
      <button type="button" className="btn-secondary" onClick={onCancel}>Annulla</button>
    </div>
  </div>;
}

export function documentName(draft: DraftOut): string {
  return `avviso-${draft.notice_number ?? draft.id}.pdf`;
}

export function ConfirmedPanel({ access, draft, onNew }: { access: Access; draft: DraftOut; onNew: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const download = () => downloadCreaAvvisoDocument(access.token, String(draft.id), documentName(draft))
    .catch((failure: unknown) => setError(errorMessage(failure)));
  return <Card title="Avviso emesso">
    <p className="text-sm text-slate-700">
      Avviso n. <strong>{draft.notice_number ?? "—"}</strong> (CNC {draft.codice_cnc ?? "—"}) per {draft.subject.display_name}, anno {draft.anno_tributario}: totale {euro(draft.totale)}.
    </p>
    <ErrorNote error={error} />
    <div className="flex flex-wrap gap-2">
      {draft.document_available && <button type="button" className="btn-primary" onClick={download}>Scarica PDF</button>}
      {draft.avviso_id && <Link className="btn-secondary" href={`/ruolo/avvisi/${draft.avviso_id}`}>Apri l&apos;avviso</Link>}
      <button type="button" className="btn-secondary" onClick={onNew}>Crea un altro avviso</button>
    </div>
  </Card>;
}
