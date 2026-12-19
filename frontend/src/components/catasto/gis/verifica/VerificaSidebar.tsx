"use client";

import { useCallback, useEffect, useState } from "react";

import { useAppShellContext } from "@/components/layout/app-shell-context";

import type { VerificaTerritoriale } from "./use-verifica-territoriale";
import { useVerificaCoda } from "./use-verifica-coda";
import { VerificaContatori, VerificaElencoParticelle, VerificaFiltriForm, VerificaLegenda } from "./VerificaCoda";
import { VerificaWizard } from "./VerificaWizard";

type SidebarProps = {
  token: string | null;
  verifica: VerificaTerritoriale;
  /** Particella scelta sulla mappa: apre la scheda di verifica. */
  selectedId: string | null;
  onFocus: (geojson: GeoJSON.FeatureCollection) => void;
};

/** Nome dell'utente collegato, preso dall'elenco operatori del Catasto quando c'è. */
export function useOperatoreCollegato(operatori: Array<{ id: number; nome: string }>): string {
  const { currentUser } = useAppShellContext();
  if (!currentUser) return "";
  return operatori.find((item) => item.id === currentUser.id)?.nome ?? currentUser.username;
}

export function usePermessiVerifica() {
  const { currentUser, grantedSectionKeys } = useAppShellContext();
  const all = currentUser?.role === "super_admin";
  const has = (key: string) => all || grantedSectionKeys.includes(key);
  return {
    lettura: has("catasto.verifiche"),
    scrittura: has("catasto.verifiche.manage"),
    pratiche: has("ruolo.tributi.manage_status"),
  };
}

/** Il pannello di sinistra della pagina GIS: coda di verifica e scheda guidata. */
export function VerificaSidebar({ token, verifica, selectedId, onFocus }: SidebarProps) {
  const permessi = usePermessiVerifica();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const coda = useVerificaCoda(token, verifica.open, verifica.filtri, page, verifica.revision);
  const operatore = useOperatoreCollegato(coda.operatori);

  useEffect(() => {
    if (selectedId && verifica.open) setActiveId(selectedId);
  }, [selectedId, verifica.open]);

  const focusGeometry = useCallback(
    (geometry: GeoJSON.Geometry) => onFocus({ type: "FeatureCollection", features: [{ type: "Feature", geometry, properties: {} }] }),
    [onFocus],
  );

  if (!permessi.lettura || !token) return null;
  if (!verifica.open) {
    return (
      <button type="button" onClick={() => verifica.setOpen(true)} className="pointer-events-auto absolute left-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-emerald-900 shadow-lg ring-1 ring-black/10 hover:bg-emerald-50">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">fact_check</span>
        Verifica territoriale
      </button>
    );
  }

  const ids = coda.elenco?.items.map((item) => item.particella_id) ?? [];
  const nextId = activeId ? ids[ids.indexOf(activeId) + 1] : undefined;
  return (
    <aside aria-label="Verifica territoriale" className="pointer-events-auto absolute bottom-3 left-3 top-3 z-20 flex w-[min(360px,calc(100%-1.5rem))] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/10">
      <header className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
        <h2 className="text-sm font-bold text-emerald-950">Verifica territoriale</h2>
        <button type="button" aria-label="Chiudi la verifica territoriale" className="rounded-full p-1 text-slate-500 hover:bg-slate-100" onClick={() => verifica.setOpen(false)}>
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
        </button>
      </header>
      {activeId ? (
        <VerificaWizard
          key={`${activeId}-${verifica.filtri.anno}`}
          token={token}
          particellaId={activeId}
          anno={verifica.filtri.anno}
          operatore={operatore}
          permessi={permessi}
          onClose={() => setActiveId(null)}
          onSaved={verifica.refresh}
          onNext={nextId ? () => setActiveId(nextId) : null}
          onGeometry={focusGeometry}
          onOpen={setActiveId}
        />
      ) : (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
          <VerificaFiltriForm filtri={verifica.filtri} operatori={coda.operatori} onApply={(filtri) => { setPage(1); verifica.setFiltri({ ...filtri }); }} />
          <VerificaContatori riepilogo={coda.riepilogo} />
          <StatoMappa verifica={verifica} />
          <VerificaLegenda colors={verifica.colors} onColor={verifica.setColor} visible={verifica.layerVisible} onVisible={verifica.setLayerVisible} />
          {coda.error ? <p role="alert" className="text-sm text-red-700">{coda.error}</p> : null}
          {coda.loading ? <p role="status" className="text-xs text-slate-500">Aggiornamento…</p> : null}
          <VerificaElencoParticelle elenco={coda.elenco} page={page} onPage={setPage} onOpen={setActiveId} />
        </div>
      )}
    </aside>
  );
}

function StatoMappa({ verifica }: { verifica: VerificaTerritoriale }) {
  if (verifica.layerError) return <p role="alert" className="text-xs text-red-700">{`Colori sulla mappa non disponibili: ${verifica.layerError}`}</p>;
  if (verifica.zoomTooLow) return <p className="text-xs text-slate-500">Avvicina la mappa per vedere i colori della verifica.</p>;
  if (verifica.truncated) return <p className="text-xs text-amber-800">Nella vista ci sono troppe particelle: avvicina la mappa per vederle tutte colorate.</p>;
  return null;
}
