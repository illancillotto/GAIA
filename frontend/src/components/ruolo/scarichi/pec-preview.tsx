"use client";

import { useEffect, useState } from "react";

import { downloadScarichi, readScarichi } from "@/lib/ruolo-scarichi-api";
import type { PecPackage, PecPreview as Preview, PecPreviewFile, PecTest, PecTestOptions } from "@/types/ruolo-scarichi";
import { megabytes, PecTestDialog } from "./pec-test-dialog";
import { ErrorNote, message, useResource } from "./shared";

// Until a receipt or a failure closes it, a test PEC is looked at again every 10 seconds.
const OPEN = new Set(["queued", "sending", "submitted", "uncertain", "accepted"]);
const POLL_MS = 10_000;
const BLOCKS = "GAIA-BLOCKS/1\n";

/** The text a reader sees: the blocks of a rich message one under the other. */
export function bodyText(body: string): string {
  if (!body.startsWith(BLOCKS)) return body;
  const blocks = JSON.parse(body.slice(BLOCKS.length)) as { text?: string }[];
  return blocks.map((block) => block.text ?? "").filter(Boolean).join("\n\n");
}

/** The tests of the notice, asked again while one is still waiting for its outcome. */
function useTests(token: string, id: string, revision: number) {
  const [tick, setTick] = useState(0);
  const tests = useResource<{ items: PecTest[] }>(token, `/notices/${id}/pec/tests`, revision + tick);
  const waiting = tests.data?.items.some((test) => OPEN.has(test.state)) ?? false;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setTimeout(() => setTick((value) => value + 1), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [waiting, tests.data]);
  return tests;
}

/** «Anteprima PEC»: what the PEC of this notice would carry, and the real test PECs sent so far. */
export function PecPreview({ token, noticeId }: { token: string; noticeId: string }) {
  const [account, setAccount] = useState("");
  const [revision, setRevision] = useState(0);
  const [testing, setTesting] = useState(false);
  const query = account ? `?account_id=${encodeURIComponent(account)}` : "";
  const preview = useResource<Preview>(token, `/notices/${noticeId}/pec/preview${query}`, revision);
  const options = useResource<PecTestOptions>(token, `/notices/${noticeId}/pec/test-options`, revision);
  const tests = useTests(token, noticeId, revision);
  const data = preview.data;
  const sent = () => { setTesting(false); setRevision((value) => value + 1); };
  return <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
    <AccountChoice options={options.data} value={account} onChange={setAccount} />
    <ErrorNote error={preview.error || options.error} />
    {!data && !preview.error && <p role="status" className="text-sm">Preparazione dell&apos;anteprima...</p>}
    {data && <PreviewDetails token={token} preview={data} />}
    {data && options.data && <TestStart preview={data} options={options.data} testing={testing} onStart={() => setTesting(true)} />}
    {data && options.data && testing && <PecTestDialog token={token} preview={data} options={options.data} onCancel={() => setTesting(false)} onSent={sent} />}
    <TestHistory token={token} noticeId={noticeId} tests={tests.data?.items ?? null} error={tests.error} />
  </div>;
}

function AccountChoice({ options, value, onChange }: { options: PecTestOptions | null; value: string; onChange: (value: string) => void }) {
  if (!options || options.accounts.length < 2) return null;
  return <label className="block max-w-md text-sm">Account PEC
    <select className="form-control mt-1 w-full" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Predefinito per gli scarichi</option>
      {options.accounts.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.sender})</option>)}
    </select>
  </label>;
}

function FileRow({ file, label }: { file: PecPreviewFile | { filename: string; size: number; sha256: string }; label: string }) {
  return <li className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-1">
    <span className="min-w-0 break-all"><span className="text-xs text-slate-500">{label}</span> {file.filename}</span>
    <span className="text-xs text-slate-600" title={`SHA-256 ${file.sha256}`}>{megabytes(file.size)}</span>
  </li>;
}

