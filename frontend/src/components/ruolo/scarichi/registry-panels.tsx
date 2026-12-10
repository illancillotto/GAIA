"use client";

import { useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { AuditRow, ScarichiIndex, ScarichiPayer } from "@/types/ruolo-scarichi";
import { Card, ErrorNote, euro, FieldsForm, Table, useCommand, useResource } from "./shared";
import type { DetailProps } from "./year-detail";

/** Identity, address as Poste needs it (province included), holds and earlier requests. */
function payerFields(current: ScarichiPayer | null) {
  return [
    ...(current ? [] : [{ name: "tax_code", label: "CF/P.IVA", required: true }]),
    { name: "name", label: "Denominazione", value: current?.name, required: true },
    { name: "pec", label: "PEC", value: current?.pec },
    { name: "address", label: "Indirizzo", value: current?.address },
    { name: "city", label: "Comune", value: current?.city },
    { name: "cap", label: "CAP", value: current?.cap },
    { name: "province", label: "Provincia (sigla, es. OR)", value: current?.province },
    { name: "second_name", label: "Secondo indirizzo: presso o ufficio", value: current?.second_name },
    { name: "second_address", label: "Secondo indirizzo: via", value: current?.second_address },
    { name: "second_city", label: "Secondo indirizzo: comune", value: current?.second_city },
    { name: "second_cap", label: "Secondo indirizzo: CAP", value: current?.second_cap },
    { name: "second_province", label: "Secondo indirizzo: provincia", value: current?.second_province },
    { name: "hold_reason", label: "Motivo di sospensione", value: current?.hold_reason },
    { name: "requested_amount", label: "Importo già richiesto fuori da GAIA", value: current?.requested_amount },
    { name: "requested_reference", label: "Riferimento della richiesta", value: current?.requested_reference },
    { name: "reason", label: "Motivo della modifica", required: true },
  ];
}

function SecondAddress({ payer }: { payer: ScarichiPayer }) {
  if (!payer.second_address) return null;
  const parts = [payer.second_address, payer.second_cap, payer.second_city, payer.second_province];
  return <small className="block">2° indirizzo: {parts.filter(Boolean).join(" ")}</small>;
}

export function PayersPanel({ access, detail, onChange }: DetailProps) {
  const command = useCommand(onChange);
  const [editing, setEditing] = useState<ScarichiPayer | "new" | null>(null);
  const current = editing === "new" ? null : editing;
  function save({ tax_code: typed, requested_amount: requested, ...values }: Record<string, string | null>) {
    const body = { ...values, requested_amount: requested && requested.replace(",", ".") };
    const code = encodeURIComponent(current?.tax_code ?? String(typed));
    void command.run(async () => {
      await sendScarichi(access.token, "PUT", `/years/${detail.year}/payers/${code}`, body);
      setEditing(null);
    });
  }
  return <Card title={`Contribuenti ${detail.year}`}>
    <ErrorNote error={command.error} />
    <Table head={["Contribuente", "Recapito", "Utenze", "Sospensione", "Già richiesto", ""]}>
      {detail.payer_rows.map((payer) => <tr key={payer.tax_code}>
        <td>{payer.name}<br /><small>{payer.tax_code}</small></td>
        <td>{payer.pec ?? "PEC assente"}<SecondAddress payer={payer} /></td>
        <td>{payer.subject_id ? <a className="underline" href={`/utenze/${payer.subject_id}`}>Apri scheda</a> : "Non collegato"}</td>
        <td>{payer.hold_reason ?? "—"}</td>
        <td>{euro(payer.requested_amount)} {payer.requested_reference}</td>
        <td>{access.canManage && <button type="button" className="underline" onClick={() => setEditing(payer)}>Modifica</button>}</td>
      </tr>)}
    </Table>
    {access.canManage && <button type="button" className="btn-secondary" onClick={() => setEditing("new")}>Nuovo contribuente</button>}
    {editing && <FieldsForm key={current?.tax_code ?? "new"} label="Salva contribuente" busy={command.busy} onSubmit={save} fields={payerFields(current)} />}
  </Card>;
}

const KINDS = { category: "Tipologia", basin: "Bacino" };

export function IndexesPanel({ access, detail, onChange }: DetailProps) {
  const command = useCommand(onChange);
  const [kind, setKind] = useState<ScarichiIndex["kind"]>("category");
  return <Card title={`Bacini e indici ${detail.year}`}>
    <ErrorNote error={command.error} />
    <Table head={["Tipo", "Codice", "Indice", "Fonte", "Stato"]}>
      {detail.indexes.map((row) => <tr key={`${row.kind}:${row.code}`}><td>{KINDS[row.kind]}</td><td>{row.code}</td><td>{row.value.replace(".", ",")}</td><td>{row.source}</td><td>{row.verified ? "Verificato" : "Da verificare"}</td></tr>)}
    </Table>
    {access.canManage && <>
      <select aria-label="Tipo di indice" className="form-control max-w-xs" value={kind} onChange={(event) => setKind(event.target.value as ScarichiIndex["kind"])}>
        {Object.entries(KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <FieldsForm label="Salva indice" busy={command.busy} fields={[
        { name: "code", label: "Codice", required: true }, { name: "value", label: "Valore", required: true }, { name: "source", label: "Atto o fonte", required: true },
      ]} onSubmit={(values) => void command.run(() => sendScarichi(access.token, "PUT", `/years/${detail.year}/indexes`, { ...values, kind, value: String(values.value).replace(",", ".") }))} />
    </>}
  </Card>;
}

export function AuditPanel({ access, detail, revision }: DetailProps) {
  const { data, error } = useResource<{ items: AuditRow[] }>(access.token, `/years/${detail.year}/audit?page_size=200`, revision);
  return <Card title={`Storico ${detail.year}`}>
    <ErrorNote error={error} />
    {data && <Table head={["Data", "Utente", "Azione", "Prima", "Dopo", "Motivo"]}>
      {data.items.map((row) => <tr key={row.id}><td>{new Date(row.created_at).toLocaleString("it-IT")}</td><td>{row.actor_id}</td><td>{row.action} {row.entity}</td><td>{JSON.stringify(row.before)}</td><td>{JSON.stringify(row.after)}</td><td>{row.reason}</td></tr>)}
    </Table>}
  </Card>;
}
