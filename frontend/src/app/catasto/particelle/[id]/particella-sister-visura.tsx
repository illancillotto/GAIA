import { useContext, useEffect, useState } from "react";

import { request } from "@/lib/api/core";
import { getStoredAccessToken } from "@/lib/auth";
import { formatDateTime } from "@/lib/presentation";

import { VisuraPanelContext } from "./particella-visura-panel";

type SisterVisura = { id: string; created_at: string };

function useParticellaVisura(particellaId: string) {
  const [visura, setVisura] = useState<SisterVisura | string | null>("");
  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;

    const controller = new AbortController();
    void request<SisterVisura | null>(`/catasto/particelle/${particellaId}/visura-sister`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).catch(() => "Archivio visure non disponibile.").then((document) => {
      if (!controller.signal.aborted) setVisura(document);
    });
    return () => controller.abort();
  }, [particellaId]);
  return visura;
}

export function ParticellaSisterVisura({ particellaId }: { particellaId: string }) {
  const visura = useParticellaVisura(particellaId);
  const panel = useContext(VisuraPanelContext)!;
  if (typeof visura === "string") return <span className="text-sm text-amber-800" role="status">{visura}</span>;
  if (visura === null) return <p className="text-sm text-gray-600">Nessuna visura archiviata per questa particella.</p>;
  const open = panel.documentId === visura.id;
  return (
    <section className="w-full sm:w-auto" aria-label="Visura Sister">
      <button type="button" className="btn-secondary min-h-11" aria-controls={panel.panelId} aria-expanded={open} onClick={() => panel.toggle(visura.id)}>
        {open ? "Chiudi visura PDF" : "Apri visura PDF"}
      </button>
      <p className="mt-1 text-xs text-gray-600">SISTER · Archiviata il {formatDateTime(visura.created_at)}</p>
    </section>
  );
}
