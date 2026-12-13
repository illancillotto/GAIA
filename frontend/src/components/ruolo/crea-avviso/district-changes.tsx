"use client";

import { useState } from "react";

import { sendCreaAvviso } from "@/lib/ruolo-crea-avviso-api";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type {
  ChangeStatus,
  DistrictChange,
  DistrictChangeDecision,
  DistrictChangeGroup,
  DistrictChangePage,
  DistrictChangeRefresh,
} from "@/types/ruolo-crea-avviso";

import { Card, ErrorNote, errorMessage, Table, useResource, type Access } from "./shared";

const BASE = "/eccezioni-distretto";
const PAGE = 100;
const STATUSES: { value: ChangeStatus | ""; label: string }[] = [
  { value: "da_confermare", label: "Da confermare" },
  { value: "confermata", label: "Confermati" },
  { value: "scartata", label: "Scartati" },
  { value: "", label: "Tutti" },
];
const STATUS_LABEL: Record<ChangeStatus, string> = { da_confermare: "Da confermare", confermata: "Confermato", scartata: "Scartato" };

type Group = Pick<DistrictChangeGroup, "comune" | "distretto_da" | "distretto_a">;
type Decide = (decision: Omit<DistrictChangeDecision, "motivo">) => void;

export function DistrictChangesAccess() {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) return <p role="status">Verifica accesso...</p>;
  const granted = session.grantedSectionKeys;
  if (!granted.includes("ruolo.tributi.view")) return <p role="alert">Accesso non autorizzato.</p>;
  return <DistrictChanges access={{
    token: session.token,
    canManage: granted.includes("ruolo.tributi.manage_status"),
    canAdmin: granted.includes("ruolo.tributi.admin"),
  }} />;
}

/** "8 → 35 dal 2019", or "14 → 13 in GAIA" when no ruolo has the new district yet. */
export function changeLabel(change: Pick<DistrictChange, "distretto_da" | "distretto_a" | "anno_a">): string {
  return `${change.distretto_da} → ${change.distretto_a} ${change.anno_a === null ? "in GAIA" : `dal ${change.anno_a}`}`;
}

/** "08 fino al 2018, 35 dal 2019", as on the avviso line. */
export function changeSpan(change: Pick<DistrictChange, "distretto_da" | "distretto_a" | "anno_da" | "anno_a">): string {
  return `${change.distretto_da} fino al ${change.anno_da}, ${change.distretto_a} ${change.anno_a === null ? "in GAIA oggi" : `dal ${change.anno_a}`}`;
}

export function query(params: Record<string, string | number | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}

