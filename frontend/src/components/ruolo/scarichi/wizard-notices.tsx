"use client";

import { useEffect, useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { NoticePlan, ScarichiNotice, ScarichiYear } from "@/types/ruolo-scarichi";
import { CheckBadges } from "./notice-checks";
import { PlanPreview } from "./plan-preview";
import { ReviewedList } from "./reviewed-list";
import { ErrorNote, euro, message, ReasonButton, useCommand, type Access } from "./shared";
import type { Nav } from "./wizard-texts";

const WHY = "Procedura guidata «Prepara nuovi avvisi»";
type Progress = { label: string; done: number; total: number; errors: string[] };

/** One request per item, so that a single failure does not stop the others; tells whether all went well. */
async function each<T>(items: T[], label: string, action: (item: T) => Promise<unknown>, name: (item: T) => string, show: (progress: Progress) => void) {
  const progress: Progress = { label, done: 0, total: items.length, errors: [] };
  for (const item of items) {
    try { await action(item); } catch (failure) { progress.errors.push(`${name(item)}: ${message(failure)}`); }
    progress.done += 1;
    show({ ...progress, errors: [...progress.errors] });
  }
  return progress.errors.length === 0;
}

function ProgressNote({ progress }: { progress: Progress | null }) {
  if (!progress) return null;
  return <div role="status" className="text-sm">
    {progress.label} {progress.done} di {progress.total}
    {progress.errors.length > 0 && <ul className="text-rose-800">{progress.errors.map((line) => <li key={line}>{line}</li>)}</ul>}
  </div>;
}

function NoticeRows({ access, notices, action }: { access: Access; notices: ScarichiNotice[]; action?: (notice: ScarichiNotice) => React.ReactNode }) {
  const sorted = [...notices].sort((a, b) => a.name.localeCompare(b.name, "it"));
  return <ReviewedList token={access.token} canApprove={access.canApprove} items={sorted} head={["Contribuente", "Da controllare", "Anni", "Totale", ""]} row={(notice, shared, onPreview) => <tr key={notice.id}>
    <td>{notice.name}<small className="block">{notice.tax_code}{notice.notice_number && ` · avviso n. ${notice.notice_number}`}</small></td>
    <td><CheckBadges notice={notice} shared={shared} /></td>
    <td>{notice.positions.map((row) => row.year).join(", ")}</td>
    <td>{euro(notice.total)}</td>
    <td className="space-x-2 whitespace-nowrap">
      <button type="button" className="btn-secondary" onClick={onPreview}>Anteprima</button>
      {action?.(notice)}
    </td>
  </tr>} />;
}

/** What GAIA would prepare for the chosen years, read again after every change. */
function usePlan(token: string, years: number[], revision: number) {
  const [plan, setPlan] = useState<NoticePlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    sendScarichi<NoticePlan>(token, "POST", "/notices/plan", { years, layout: "cumulative" }).then(
      (data) => { if (active) { setPlan(data); setError(null); } }, (failure: unknown) => active && setError(message(failure)));
    return () => { active = false; };
  }, [token, years, revision]);
  return { plan, error, todo: plan?.items.filter((item) => item.state === "new") ?? [] };
}

type ReviewProps = { access: Access; years: ScarichiYear[]; chosen: number[]; notices: ScarichiNotice[]; revision: number; onChange: () => void; nav: Nav };

/** One list for the drafts: create the missing ones, check them, then give every notice its number.
 * Going back from a final notice means cancelling it with a reason and drafting again. */
