"use client";

import { useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { ScarichiArea } from "@/types/ruolo-scarichi";
import { Card, ErrorNote, FieldsForm, squareMetres, Table, useCommand, useResource } from "./shared";
import type { DetailProps } from "./year-detail";

const PAGE_SIZE = 50;
const PROVENANCE: Record<string, string> = {
  DOCUMENT_IMPORT: "Importata", COPIED_FROM_YEAR: "Copiata", MANUAL_ENTRY: "Manuale", CORRECTION: "Corretta", HISTORICAL_RECONSTRUCTION: "Ricostruita",
};

export function AreasPanel({ access, detail, revision, onChange }: DetailProps) {
  const command = useCommand(onChange);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ScarichiArea | "new" | null>(null);
  const path = `/years/${detail.year}/areas`;
  const { data, error } = useResource<{ items: ScarichiArea[]; total: number }>(access.token, `${path}?${new URLSearchParams({ q: query, page: String(page), page_size: String(PAGE_SIZE) })}`, revision);
  const current = editing === "new" ? null : editing;
  function save(values: Record<string, string | null>) {
    const body = { ...values, surface: String(values.surface).replace(",", "."), provenance: current ? "CORRECTION" : "MANUAL_ENTRY" };
    void command.run(async () => {
      await sendScarichi(access.token, current ? "PUT" : "POST", current ? `${path}/${current.id}` : path, body);
      setEditing(null);
    });
  }
  return <Card title={`Superfici ${detail.year}`}>
    <ErrorNote error={command.error ?? error} />
    <input aria-label="Cerca superfici" placeholder="Nome, CF, tipologia, bacino o comune" value={query} className="form-control max-w-md" onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
    {data && <>
      <Table head={["Contribuente", "Superficie", "Tipologia", "Bacino", "Mq", "Origine", "Stato", ""]}>
        {data.items.map((area) => <tr key={area.id}>
          <td>{area.tax_code}</td><td>{area.name}<br /><small>{area.municipality}</small></td><td>{area.category}</td><td>{area.basin}</td><td>{squareMetres(area.surface)}</td>
          <td>{PROVENANCE[area.provenance]}{area.source_year && ` dal ${area.source_year}`}{area.source_row && `, riga ${area.source_row}`}</td>
          <td>{area.excluded_reason ? `Esclusa: ${area.excluded_reason}` : area.verified ? "Verificata" : "Da verificare"}</td>
          <td>{access.canManage && <button type="button" className="underline" onClick={() => setEditing(area)}>Modifica</button>}</td>
        </tr>)}
      </Table>
      <nav aria-label="Pagine superfici" className="flex items-center gap-2 text-sm">
        <button type="button" className="btn-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Precedente</button>
        {data.total} superfici, pagina {page}
        <button type="button" className="btn-secondary" disabled={page * PAGE_SIZE >= data.total} onClick={() => setPage(page + 1)}>Successiva</button>
      </nav>
    </>}
    {access.canManage && <button type="button" className="btn-secondary" onClick={() => setEditing("new")}>Nuova superficie</button>}
    {editing && <FieldsForm key={current?.id ?? "new"} label="Salva superficie" busy={command.busy} onSubmit={save} fields={[
      { name: "tax_code", label: "CF/P.IVA", value: current?.tax_code, required: true },
      { name: "name", label: "Descrizione", value: current?.name, required: true },
      { name: "category", label: "Tipologia", value: current?.category, required: true },
      { name: "basin", label: "Bacino", value: current?.basin, required: true },
      { name: "surface", label: "Superficie mq", value: current?.surface, required: true },
      { name: "municipality", label: "Comune", value: current?.municipality },
      { name: "excluded_reason", label: "Motivo di esclusione dal riparto", value: current?.excluded_reason },
      { name: "reason", label: "Motivo della modifica", required: true },
    ]} />}
  </Card>;
}
