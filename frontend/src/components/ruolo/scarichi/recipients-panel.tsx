"use client";

import { useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { PecStatus, ScarichiRecipient, SubjectPlan } from "@/types/ruolo-scarichi";
import { ExtraPecsCell } from "./extra-pecs";
import { HolderCell } from "./holder";
import { RecipientBoxCell } from "./recipient-box";
import { Card, ErrorNote, ReasonButton, Table, useCommand, useResource, type Access, type Command } from "./shared";
import type { DetailProps } from "./year-detail";

export const PEC_STATUS: Record<PecStatus, { label: string; tone: string }> = {
  unlinked: { label: "Senza anagrafica", tone: "bg-slate-100 text-slate-700" },
  same: { label: "PEC coincidenti", tone: "bg-emerald-100 text-emerald-800" },
  different: { label: "PEC diverse", tone: "bg-amber-100 text-amber-800" },
  only_excel: { label: "Solo PEC Excel", tone: "bg-sky-100 text-sky-800" },
  only_utenze: { label: "Solo PEC Utenze", tone: "bg-sky-100 text-sky-800" },
  missing: { label: "Nessuna PEC", tone: "bg-rose-100 text-rose-800" },
};
const ACTIONS: Record<SubjectPlan["action"], string> = {
  link: "Collega anagrafica esistente", create_company: "Crea persona giuridica", create_person: "Crea persona fisica", manual: "Da creare a mano in Utenze",
};

function Badge({ status }: { status: PecStatus }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PEC_STATUS[status].tone}`}>{PEC_STATUS[status].label}</span>;
}

export function RecipientsPanel({ access, detail, revision, onChange }: DetailProps) {
  const command = useCommand(onChange);
  const [plans, setPlans] = useState<SubjectPlan[] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const path = `/years/${detail.year}/recipients`;
  const { data, error } = useResource<{ items: ScarichiRecipient[]; pec_status: Partial<Record<PecStatus, number>> }>(access.token, path, revision);
  const preview = () => void command.run(async () => {
    setDone(null);
    setPlans((await sendScarichi<{ items: SubjectPlan[] }>(access.token, "POST", `${path}/subjects`, { confirm: false })).items);
  });
  const confirm = (codes: string[]) => void command.run(async () => {
    const result = await sendScarichi<{ items: SubjectPlan[] }>(access.token, "POST", `${path}/subjects`, { tax_codes: codes, confirm: true });
    setPlans(null);
    setDone(`Anagrafiche create o collegate: ${result.items.filter((plan) => plan.action !== "manual").length}.`);
  });
  return <Card title={`Destinatari ${detail.year}`}>
    <ErrorNote error={command.error ?? error} />
    {done && <p role="status" className="text-sm text-emerald-800">{done}</p>}
    {data && <ul aria-label="Riepilogo PEC" className="flex flex-wrap gap-2 text-sm">
      {(Object.keys(PEC_STATUS) as PecStatus[]).map((status) => <li key={status}><Badge status={status} /> {data.pec_status[status] ?? 0}</li>)}
    </ul>}
    {access.canManage && <button type="button" className="btn-secondary" disabled={command.busy} onClick={preview}>Crea/collega anagrafiche</button>}
    {plans && <SubjectsPreview plans={plans} busy={command.busy} onConfirm={confirm} onCancel={() => setPlans(null)} />}
    {data && <Table head={["Contribuente", "PEC", "PEC aggiuntive", "Intestazione", "Riquadro avviso", "Indirizzo postale", "Allegati", "Azioni"]}>
      {data.items.map((row) => <RecipientRow key={row.tax_code} row={row} path={path} access={access} command={command} />)}
    </Table>}
  </Card>;
}

function SubjectsPreview({ plans, busy, onConfirm, onCancel }: { plans: SubjectPlan[]; busy: boolean; onConfirm: (codes: string[]) => void; onCancel: () => void }) {
  const codes = plans.filter((plan) => plan.action !== "manual").map((plan) => plan.tax_code);
  return <section aria-label="Anteprima anagrafiche" className="space-y-2 rounded-xl border border-slate-200 p-4">
    <h3 className="text-sm font-semibold">Anteprima: nulla è stato ancora creato</h3>
    {plans.length === 0 ? <p className="text-sm">Tutti i contribuenti sono già collegati.</p> : <Table head={["Contribuente", "Azione", "Dettaglio"]}>
      {plans.map((plan) => <tr key={plan.tax_code}>
        <td>{plan.name}<br /><small>{plan.tax_code}</small></td>
        <td>{ACTIONS[plan.action]}</td>
        <td>{plan.action === "create_person" ? `${plan.surname} ${plan.first_name}` : plan.note ?? plan.subject_id ?? ""}</td>
      </tr>)}
    </Table>}
    <div className="flex gap-2">
      <button type="button" className="btn-primary" disabled={busy || codes.length === 0} onClick={() => onConfirm(codes)}>Conferma ({codes.length})</button>
      <button type="button" className="btn-secondary" onClick={onCancel}>Annulla</button>
    </div>
  </section>;
}

type RowProps = { row: ScarichiRecipient; path: string; access: Access; command: Command };

function RecipientRow({ row, path, access, command }: RowProps) {
  const { token, canApprove, canManage } = access;
  const decide = (use: "excel" | "utenze", reason: string) => void command.run(() => sendScarichi(token, "POST", `${path}/${row.tax_code}/pec`, { use, reason }));
  const province = (reason: string) => void command.run(() => sendScarichi(token, "PUT", `${path}/${row.tax_code}/province`, { province: row.suggested_province, reason }));
  return <tr>
    <td>{row.name}<br /><small>{row.tax_code}</small>{row.hold_reason && <small className="block text-amber-700">Sospeso: {row.hold_reason}</small>}</td>
    <PecCell row={row} />
    <ExtraPecsCell row={row} token={token} canApprove={canApprove} command={command} />
    <HolderCell row={row} access={access} command={command} />
    <RecipientBoxCell row={row} token={token} canApprove={canApprove} command={command} />
    <PostalCell row={row} canManage={canManage} busy={command.busy} onProvince={province} />
    <td>{row.attachments.detail} dettagli · {row.attachments.map} mappe · {row.attachments.other} altri</td>
    <td>{canApprove && row.pec_status === "different" && <div className="flex flex-wrap gap-2">
      <ReasonButton label="Usa PEC Excel" busy={command.busy} onConfirm={(reason) => decide("excel", reason)} />
      <ReasonButton label="Usa PEC Utenze" busy={command.busy} onConfirm={(reason) => decide("utenze", reason)} />
    </div>}</td>
  </tr>;
}

function PecCell({ row }: { row: ScarichiRecipient }) {
  return <td><Badge status={row.pec_status} />
    {row.pec && <small className="block">Excel: {row.pec}</small>}
    {row.utenze_pec && <small className="block">Utenze: {row.utenze_pec}</small>}
    {row.utenze_email && <small className="block">Email: {row.utenze_email}</small>}
  </td>;
}

/** Poste needs the province: GAIA proposes the one of the address town, an editor confirms it. */
function PostalCell({ row, canManage, busy, onProvince }: { row: ScarichiRecipient; canManage: boolean; busy: boolean; onProvince: (reason: string) => void }) {
  const address = [row.address, [row.cap, row.city, row.province].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const missing = row.postal_ready ? null : ["via", "CAP", "città", "provincia"].filter((_, index) => ![row.address, row.cap, row.city, row.province][index]);
  return <td>{missing ? <span className="text-amber-700" title={`Manca: ${missing.join(", ")}`}>Incompleto</span> : "Completo"}
    <small className="block">{address || "—"}</small>
    {missing && <small className="block text-amber-700">Manca: {missing.join(", ")}</small>}
    {canManage && row.suggested_province && <ReasonButton label={`Usa provincia ${row.suggested_province}`} busy={busy} onConfirm={onProvince} />}
  </td>;
}
