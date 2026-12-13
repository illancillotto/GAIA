"use client";

import { useState, type FormEvent } from "react";

import type { ConflictReason, DraftOut, ParcelConflict, ParcelOption, TariffOptions } from "@/types/ruolo-crea-avviso";

import { LinesPanel, NO_OPTIONS } from "./lines-panel";
import { Card, decimal, ErrorNote, Table, useResource, type Access } from "./shared";
import type { LinePatch, LineState } from "./state";

export const CONFLICT_LABELS: Record<ConflictReason, string> = {
  whole_blocks_sub: "Particella intera già a ruolo",
  sub_blocks_whole: "Un subalterno è già a ruolo",
  same: "Già a ruolo",
};

export function parcelSearchPath(anno: number, data: FormData): string {
  const params = new URLSearchParams({ anno: String(anno) });
  for (const name of ["comune", "foglio", "particella"]) {
    const value = String(data.get(name) ?? "").trim();
    if (value) params.set(name, value);
  }
  return `/particelle?${params.toString()}`;
}

type Props = {
  access: Access;
  anno: number;
  lines: LineState[];
  preview: { preview: DraftOut | null; error: string | null; pending: boolean };
  onAdd: (parcel: ParcelOption) => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: LinePatch) => void;
};

export function ParcelsStep({ access, anno, lines, preview, onAdd, onRemove, onUpdate }: Props) {
  const [path, setPath] = useState<string | null>(null);
  const results = useResource<ParcelOption[]>(access.token, path);
  const options = useResource<TariffOptions>(access.token, "/tariffe");
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPath(parcelSearchPath(anno, new FormData(event.currentTarget)));
  }
  const selected = new Set(lines.map((line) => line.id));
  return <div className="space-y-6">
    <Card title="Cerca particelle">
      <form aria-label="Cerca particelle" onSubmit={search} className="grid gap-3 md:grid-cols-4">
        <label className="text-sm text-slate-700">Comune<input name="comune" required className="form-control" /></label>
        <label className="text-sm text-slate-700">Foglio<input name="foglio" required className="form-control" /></label>
        <label className="text-sm text-slate-700">Particella<input name="particella" className="form-control" /></label>
        <div className="self-end"><button type="submit" className="btn-primary">Cerca</button></div>
      </form>
      <ErrorNote error={results.error} />
      {results.data && <ParcelResults parcels={results.data} selected={selected} onAdd={onAdd} />}
    </Card>
    <ErrorNote error={options.error} />
    <LinesPanel lines={lines} options={options.data ?? NO_OPTIONS} preview={preview} onRemove={onRemove} onUpdate={onUpdate} />
  </div>;
}

function ParcelResults({ parcels, selected, onAdd }: { parcels: ParcelOption[]; selected: Set<string>; onAdd: (parcel: ParcelOption) => void }) {
  if (parcels.length === 0) return <p className="text-sm text-slate-600">Nessuna particella trovata.</p>;
  return <Table label="Particelle trovate" head={["Comune", "Foglio", "Particella", "Sub", "Superficie mq", "Distretto", "Utenza", "Disponibilità", ""]}>
    {parcels.map((parcel) => <ParcelRow key={parcel.cat_particella_id} parcel={parcel} added={selected.has(parcel.cat_particella_id)} onAdd={onAdd} />)}
  </Table>;
}

function UtenzaCell({ parcel }: { parcel: ParcelOption }) {
  if (!parcel.utenza) {
    return parcel.distretto
      ? <span>Senza utenza: indice {decimal(parcel.indice_distretto, 4)} dal distretto</span>
      : <span className="text-amber-700">Senza utenza: distretto da indicare</span>;
  }
  const { sup_irrigabile_mq: surface, ind_spese_fisse: index, esente_0648: exempt } = parcel.utenza;
  return <span>Sup. irrigabile {decimal(surface)} mq · indice {decimal(index, 4)}{exempt ? " · esente 0648" : ""}</span>;
}

function ConflictText({ conflict }: { conflict: ParcelConflict }) {
  const owner = [conflict.nominativo, conflict.codice_fiscale].filter(Boolean).join(" ");
  return <li>{CONFLICT_LABELS[conflict.reason]}: avviso {conflict.codice_cnc}{owner ? ` (${owner})` : ""}</li>;
}

function Availability({ parcel }: { parcel: ParcelOption }) {
  if (parcel.available) return <span className="text-emerald-700">Disponibile</span>;
  if (parcel.conflicts.length === 0) return <span className="text-rose-700">Non disponibile</span>;
  return <ul className="text-rose-700">{parcel.conflicts.map((conflict, index) => <ConflictText key={index} conflict={conflict} />)}</ul>;
}

function ParcelRow({ parcel, added, onAdd }: { parcel: ParcelOption; added: boolean; onAdd: (parcel: ParcelOption) => void }) {
  const label = `${parcel.foglio}/${parcel.particella}${parcel.subalterno ? `/${parcel.subalterno}` : ""}`;
  return <tr className={parcel.available ? undefined : "opacity-70"}>
    <td>{parcel.comune_nome ?? "—"}</td>
    <td>{parcel.foglio}</td>
    <td>{parcel.particella}</td>
    <td>{parcel.subalterno ?? "—"}</td>
    <td>{decimal(parcel.superficie_mq)}</td>
    <td>{parcel.distretto ?? parcel.num_distretto ?? "—"}</td>
    <td><UtenzaCell parcel={parcel} /></td>
    <td><Availability parcel={parcel} /></td>
    <td><button type="button" className="btn-secondary" disabled={!parcel.available || added} onClick={() => onAdd(parcel)}>
      {added ? "Aggiunta" : `Aggiungi ${label}`}
    </button></td>
  </tr>;
}
