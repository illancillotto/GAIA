"use client";

import { useEffect, useState } from "react";

import { downloadCatastoDocumentBlob } from "@/lib/api";

export type DocumentoDaVedere = { id: string; descrizione: string };

type Props = { token: string; documento: DocumentoDaVedere; onClose: () => void };

type Stato = { url: string | null; errore: string | null };

/** Anteprima della visura senza lasciare la mappa: il PDF arriva dall'archivio documenti del Catasto. */
export function VerificaDocumentoModal({ token, documento, onClose }: Props) {
  const stato = usePdf(token, documento.id);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={documento.descrizione}
        className="flex h-[min(860px,92vh)] w-[min(960px,96vw)] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2">
          <h3 className="truncate text-sm font-bold text-slate-900">{documento.descrizione}</h3>
          <div className="flex items-center gap-2">
            {stato.url ? (
              <a className="text-sm font-semibold text-emerald-800 underline" href={stato.url} download={`${documento.descrizione}.pdf`}>
                Scarica
              </a>
            ) : null}
            <button type="button" aria-label="Chiudi il documento" className="rounded-full p-1 text-slate-500 hover:bg-slate-100" onClick={onClose}>
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        </header>
        {stato.url ? (
          <iframe className="min-h-0 flex-1 bg-slate-50" src={stato.url} title={documento.descrizione} />
        ) : (
          <p role={stato.errore ? "alert" : "status"} className={`p-4 text-sm ${stato.errore ? "text-red-700" : "text-slate-600"}`}>
            {stato.errore ?? "Caricamento del documento…"}
          </p>
        )}
      </div>
    </div>
  );
}

function usePdf(token: string, id: string): Stato {
  const [stato, setStato] = useState<Stato>({ url: null, errore: null });
  useEffect(() => {
    let url: string | null = null;
    let active = true;
    setStato({ url: null, errore: null });
    downloadCatastoDocumentBlob(token, id)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setStato({ url, errore: null });
      })
      .catch(() => {
        if (active) setStato({ url: null, errore: "Documento non disponibile: il file potrebbe non essere più in archivio." });
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [token, id]);
  return stato;
}