function PreviewDetails({ token, preview }: { token: string; preview: Preview }) {
  const [error, setError] = useState<string | null>(null);
  const { notice, sizes } = preview;
  const zip = preview.package;
  const download = (archive: PecPackage) => {
    setError(null);
    downloadScarichi(token, `/notices/${notice.id}/pec/preview/zip?account_id=${preview.account.id}`, archive.filename).catch((failure) => setError(message(failure)));
  };
  return <section aria-label="Contenuto della PEC" className="space-y-3 text-sm">
    {!notice.frozen && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Avviso in bozza: gli allegati non sono ancora congelati e possono cambiare fino a «Rendi definitivo».</p>}
    <dl className="grid gap-2 sm:grid-cols-2">
      <div><dt className="text-xs text-slate-500">Da</dt><dd className="break-all">{preview.account.name} · {preview.account.sender}</dd></div>
      <div><dt className="text-xs text-slate-500">A (PEC ufficiale, solo informativa)</dt><dd className="break-all">{preview.official_recipient ?? preview.official_recipient_issue}</dd></div>
      <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Oggetto</dt><dd className="break-words font-medium">{preview.subject}</dd></div>
      <div><dt className="text-xs text-slate-500">Testo</dt><dd>{preview.template ? `Messaggio comune, versione ${preview.template.version}` : "Testo proposto, non ancora salvato"}</dd></div>
      <div><dt className="text-xs text-slate-500">Peso del messaggio</dt><dd>{sizes.mime === null ? "Oltre il limite" : megabytes(sizes.mime)} su {megabytes(sizes.max_bytes)}</dd></div>
    </dl>
    <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-sans">{bodyText(preview.body)}</pre>
    <ul aria-label="Allegati della PEC">
      <FileRow file={preview.primary} label="PDF" />
      {zip && <FileRow file={zip} label="ZIP" />}
      {zip?.entries.map((entry) => <FileRow key={entry.position} file={entry} label="nello ZIP" />)}
    </ul>
    {zip && <button type="button" className="btn-secondary" onClick={() => download(zip)}>Scarica lo ZIP</button>}
    {!zip && <p className="text-slate-600">Nessun allegato oltre l&apos;avviso: la PEC parte senza archivio ZIP.</p>}
    <ErrorNote error={error} />
    {preview.blocks.length > 0 && <ul aria-label="Cosa blocca la prova" className="list-disc space-y-1 pl-5 text-amber-900">{preview.blocks.map((text) => <li key={text}>{text}</li>)}</ul>}
  </section>;
}

function TestStart({ preview, options, testing, onStart }: { preview: Preview; options: PecTestOptions; testing: boolean; onStart: () => void }) {
  const blocked = !preview.template || preview.sizes.mime === null;
  const reason = options.reason ?? (blocked ? "Risolvi prima i punti indicati sopra." : null);
  return <div className="space-y-1">
    <button type="button" className="btn-primary" disabled={reason !== null || testing} onClick={onStart}>Invia una PEC di prova</button>
    {reason && <p className="text-sm text-slate-600">Prova non disponibile: {reason}</p>}
  </div>;
}

function TestHistory({ token, noticeId, tests, error }: { token: string; noticeId: string; tests: PecTest[] | null; error: string | null }) {
  return <section aria-label="PEC di prova inviate" className="space-y-2 text-sm">
    <h3 className="font-semibold">PEC di prova</h3>
    <ErrorNote error={error} />
    {tests?.length === 0 && <p className="text-slate-600">Nessuna PEC di prova per questo avviso.</p>}
    <ul className="space-y-2">{tests?.map((test) => <TestRow key={test.id} token={token} noticeId={noticeId} test={test} />)}</ul>
  </section>;
}

function TestRow({ token, noticeId, test }: { token: string; noticeId: string; test: PecTest }) {
  const [detail, setDetail] = useState<PecTest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = () => {
    setError(null);
    readScarichi<PecTest>(token, `/notices/${noticeId}/pec/tests/${test.id}`).then(setDetail, (failure: unknown) => setError(message(failure)));
  };
  return <li className="rounded-lg border border-slate-200 p-2">
    <p className="flex flex-wrap justify-between gap-2">
      <span>{new Date(test.created_at).toLocaleString("it-IT")} · {test.actor} · {test.recipient}</span>
      <strong>{test.state_label}{test.error_code && ` (${test.error_code})`}</strong>
    </p>
    <button type="button" className="text-sm underline" onClick={open}>Ricevute</button>
    <ErrorNote error={error} />
    {detail && <ul aria-label="Ricevute della prova" className="mt-1 list-disc pl-5">
      {detail.receipts?.length ? detail.receipts.map((row) => <li key={row.id}>{row.kind} · {new Date(row.occurred_at ?? row.created_at).toLocaleString("it-IT")}</li>) : <li>Nessuna ricevuta finora.</li>}
    </ul>}
  </li>;
}