export function ReviewStep({ access, years, chosen, notices, revision, onChange, nav }: ReviewProps) {
  const { plan, error, todo } = usePlan(access.token, chosen, revision);
  const [progress, setProgress] = useState<Progress | null>(null);
  const command = useCommand(onChange);
  const drafts = notices.filter((notice) => notice.status === "draft");
  const finals = notices.filter((notice) => notice.status === "final");
  const pending = years.filter((year) => !year.notices_cleared).map((year) => year.year);
  // The first time nothing is confirmed until every draft exists; later one notice may stay out on purpose.
  const waiting = finals.length === 0 && (todo.length > 0 || (!plan && !error));

  const create = () => void command.run(async () => void await each(todo, "Bozze create", (item) => sendScarichi(access.token, "POST", "/notices", { tax_code: item.tax_code, years: item.years, layout: "cumulative" }), (item) => item.name, setProgress));
  const confirm = () => void command.run(async () => {
    for (const year of pending) await sendScarichi(access.token, "PUT", `/years/${year}/clearance`, { cleared: true, note: `Emissione autorizzata: ${WHY}` });
    // All confirmed: what is left to do is in the practices to send.
    if (await each(drafts, "Avvisi confermati", (notice) => sendScarichi(access.token, "POST", `/notices/${notice.id}/finalize`, { reason: WHY }), (notice) => notice.name, setProgress)) nav.next();
  });
  const redo = (notice: ScarichiNotice, reason: string) => void command.run(async () => {
    await sendScarichi(access.token, "POST", `/notices/${notice.id}/cancel`, { reason });
    await sendScarichi(access.token, "POST", "/notices", { tax_code: notice.tax_code, years: notice.positions.map((row) => row.year), layout: "cumulative" });
  });

  return <div className="space-y-4">
    <h2 className="text-lg font-semibold">Controlla e conferma</h2>
    <p className="text-sm text-slate-600">Controlla le bozze con «Anteprima». Se il testo non va, torna indietro: quando lo salvi le bozze si aggiornano da sole. Confermando, ogni bozza diventa un avviso definitivo con il suo numero.</p>
    <ErrorNote error={error} />
    {plan && <PlanPreview plan={plan} ready={drafts.length} busy={command.busy || !access.canManage} onConfirm={create} />}
    <ErrorNote error={command.error} />
    <ProgressNote progress={progress} />
    {drafts.length > 0 && <>
      <NoticeRows access={access} notices={drafts} />
      <ConfirmBox key={drafts.map((notice) => notice.id).join()} count={drafts.length} missing={todo.length} pending={pending} canApprove={access.canApprove} disabled={command.busy || waiting} onConfirm={confirm} />
    </>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" onClick={nav.back}>Indietro</button>
      <button type="button" className={drafts.length > 0 ? "btn-secondary" : "btn-primary"} disabled={command.busy || finals.length === 0} onClick={nav.next}>Vai alle pratiche da inviare</button>
    </div>
    {finals.length > 0 && <details>
      <summary className="cursor-pointer font-semibold">Avvisi confermati ({finals.length})</summary>
      <div className="mt-3 space-y-3"><NoticeRows access={access} notices={finals} action={(notice) => access.canApprove && <ReasonButton label="Annulla e rifai la bozza" busy={command.busy} prompt="Perché si annulla" onConfirm={(reason) => redo(notice, reason)} />} /></div>
    </details>}
  </div>;
}

type ConfirmProps = { count: number; missing: number; pending: number[]; canApprove: boolean; disabled: boolean; onConfirm: () => void };

/** The numbers are given only after a person says that the drafts were checked. */
function ConfirmBox({ count, missing, pending, canApprove, disabled, onConfirm }: ConfirmProps) {
  const [checked, setChecked] = useState(false);
  if (!canApprove) return <p className="text-sm text-amber-800">Per confermare serve il permesso di approvazione sugli scarichi.</p>;
  return <div className="space-y-3 rounded-2xl border border-slate-200 p-4 text-sm">
    {missing > 0 && <p className="text-amber-800">Mancano ancora {missing} bozze: si confermano solo quelle in elenco.</p>}
    <label className="flex items-start gap-2">
      <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
      <span>Ho controllato le bozze{pending.length > 0 && ` e l'ufficio autorizza l'emissione degli avvisi per ${pending.join(", ")}`}.</span>
    </label>
    <button type="button" className="btn-primary" disabled={disabled || !checked} onClick={onConfirm}>Conferma {count} avvisi</button>
  </div>;
}
