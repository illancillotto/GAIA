"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { FolderIcon, SearchIcon } from "@/components/ui/icons";
import type { CatAnagraficaMatch, CatAnagraficaUtenzaSummary } from "@/types/catasto";
import { ParticellaDetailDialog } from "@/components/catasto/anagrafica/ParticellaDetailDialog";

function formatHaFromMq(value: string | number | null | undefined): string {
  if (value == null) return "—";
  const mq = typeof value === "number" ? value : Number(value);
  const ha = (Number.isFinite(mq) ? mq : 0) / 10_000;
  return `${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ha)} ha`;
}

function CardSection({ title, spacing, children }: { title: string; spacing: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-3">
      <p className="text-[10px] font-medium uppercase tracking-widest text-gray-400">{title}</p>
      <div className={`mt-2 ${spacing} text-sm text-gray-700`}>{children}</div>
    </div>
  );
}

function LabeledValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p>
      <span className="text-gray-500">{label}</span> {children}
    </p>
  );
}

function UtenzaSection({ utenza }: { utenza: CatAnagraficaUtenzaSummary | null }) {
  return (
    <CardSection title="Utenza" spacing="space-y-1">
      {!utenza ? (
        <p className="text-gray-500">Nessuna utenza collegata trovata per la particella.</p>
      ) : (
        <>
          <LabeledValue label="ID utenza:">{utenza.id}</LabeledValue>
          <LabeledValue label="CCO:">{utenza.cco ?? "—"}</LabeledValue>
          <LabeledValue label="Denominazione:">{utenza.denominazione ?? "—"}</LabeledValue>
          <LabeledValue label="Anno:">{utenza.anno_campagna ?? "—"}</LabeledValue>
          <LabeledValue label="Distretto:">
            {utenza.num_distretto ?? "—"} {utenza.nome_distretto ? `(${utenza.nome_distretto})` : ""}
          </LabeledValue>
          <LabeledValue label="Sup. irrigabile:">{formatHaFromMq(utenza.sup_irrigabile_mq)}</LabeledValue>
          <LabeledValue label="CF:">{utenza.codice_fiscale ?? "—"}</LabeledValue>
          <LabeledValue label="Anomalie:">
            {utenza.ha_anomalie ? <span className="font-medium text-amber-700">Sì</span> : <span className="text-gray-700">No</span>}
          </LabeledValue>
        </>
      )}
    </CardSection>
  );
}

export function AnagraficaResultPanel({
  matches,
  isLoading,
  error,
  searchedKey,
}: {
  matches: CatAnagraficaMatch[];
  isLoading: boolean;
  error: string | null;
  searchedKey: { comune?: string; foglio?: string; particella?: string } | null;
}) {
  const [selected, setSelected] = useState<CatAnagraficaMatch | null>(null);

  if (error) {
    return (
      <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">
        <p className="font-medium">Errore</p>
        <p className="mt-1">{error}</p>
      </div>
    );
  }

  if (isLoading) {
    return <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-500">Caricamento…</div>;
  }

  if (!searchedKey) {
    return <EmptyState icon={SearchIcon} title="Nessuna ricerca" description="Inserisci comune (opzionale), foglio e particella, poi avvia la ricerca." />;
  }

  if (matches.length === 0) {
    return (
      <EmptyState
        icon={SearchIcon}
        title="Nessun risultato"
        description="Non risultano particelle che corrispondono ai riferimenti catastali indicati."
      />
    );
  }

  return (
    <div className="space-y-3">
      <ParticellaDetailDialog open={selected != null} match={selected} onClose={() => setSelected(null)} />
      {matches.length > 1 ? (
        <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800">
          Trovati <span className="font-semibold">{matches.length}</span> match. Se possibile, specifica il comune per restringere.
        </div>
      ) : null}

      {matches.map((m) => {
        const ref = `Fg.${m.foglio} Part.${m.particella}${m.subalterno ? ` Sub.${m.subalterno}` : ""}`;
        const intestatari = m.intestatari ?? [];
        return (
          <article key={m.particella_id} className="panel-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <button
                  type="button"
                  className="text-left text-sm font-semibold text-gray-900 underline decoration-transparent underline-offset-4 hover:decoration-gray-400"
                  onClick={() => setSelected(m)}
                >
                  {ref}
                </button>
                <p className="mt-1 text-sm text-gray-500">
                  Comune: <span className="font-medium text-gray-800">{m.comune ?? "—"}</span>{" "}
                  <span className="text-gray-400">·</span> Codice Capacitas: <span className="font-medium text-gray-800">{m.cod_comune_capacitas ?? "—"}</span>{" "}
                  <span className="text-gray-400">·</span> Distretto: <span className="font-medium text-gray-800">{m.num_distretto ?? "—"}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn-secondary" onClick={() => setSelected(m)}>
                  Dettagli
                </button>
                <Link className="btn-secondary" href={`/catasto/particelle/${m.particella_id}`}>
                  <FolderIcon className="h-4 w-4" />
                  Apri particella
                </Link>
              </div>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <CardSection title="Catasto" spacing="space-y-1">
                <LabeledValue label="Sup. catastale:">{formatHaFromMq(m.superficie_mq)}</LabeledValue>
                <LabeledValue label="Sup. grafica:">{formatHaFromMq(m.superficie_grafica_mq)}</LabeledValue>
                <LabeledValue label="Nome distretto:">{m.nome_distretto ?? "—"}</LabeledValue>
              </CardSection>

              <CardSection title="Anagrafica" spacing="space-y-2">
                {intestatari.length === 0 ? (
                  <p className="text-gray-500">Nessun intestatario disponibile nel dataset proprietari oggi collegato.</p>
                ) : (
                  <ul className="list-disc pl-5">
                    {intestatari.slice(0, 8).map((i) => (
                      <li key={i.id}>
                        <span className="font-medium">
                          {(i.denominazione ?? i.ragione_sociale ?? [i.cognome, i.nome].filter(Boolean).join(" ")) || "—"}
                        </span>{" "}
                        <span className="text-gray-500">({i.codice_fiscale})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardSection>

              <UtenzaSection utenza={m.utenza_latest} />
            </div>

            <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm text-gray-700">
              <p className="font-medium text-gray-900">Controlli</p>
              <p className="mt-1">
                Anomalie collegate: <span className="font-semibold">{m.anomalie_count}</span>
                {m.anomalie_top?.length ? (
                  <span className="text-gray-500">
                    {" "}
                    · Top: {m.anomalie_top.map((a) => `${a.tipo} (${a.count})`).join(", ")}
                  </span>
                ) : null}
              </p>
              <p className="mt-1 text-gray-500">
                Il dettaglio mostra anche il catasto consortile: utilizzatore/pagatore annuale, intestatari proprietari rilevati in Capacitas e comune reale GAIA.
              </p>
            </div>
          </article>
        );
      })}
    </div>
  );
}
