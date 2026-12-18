"use client";

import { useState } from "react";

import { getGisOgcPoc } from "@/lib/api/gis";
import type { GisOgcPocResponse } from "@/types/gis";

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
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h3 className="text-lg font-semibold text-gray-950">Servizi OGC</h3>
      <p className="mt-2 text-sm leading-6 text-gray-600">Il piano OGC è informativo e mantiene WMS/WFS in sola lettura.</p>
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
  );
}

function QgisFact({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4"><p className="text-xs uppercase tracking-[0.14em] text-gray-600">{label}</p><p className="mt-2 font-semibold">{value}</p></div>;
}