function DistrictChanges({ access }: { access: Access }) {
  const [stato, setStato] = useState<ChangeStatus | "">("da_confermare");
  const [group, setGroup] = useState<Group | null>(null);
  const [offset, setOffset] = useState(0);
  const [motivo, setMotivo] = useState("");
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groups = useResource<DistrictChangeGroup[]>(access.token, `${BASE}/gruppi${query({ stato })}`, revision);
  const filters = { stato, comune: group?.comune ?? null, da: group?.distretto_da ?? null, a: group?.distretto_a ?? null };
  const page = useResource<DistrictChangePage>(access.token, `${BASE}${query({ ...filters, limit: PAGE, offset })}`, revision);

  async function act(action: () => Promise<string>) {
    setError(null);
    setMessage(null);
    try {
      setMessage(await action());
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  const refresh = () => act(async () => {
    const result = await sendCreaAvviso<DistrictChangeRefresh>(access.token, "POST", `${BASE}/aggiorna`);
    return `Ruoli riletti: ${result.nuove} nuovi cambi, ${result.aggiornate} aggiornati, ${result.rimosse} rimossi. Da confermare: ${result.da_confermare}.`;
  });
  const decide: Decide = (decision) => act(async () => {
    const result = await sendCreaAvviso<{ decise: number }>(access.token, "POST", `${BASE}/decisioni`, { ...decision, motivo });
    return `${decision.stato === "confermata" ? "Confermati" : "Scartati"} ${result.decise} cambi.`;
  });
  const choose = (next: Group | null) => { setGroup(next); setOffset(0); };
  const ready = motivo.trim().length >= 3;

  return <div className="space-y-6">
    <Card title="Cambi di distretto">
      <p className="text-sm text-slate-600">
        Particelle che nei ruoli cambiano distretto, di solito perché la linea d&apos;acqua arriva dal nuovo distretto.
        GAIA tiene il distretto nuovo; ogni avviso usa comunque il distretto del ruolo del suo anno.
        L&apos;ufficio conferma o scarta il cambio con un motivo.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Stato{" "}
          <select className="form-control" value={stato} onChange={(event) => { setStato(event.target.value as ChangeStatus | ""); choose(null); }}>
            {STATUSES.map(({ value, label }) => <option key={label} value={value}>{label}</option>)}
          </select>
        </label>
        {access.canManage && <>
          <label className="min-w-[18rem] flex-1 text-sm">Motivo della decisione{" "}
            <input className="form-control w-full" value={motivo} maxLength={500} placeholder="Ad esempio: linea d'acqua dal distretto 35"
              onChange={(event) => setMotivo(event.target.value)} />
          </label>
          <button type="button" className="btn-secondary" onClick={refresh}>Rileggi i ruoli</button>
        </>}
      </div>
      {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
      <ErrorNote error={groups.error ?? page.error ?? error} />
    </Card>
    <GroupsCard groups={groups.data} selected={group} canDecide={access.canManage && ready} onSelect={choose} onDecide={decide} />
    <ChangesCard page={page.data} group={group} offset={offset} canDecide={access.canManage && ready}
      onClear={() => choose(null)} onPage={setOffset} onDecide={decide} />
  </div>;
}

type GroupsProps = {
  groups: DistrictChangeGroup[] | null; selected: Group | null; canDecide: boolean;
  onSelect: (group: Group) => void; onDecide: Decide;
};

function GroupsCard({ groups, selected, canDecide, onSelect, onDecide }: GroupsProps) {
  return <Card title="Per comune">
    {groups?.length === 0 && <p className="text-sm text-slate-600">Nessun cambio di distretto.</p>}
    {groups && groups.length > 0 && <Table label="Gruppi" head={["Comune", "Cambio", "Particelle", "Stato", ""]}>
      {groups.map((item) => {
        const key = `${item.comune}-${item.distretto_da}-${item.distretto_a}-${item.stato}`;
        const name = `${item.comune ?? "Comune n.d."} ${item.distretto_da} → ${item.distretto_a}`;
        const active = selected?.comune === item.comune && selected.distretto_da === item.distretto_da && selected.distretto_a === item.distretto_a;
        const block = { comune: item.comune ?? "", distretto_da: item.distretto_da, distretto_a: item.distretto_a };
        return <tr key={key} className={active ? "bg-emerald-50" : undefined}>
          <td>{item.comune ?? "—"}</td>
          <td>{changeLabel({ ...item, anno_a: item.dal_anno })}</td>
          <td>{item.particelle}</td>
          <td>{STATUS_LABEL[item.stato]}</td>
          <td className="space-x-2 whitespace-nowrap">
            <button type="button" className="btn-secondary" onClick={() => onSelect(item)}>Particelle {name}</button>
            {canDecide && item.stato === "da_confermare" && item.comune && <>
              <button type="button" className="btn-primary" onClick={() => onDecide({ stato: "confermata", gruppo: block })}>Conferma {name}</button>
              <button type="button" className="btn-secondary" onClick={() => onDecide({ stato: "scartata", gruppo: block })}>Scarta {name}</button>
            </>}
          </td>
        </tr>;
      })}
    </Table>}
  </Card>;
}

type ChangesProps = {
  page: DistrictChangePage | null; group: Group | null; offset: number; canDecide: boolean;
  onClear: () => void; onPage: (offset: number) => void; onDecide: Decide;
};

function ChangesCard({ page, group, offset, canDecide, onClear, onPage, onDecide }: ChangesProps) {
  const title = group ? `Particelle di ${group.comune ?? "comune n.d."}, ${group.distretto_da} → ${group.distretto_a}` : "Particelle";
  return <Card title={title}>
    {group && <button type="button" className="btn-secondary" onClick={onClear}>Tutte le particelle</button>}
    {page && <Pager total={page.total} offset={offset} onPage={onPage} />}
    {page && page.items.length > 0 && <Table label="Cambi" head={["Particella", "Cambio", "Oggi in GAIA", "Stato", "Motivo", ""]}>
      {page.items.map((item) => <ChangeRow key={item.id} item={item} canDecide={canDecide} onDecide={onDecide} />)}
    </Table>}
  </Card>;
}

function Pager({ total, offset, onPage }: { total: number; offset: number; onPage: (offset: number) => void }) {
  const paged = total > PAGE;
  return <>
    <p className="text-sm text-slate-600">{total} cambi{paged ? `, dal ${offset + 1} al ${Math.min(offset + PAGE, total)}` : ""}.</p>
    {paged && <div className="flex gap-2">
      <button type="button" className="btn-secondary" disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - PAGE))}>Precedenti</button>
      <button type="button" className="btn-secondary" disabled={offset + PAGE >= total} onClick={() => onPage(offset + PAGE)}>Successivi</button>
    </div>}
  </>;
}

function ChangeRow({ item, canDecide, onDecide }: { item: DistrictChange; canDecide: boolean; onDecide: Decide }) {
  const name = `${item.comune ?? "Comune n.d."} fg. ${item.foglio} part. ${item.particella}${item.subalterno ? ` sub ${item.subalterno}` : ""}`;
  return <tr>
    <td>{name}</td>
    <td>{changeSpan(item)}</td>
    <td>{item.distretto_gaia ?? "—"}</td>
    <td>{STATUS_LABEL[item.stato]}{item.deciso_il && <div className="text-xs text-slate-500">{new Date(item.deciso_il).toLocaleDateString("it-IT")}</div>}</td>
    <td>{item.motivo ?? "—"}</td>
    <td className="space-x-2 whitespace-nowrap">{canDecide && <>
      {item.stato !== "confermata" && <button type="button" className="btn-primary" onClick={() => onDecide({ stato: "confermata", ids: [item.id] })}>Conferma {name}</button>}
      {item.stato !== "scartata" && <button type="button" className="btn-secondary" onClick={() => onDecide({ stato: "scartata", ids: [item.id] })}>Scarta {name}</button>}
    </>}</td>
  </tr>;
}
