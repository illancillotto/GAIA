"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { createAnomalieRuoloActions } from "@/app/catasto/indici/anomalie-ruolo/anomalie-ruolo-actions";
import {
  AnomalieRuoloCasesSection,
  AnomalieRuoloDetailPanel,
  formatInteger,
  REASON_OPTIONS,
} from "@/app/catasto/indici/anomalie-ruolo/anomalie-ruolo-panels";
import { useAnomalieRuoloData, useFilteredRows } from "@/app/catasto/indici/anomalie-ruolo/use-anomalie-ruolo-data";
import { CatastoPage } from "@/components/catasto/catasto-page";

function workflowDescription(reasonKey: string): { title: string; description: string; tone: string } {
  if (reasonKey === "senza_distretto") {
    return {
      title: "Correzione diretta disponibile",
      description: "La particella esiste in cat_particelle, è corrente, ma non ha num_distretto. L'operatore può verificare il distretto e assegnarlo.",
      tone: "border-emerald-200 bg-emerald-50 text-emerald-800",
    };
  }
  if (reasonKey === "non_collegata") {
    return {
      title: "Serve aggancio catastale",
      description: "La riga ruolo non ha cat_particella_id: va cercata nel catasto corrente o verificata con visura/storico prima di poterla attribuire agli indici.",
      tone: "border-amber-200 bg-amber-50 text-amber-800",
    };
  }
  if (reasonKey === "swapped_arborea_terralba") {
    return {
      title: "Caso storico Arborea/Terralba",
      description:
        "La particella è stata agganciata usando la regola storica di scambio Arborea/Terralba. Se manca il distretto, serve verifica catastale/storica prima di una correzione sugli indici.",
      tone: "border-orange-200 bg-orange-50 text-orange-800",
    };
  }
  return {
    title: "Serve verifica storico/catasto",
    description: "Il collegamento punta a una particella non corrente o non disponibile: prima di correggere serve capire se esiste una particella originata/variata corrente.",
    tone: "border-sky-200 bg-sky-50 text-sky-800",
  };
}

export default function CatastoIndiciAnomalieRuoloPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Caricamento anomalie ruolo...</div>}>
      <CatastoIndiciAnomalieRuoloContent />
    </Suspense>
  );
}

function CatastoIndiciAnomalieRuoloContent() {
  const searchParams = useSearchParams();
  const requestedAnno = Number(searchParams.get("anno") ?? "");
  const anno = Number.isFinite(requestedAnno) && requestedAnno > 0 ? requestedAnno : undefined;
  const data = useAnomalieRuoloData(anno);

  const filteredRows = useFilteredRows(data.query, data.reasonFilter, data.rows);

  const selected = data.rows.find((row) => row.key === data.selectedKey) ?? filteredRows[0] ?? null;
  const selectedWorkflow = selected ? workflowDescription(selected.reason_key) : null;
  const fixableSelected = selected?.reason_key === "senza_distretto" && selected.cat_particella_id != null;
  const actions = createAnomalieRuoloActions(data, selected);

  const counts = data.rows.reduce<Record<string, number>>((acc, row) => {
    acc[row.reason_key] = (acc[row.reason_key] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <CatastoPage
      title="Anomalie ruolo escluse dagli indici"
      description="Gestione operativa delle particelle ruolo non attribuite ad Alta/Bassa/Canaletta."
    >
      <div className="space-y-5">
        <div className="rounded-[2rem] border border-[#d7e4da] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5f7d68]">Workflow anomalie ruolo</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Particelle fuori quadro indici</h1>
              <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600">
                La pagina parte dagli stessi dati della riconciliazione in `/catasto/indici`. Le correzioni dirette aggiornano `cat_particelle`,
                non il ruolo: il ruolo resta sorgente contabile, mentre il catasto corrente riceve il distretto operativo verificato.
              </p>
            </div>
            <Link className="rounded-full border border-[#d7e4da] bg-[#f7fbf8] px-4 py-2 text-sm font-semibold text-[#1d4e35]" href="/catasto/indici">
              Torna agli indici
            </Link>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-5">
            <div className="rounded-3xl border border-[#d7e4da] bg-[#f7fbf8] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5f7d68]">Totale anomalie</p>
              <p className="mt-2 text-2xl font-semibold text-slate-950">{formatInteger(data.rows.length)}</p>
            </div>
            {REASON_OPTIONS.filter((item) => item.key !== "all").map((item) => (
              <div key={item.key} className="rounded-3xl border border-[#d7e4da] bg-white p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5f7d68]">{item.label}</p>
                <p className="mt-2 text-2xl font-semibold text-slate-950">{formatInteger(counts[item.key] ?? 0)}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(420px,0.75fr)]">
          <AnomalieRuoloCasesSection data={data} filteredRows={filteredRows} selected={selected} />

          <AnomalieRuoloDetailPanel
            error={data.error}
            selected={selected}
            selectedWorkflow={selectedWorkflow}
            fixableSelected={fixableSelected}
            distrettoId={data.distrettoId}
            setDistrettoId={data.setDistrettoId}
            distretti={data.distretti}
            note={data.note}
            setNote={data.setNote}
            isSaving={data.isSaving}
            assignDistretto={actions.assignDistretto}
            message={data.message}
          />
        </div>
      </div>
    </CatastoPage>
  );
}