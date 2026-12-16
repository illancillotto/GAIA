"use client";

import type { DispatchRow, ScarichiNotice } from "@/types/ruolo-scarichi";
import { pecStatus } from "./pec-status";

/** Where each final notice stands; every notice is in one group only. */
export type SendGroup = "todo" | "post" | "check" | "sent" | "replaced";

const GROUPS: [SendGroup, string, string][] = [
  ["todo", "Da inviare con PEC", "bg-sky-100 text-sky-900"],
  ["post", "Da raccomandata", "bg-amber-100 text-amber-900"],
  ["check", "Da verificare", "bg-rose-100 text-rose-800"],
  ["sent", "Inviati", "bg-emerald-100 text-emerald-900"],
  ["replaced", "Sostituiti dalle copie", "bg-slate-100 text-slate-700"],
];
const TO_VERIFY = new Set(["not_delivered", "uncertain"]);

export function sendGroup(notice: ScarichiNotice, row: DispatchRow | undefined): SendGroup {
  if (notice.replaced_at) return "replaced";
  const status = pecStatus(notice, row);
  if (status.writable) return "todo";
  if (status.sent) return TO_VERIFY.has(row?.message?.state ?? "") ? "check" : "sent";
  return row && (row.poste || !notice.review?.pec) ? "post" : "check";
}

/** «59 avvisi», without the originals replaced by their copies: one button per group with notices; a click keeps only those. */
export function SendSummary({ groups, value, onChange }: { groups: SendGroup[]; value: SendGroup | null; onChange: (group: SendGroup | null) => void }) {
  const count = (group: SendGroup) => groups.filter((item) => item === group).length;
  const total = groups.length - count("replaced");
  return <div role="group" aria-label="A che punto è l'invio" className="flex flex-wrap items-center gap-2 text-sm">
    <strong>{total === 1 ? "1 avviso" : `${total} avvisi`}</strong>
    {GROUPS.filter(([group]) => count(group) > 0).map(([group, label, tone]) => <button key={group} type="button" aria-pressed={value === group} onClick={() => onChange(value === group ? null : group)}
      className={`rounded-full px-3 py-1 font-medium ${tone} ${value === group ? "ring-2 ring-slate-600" : ""}`}>{label}: {count(group)}</button>)}
    {value && <button type="button" className="underline" onClick={() => onChange(null)}>Vedi tutti</button>}
  </div>;
}
