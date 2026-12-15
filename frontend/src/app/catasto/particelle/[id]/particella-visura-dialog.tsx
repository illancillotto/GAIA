"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { downloadCatastoDocumentBlob } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";

type PdfState = { url: string | null; failed: boolean };

function usePdfObjectUrl(documentId: string): PdfState {
  const [state, setState] = useState<PdfState>({ url: null, failed: false });

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) {
      setState({ url: null, failed: true });
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    downloadCatastoDocumentBlob(token, documentId)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, failed: false });
      })
      .catch(() => { if (active) setState({ url: null, failed: true }); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [documentId]);

  return state;
}

/** Visura PDF aperta sopra la scheda della particella, senza lasciare la pagina. */
export function ParticellaVisuraDialog({ documentId, title, onClose }: { documentId: string; title: string; onClose: () => void }) {
  const pdf = usePdfObjectUrl(documentId);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {pdf.url ? <a className="btn-secondary" href={pdf.url} download="visura.pdf">Scarica</a> : null}
            <Link className="btn-secondary" href={`/catasto/documents/${documentId}`} target="_blank" rel="noreferrer">Apri in una nuova scheda</Link>
            <button type="button" className="btn-primary" onClick={onClose} autoFocus>Chiudi</button>
          </div>
        </div>
        <div className="min-h-0 flex-1 bg-gray-50">
          {pdf.url ? (
            <iframe className="h-full w-full" src={pdf.url} title={title} />
          ) : (
            <p className="p-6 text-sm text-gray-600" role="status">{pdf.failed ? "Impossibile caricare la visura. Prova ad aprirla in una nuova scheda." : "Caricamento della visura…"}</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Pulsante «Apri visura PDF»: apre la visura nella finestra sopra la scheda. */
export function ParticellaVisuraButton({ documentId, title }: { documentId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>Apri visura PDF</button>
      {open ? <ParticellaVisuraDialog documentId={documentId} title={title} onClose={close} /> : null}
    </>
  );
}
