"use client";

import { useState } from "react";

import { getGisOgcPoc } from "@/lib/api/gis";
import type { GisOgcPocResponse } from "@/types/gis";

import { QgisOpenCard } from "../qgis-open-card";

export function GisQgisTools({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ogc, setOgc] = useState<GisOgcPocResponse | null>(null);

  async function inspectOgc() {
    setBusy(true);
    setError(null);
    try {
      setOgc(await getGisOgcPoc(token));
    } catch (ogcError) {
      setError(ogcError instanceof Error ? ogcError.message : "Piano OGC non disponibile");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
    <QgisOpenCard token={token} />
    <section className="rounded-[28px] border border-[#c9d6c8] bg-[#17231d] p-5 text-white shadow-xl sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#c6ddbd]">Solo utenti tecnici</p>
      <h3 className="mt-2 text-2xl font-semibold">Servizi OGC</h3>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-[#dce8db]">Il piano OGC è informativo e mantiene WMS/WFS in sola lettura.</p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <button className="btn-secondary" type="button" disabled={busy} onClick={() => void inspectOgc()}>{busy ? "Verifica..." : "Verifica piano OGC"}</button>
      </div>
      {error ? <p className="mt-4 rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800" role="alert">{error}</p> : null}
      {ogc ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-3" role="status">
          <QgisFact label="Server consigliato" value={ogc.recommended_server} />
          <QgisFact label="Mappe pubblicabili" value={String(ogc.publishable_layer_count)} />
          <QgisFact label="Modalità" value="Sola lettura" />
        </div>
      ) : null}
    </section>
    </div>
  );
}

function QgisFact({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-white/10 bg-white/10 p-4"><p className="text-xs uppercase tracking-[0.14em] text-[#bcd6b1]">{label}</p><p className="mt-2 font-semibold">{value}</p></div>;
}
