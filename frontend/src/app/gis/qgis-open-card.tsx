"use client";

import { useState } from "react";

import { createGisReadyQgisProject } from "@/lib/api/gis-qgis";

const FILENAME = "Mappe-GAIA.qgz";

function saveBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = FILENAME;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function QgisOpenCard({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openInQgis() {
    setBusy(true);
    setDone(false);
    setError(null);
    try {
      saveBlob(await createGisReadyQgisProject(token));
      setDone(true);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : "Non riesco a preparare il file. Riprova.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-[28px] border border-[#b7c9b3] bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-xl font-semibold text-[#17231d]">Apri le mappe in QGIS</h3>
          <p className="mt-1 text-sm leading-6 text-gray-600">
            Premi il pulsante, poi fai doppio clic sul file scaricato. Non devi configurare nulla.
          </p>
        </div>
        <button className="btn-primary shrink-0" type="button" disabled={busy} onClick={() => void openInQgis()}>
          {busy ? "Preparo il file..." : "Apri in QGIS"}
        </button>
      </div>
      {done ? (
        <p className="mt-4 rounded-xl bg-[#edf8ef] px-4 py-3 text-sm font-semibold text-[#1D4E35]" role="status">
          Fatto. Ora fai doppio clic su «{FILENAME}» nella cartella Download.
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800" role="alert">{error}</p>
      ) : null}
      <p className="mt-4 text-xs leading-5 text-gray-500">
        Il file è personale: non inviarlo ad altri. Vale 90 giorni e funziona solo l&apos;ultimo scaricato. Se smette di
        funzionare, premi di nuovo il pulsante.
      </p>
    </section>
  );
}
