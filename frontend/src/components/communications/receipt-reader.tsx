"use client";

import { useEffect, useState } from "react";

import { communications } from "@/lib/communications-api";

type Certificate = {
  sender: string | null; recipient: string | null; subject: string | null; provider: string | null; day: string | null;
  time: string | null; identifier: string | null; error: string | null; receipt_type: string | null;
};
type Content = { certificate: Certificate | null; text: string | null; files: { name: string; fingerprint: string | null }[] };
type Props = { token: string; messageId: string; receiptId: string; title: string };

/** What the receipt says, as plain text: the proof stays the signed original. */
export function ReceiptReader({ token, messageId, receiptId, title }: Props) {
  const [content, setContent] = useState<Content | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    communications<Content>(token, `/messages/${messageId}/receipts/${receiptId}/content`, undefined, "GET", controller.signal)
      .then(value => { if (!controller.signal.aborted) setContent(value); })
      .catch(() => { if (!controller.signal.aborted) setError("Lettura della ricevuta non riuscita: scarica l’originale."); });
    return () => controller.abort();
  }, [token, messageId, receiptId]);
  if (error) return <p role="alert">{error}</p>;
  if (!content) return <p role="status">Apertura della ricevuta…</p>;
  return <section aria-label={`Contenuto: ${title}`} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
    {content.certificate && <CertificateData value={content.certificate} />}
    {content.files.length > 0 && <SentFiles files={content.files} />}
    {content.text
      ? <details open={!content.certificate}><summary className="cursor-pointer font-medium">Testo del gestore</summary>
        <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words font-sans text-slate-700">{content.text}</pre></details>
      : !content.certificate && <p>La ricevuta non contiene un testo leggibile: scarica l’originale.</p>}
  </section>;
}

function CertificateData({ value }: { value: Certificate }) {
  const rows: [string, string | null][] = [
    ["Data e ora", [value.day, value.time].filter(Boolean).join(" alle ") || null],
    ["Da", value.sender], ["A", value.recipient], ["Oggetto", value.subject], ["Errore", value.error],
    ["Gestore", value.provider], ["Tipo di ricevuta", value.receipt_type], ["Identificativo", value.identifier],
  ];
  return <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[9rem_1fr]">
    {rows.filter(([, text]) => text).map(([label, text]) => <div key={label} className="contents">
      <dt className="text-slate-500">{label}</dt><dd className="min-w-0 break-words text-slate-900">{text}</dd>
    </div>)}
  </dl>;
}

function SentFiles({ files }: { files: Content["files"] }) {
  return <div>
    <p className="font-medium">File della PEC citati nella ricevuta</p>
    <ul className="mt-1 space-y-1">{files.map(file => <li key={file.name} className="break-words">{file.name}
      {file.fingerprint && <small className="block break-all text-slate-500">impronta {file.fingerprint}</small>}</li>)}</ul>
  </div>;
}
