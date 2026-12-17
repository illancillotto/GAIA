"use client";

import { useEffect, useState } from "react";

import { useDialog } from "@/components/ruolo/scarichi/notice-preview";
import { readPostaFile, saveFile, useAction } from "./api";
import { bytes } from "./presentation";
import type { Attachment } from "./types";

type Preview = { name: string; blob: Blob };

function PdfPreview({ name, blob, onClose }: Preview & { onClose: () => void }) {
  const [url, setUrl] = useState("");
  useDialog(onClose);
  useEffect(() => {
    const created = URL.createObjectURL(blob);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [blob]);
  return <div className="fixed inset-0 z-[70] !mt-0 flex items-center justify-center bg-black/45 p-2 sm:p-4">
    <div role="dialog" aria-modal="true" aria-label={name} className="flex h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
        <h2 className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{name}</h2>
        <button type="button" className="btn-secondary" onClick={() => saveFile(blob, name)}>Scarica</button>
        <button type="button" className="btn-primary" autoFocus onClick={onClose}>Chiudi</button>
      </header>
      {url && <iframe title={name} src={url} className="min-h-0 flex-1" />}
    </div>
  </div>;
}

/** A PDF opens here; everything else is only downloaded. */
export function AttachmentList({ messageId, items }: { messageId: string; items: Attachment[] }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const { busy, error, run } = useAction();
  const open = (item: Attachment) => run(async () => {
    const blob = await readPostaFile(`/messaggi/${messageId}/allegati/${item.position}`);
    if (blob.type === "application/pdf") setPreview({ name: item.filename, blob });
    else saveFile(blob, item.filename);
  });
  return <section aria-label="Allegati" className="space-y-2">
    <h3 className="label-caption">Allegati</h3>
    <ul className="flex flex-wrap gap-2">
      {items.map((item) => <li key={item.position} className="max-w-full">
        <button type="button" disabled={busy} className="btn-secondary max-w-full !justify-start text-left" onClick={() => open(item)}>
          <span className="min-w-0 [overflow-wrap:anywhere]">{item.filename}</span>
          <span className="shrink-0 text-xs text-gray-500">{bytes(item.size)}</span>
        </button>
      </li>)}
    </ul>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {preview && <PdfPreview {...preview} onClose={() => setPreview(null)} />}
  </section>;
}
