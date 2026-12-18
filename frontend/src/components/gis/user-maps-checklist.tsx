"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { getGisUserMaps, updateGisUserMaps } from "@/lib/api/gis-user-maps";
import { getStoredAccessToken } from "@/lib/auth";
import type { ApplicationUser } from "@/types/api";
import type { GisUserMap, GisUserMaps, GisUserMapsChange } from "@/types/gis-user-maps";

type MapsUser = Pick<ApplicationUser, "id" | "username" | "full_name" | "is_active" | "module_gis">;
type SaveMaps = (change: GisUserMapsChange, done: string) => Promise<void>;

function personName(user: MapsUser): string {
  return user.full_name?.trim() || user.username;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Operazione non riuscita. Riprova.";
}

/** Ogni spunta si salva subito: non c'è un secondo pulsante da ricordare. */
function useUserMaps(user: MapsUser, onSaved?: () => void) {
  const [maps, setMaps] = useState<GisUserMaps | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setMaps(null);
    setMessage(null);
    setError(null);
    getGisUserMaps(getStoredAccessToken()!, user.id)
      .then((result) => {
        if (!cancelled) setMaps(result);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(errorText(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, [user.id, user.is_active, user.module_gis]);

  const save: SaveMaps = async (change, done) => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      setMaps(await updateGisUserMaps(getStoredAccessToken()!, user.id, change));
      setMessage(done);
      onSaved?.();
    } catch (saveError) {
      setError(errorText(saveError));
    } finally {
      setBusy(false);
    }
  };

  return { maps, message, error, busy, save };
}

export function UserMapsChecklist({ user, onSaved }: { user: MapsUser; onSaved?: () => void }) {
  const { maps, message, error, busy, save } = useUserMaps(user, onSaved);
  const name = personName(user);
  return (
    <section aria-label={`Mappe di ${name}`}>
      <h3 className="text-base font-semibold text-gray-900">Quali mappe può vedere {name}?</h3>
      <p className="mt-1 text-sm text-gray-600">Metti la spunta alle mappe da mostrare. Si salva da solo.</p>
      {error ? <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
      {message ? <p className="mt-3 rounded-xl border border-[#bcd6c2] bg-[#edf8ef] px-3 py-2 text-sm font-medium text-[#1D4E35]" role="status">{message}</p> : null}
      {maps ? <MapsForm maps={maps} name={name} busy={busy} save={save} /> : null}
      {!maps && !error ? <p className="mt-3 text-sm text-gray-500" role="status">Caricamento mappe...</p> : null}
    </section>
  );
}

function MapsForm({ maps, name, busy, save }: { maps: GisUserMaps; name: string; busy: boolean; save: SaveMaps }) {
  const disabled = busy || !maps.can_receive_maps;
  const consorzio = maps.items.filter((map) => map.group === "consorzio");
  const others = maps.items.filter((map) => map.group === "regione");
  const missing = consorzio.filter((map) => !map.visible && !map.personal_data);
  const rows = (items: GisUserMap[]) =>
    items.map((map) => <MapRow key={map.layer_id} map={map} name={name} disabled={disabled || map.locked} save={save} />);

  return (
    <div className="mt-4 space-y-4">
      {maps.can_receive_maps ? null : (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Prima serve il modulo GIS: apri la <Link className="font-semibold underline" href={`/gaia/users?userId=${maps.user_id}`}>scheda utente</Link>, vai in «Moduli e permessi», attiva GIS e salva.
        </p>
      )}
      {missing.length > 0 ? (
        <button
          className="btn-primary"
          type="button"
          disabled={disabled}
          onClick={() => void save({ grant: missing.map((map) => map.layer_id) }, `Salvato: ${name} ora vede tutte le mappe di base.`)}
        >
          Dai tutte le mappe di base
        </button>
      ) : null}
      <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white" aria-label="Mappe del Consorzio">{rows(consorzio)}</ul>
      {others.length > 0 ? (
        <details className="rounded-2xl border border-gray-200 bg-white">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-gray-700">Altre mappe: Regione e Catasto ufficiale ({others.length})</summary>
          <ul className="divide-y divide-gray-100 border-t border-gray-100" aria-label="Altre mappe">{rows(others)}</ul>
        </details>
      ) : null}
      <p className="text-sm text-gray-600">
        Per vederle, {name} entra in <strong>Catalogo mappe</strong> e preme <strong>Apri in QGIS</strong>. Se aveva già il file, deve scaricarlo di nuovo.
      </p>
    </div>
  );
}

function MapRow({ map, name, disabled, save }: { map: GisUserMap; name: string; disabled: boolean; save: SaveMaps }) {
  const [asking, setAsking] = useState(false);

  function grant() {
    setAsking(false);
    void save({ grant: [map.layer_id] }, `Salvato: ${name} ora vede «${map.title}».`);
  }

  function toggle() {
    if (map.visible) void save({ revoke: [map.layer_id] }, `Salvato: ${name} non vede più «${map.title}».`);
    else if (map.personal_data) setAsking(true);
    else grant();
  }

  return (
    <li>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2">
        <input className="h-5 w-5 shrink-0 accent-[#1D4E35]" type="checkbox" aria-label={map.title} checked={map.visible} disabled={disabled} onChange={toggle} />
        <span className="flex-1 text-sm text-gray-900">{map.title}</span>
        {map.personal_data ? <MapNote className="bg-amber-100 text-amber-900">Nomi e codici fiscali</MapNote> : null}
        {map.locked ? <MapNote className="bg-gray-100 text-gray-600">La vede già per il suo ruolo</MapNote> : null}
      </label>
      {asking ? (
        <div className="mx-4 mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3" role="group" aria-label="Conferma dati personali">
          <p className="text-sm text-amber-950">Questa mappa mostra nomi e codici fiscali. Vuoi darla a {name}?</p>
          <div className="mt-2 flex gap-2">
            <button className="btn-primary" type="button" onClick={grant}>Sì, dai la mappa</button>
            <button className="btn-secondary" type="button" onClick={() => setAsking(false)}>No</button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function MapNote({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs ${className}`}>{children}</span>;
}
