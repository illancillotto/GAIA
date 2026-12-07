import { createContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { requestBlob } from "@/lib/api/core";
import { getStoredAccessToken } from "@/lib/auth";

type PanelControls = {
  panelId: string;
  documentId: string | null;
  toggle: (id: string) => void;
};

export const VisuraPanelContext = createContext<PanelControls | null>(null);

export function ParticellaVisuraSection({ children }: { children: ReactNode }) {
  const panelId = useId();
  const [documentId, setDocumentId] = useState<string | null>(null);
  function toggle(id: string) {
    setDocumentId((current) => current === id ? null : id);
  }
  return (
    <VisuraPanelContext.Provider value={{ panelId, documentId, toggle }}>
      {children}
      <div id={panelId} hidden={!documentId}>
        {documentId && <VisuraPdfPanel key={documentId} documentId={documentId} />}
      </div>
    </VisuraPanelContext.Provider>
  );
}

function useVisuraPdf(documentId: string) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione scaduta. Accedi di nuovo per aprire la visura.");
      return;
    }
    const controller = new AbortController();
    let objectUrl = "";
    void requestBlob(`/catasto/documents/${documentId}/download`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).then(showPdf, reportError);
    function showPdf(blob: Blob) {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }
    function reportError() {
      if (!controller.signal.aborted) setError("Impossibile caricare il PDF della visura.");
    }
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [documentId]);
  return { url, error };
}

function VisuraPdfPanel({ documentId }: { documentId: string }) {
  const { url, error } = useVisuraPdf(documentId);
  const frame = useRef<HTMLIFrameElement>(null);
  const [fullscreenFailed, setFullscreenFailed] = useState(false);
  async function expandVisura() {
    try {
      await frame.current!.requestFullscreen();
    } catch {
      setFullscreenFailed(true);
    }
  }
  return (
    <section className="panel-card space-y-3" aria-label="Anteprima visura SISTER">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Visura SISTER</h2>
        {url && <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={expandVisura}>Schermo intero</button>
          <a className="btn-secondary" href={url} download={`visura-${documentId}.pdf`}>Scarica PDF</a>
        </div>}
      </div>
      {fullscreenFailed && <p role="status">Schermo intero non disponibile. <a className="underline" href={url} target="_blank" rel="noreferrer">Apri il PDF in una nuova scheda</a></p>}
      {error ? <p role="alert">{error}</p> : url ? (
        <iframe ref={frame} title="PDF della visura SISTER" src={url} className="h-[65vh] w-full rounded-lg border border-stone-200 fullscreen:h-screen" />
      ) : <p role="status">Caricamento della visura…</p>}
    </section>
  );
}
