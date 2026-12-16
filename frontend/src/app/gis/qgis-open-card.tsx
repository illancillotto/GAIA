"use client";

import { useState } from "react";

import { MapIcon } from "@/components/ui/icons";
import { createGisReadyQgisProject } from "@/lib/api/gis-qgis";

const FILENAME = "Mappe-GAIA.qgz";

const STEPS = [
  ["Premi il pulsante verde", "GAIA scarica un file sul computer."],
  ["Fai doppio clic sul file", "Si chiama Mappe-GAIA e sta nella cartella Download."],
  ["Guarda le mappe", "QGIS si apre da solo. Può volerci un minuto."],
];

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
    <section className="overflow-hidden rounded-[28px] border border-[#b7c9b3] bg-white shadow-sm">
      <div className="flex flex-col gap-6 bg-[#EAF3E8] p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight text-[#17231d]">Apri le mappe in QGIS</h2>
          <p className="mt-2 max-w-xl text-lg leading-7 text-[#3d5245]">
            Le tue mappe sono già pronte: non devi configurare nulla.
          </p>
        </div>
        <button
          className="inline-flex min-h-16 w-full shrink-0 items-center justify-center gap-3 rounded-2xl bg-[#1D4E35] px-10 py-4 text-xl font-semibold text-white shadow-lg transition hover:bg-[#163d29] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#7aad97] disabled:cursor-wait disabled:opacity-70 sm:w-auto"
          type="button"
          disabled={busy}
          onClick={() => void openInQgis()}
        >
          <MapIcon className="h-7 w-7" aria-hidden="true" />
          {busy ? "Preparo il file..." : "Apri in QGIS"}
        </button>
      </div>
      {error ? (
        <p className="mx-6 mt-6 rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-800 sm:mx-8" role="alert">{error}</p>
      ) : null}
      {done ? (
        <div className="mx-6 mt-6 rounded-2xl border border-[#bcd6c2] bg-[#edf8ef] px-5 py-4 text-[#1D4E35] sm:mx-8" role="status">
          <p className="text-xl font-semibold">File scaricato. Ora apri la cartella Download.</p>
          <p className="mt-1 text-base leading-7">
            Fai doppio clic su <strong>Mappe-GAIA</strong>. Se ce n&apos;è più di uno, scegli l&apos;ultimo scaricato.
          </p>
          <p className="mt-2 text-sm leading-6">
            Non succede nulla, o il computer chiede con quale programma aprirlo? QGIS non è installato: chiedilo all&apos;ufficio IT.
          </p>
        </div>
      ) : null}
      <ol className="grid gap-5 p-6 sm:p-8 md:grid-cols-3">
        {STEPS.map(([title, body], index) => (
          <li key={title} className="flex gap-4">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1D4E35] text-lg font-semibold text-white">
              {index + 1}
            </span>
            <span>
              <span className="block text-base font-semibold text-[#17231d]">{title}</span>
              <span className="mt-1 block text-sm leading-6 text-gray-600">{body}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="border-t border-gray-100 px-6 py-4 text-sm leading-6 text-gray-600 sm:px-8">
        Il file è personale: non inviarlo ad altri. Se un giorno smette di funzionare, premi di nuovo il pulsante.
      </p>
    </section>
  );
}
