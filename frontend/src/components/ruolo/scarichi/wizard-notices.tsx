"use client";

import { useEffect, useState } from "react";

import { sendScarichi } from "@/lib/ruolo-scarichi-api";
import type { NoticePlan, ScarichiNotice, ScarichiYear } from "@/types/ruolo-scarichi";
import { CheckBadges } from "./notice-checks";
import { PlanPreview } from "./plan-preview";
import { ReviewedList } from "./reviewed-list";
import { ErrorNote, euro, message, ReasonButton, useCommand, type Access } from "./shared";
import type { Nav } from "./wizard-texts";

const WHY = "Procedura guidata «Prepara gli avvisi»";
type Progress = { label: string; done: number; total: number; errors: string[] };

/** One request per item, so that a single failure does not stop the others. */
async function each<T>(items: T[], label: string, action: (item: T) => Promise<unknown>, name: (item: T) => string, show: (progress: Progress) => void) {
  const progress: Progress = { label, done: 0, total: items.length, errors: [] };
  for (const item of items) {
    try { await action(item); } catch (failure) { progress.errors.push(`${name(item)}: ${message(failure)}`); }
    progress.done += 1;
    show({ ...progress, errors: [...progress.errors] });
  }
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

/** The drafts for the chosen years: GAIA proposes them, the office creates and checks them. */
export function DraftsStep({ access, years, notices, revision, onChange, nav }: { access: Access; years: number[]; notices: ScarichiNotice[]; revision: number; onChange: () => void; nav: Nav }) {
  const [plan, setPlan] = useState<NoticePlan | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    sendScarichi<NoticePlan>(access.token, "POST", "/notices/plan", { years, layout: "cumulative" }).then(
      (data) => active && setPlan(data), (failure: unknown) => active && setError(message(failure)));
    return () => { active = false; };
  }, [access.token, years, revision]);
  const todo = plan?.items.filter((item) => item.state === "new") ?? [];
  const drafts = notices.filter((notice) => notice.status === "draft");

  async function create() {
    setBusy(true);
    await each(todo, "Bozze create", (item) => sendScarichi(access.token, "POST", "/notices", { tax_code: item.tax_code, years: item.years, layout: "cumulative" }), (item) => item.name, setProgress);
    setBusy(false); onChange();
  }

  return <div className="space-y-4">
    <h2 className="text-lg font-semibold">Le bozze degli avvisi</h2>
    <p className="text-sm text-slate-600">Controlla le bozze con «Anteprima». Se il testo non va, torna indietro: quando lo salvi le bozze si aggiornano da sole.</p>
    <ErrorNote error={error} />
    {plan && <PlanPreview plan={plan} ready={drafts.length} busy={busy || !access.canManage} onConfirm={() => void create()} />}
    <ProgressNote progress={progress} />
    {drafts.length > 0 && <NoticeRows access={access} notices={drafts} />}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" onClick={nav.back}>Indietro</button>
      <button type="button" className="btn-primary" disabled={todo.length > 0 || notices.length === 0} onClick={nav.next}>Avanti: la conferma</button>
    </div>
  </div>;
}

/** Final notices get their number; going back means cancelling with a reason and drafting again. */
export function ConfirmStep({ access, years, notices, onChange, nav }: { access: Access; years: ScarichiYear[]; notices: ScarichiNotice[]; onChange: () => void; nav: Nav }) {
  const [allowed, setAllowed] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const command = useCommand(onChange);
  const drafts = notices.filter((notice) => notice.status === "draft");
  const finals = notices.filter((notice) => notice.status === "final");
  const pending = years.filter((year) => !year.notices_cleared).map((year) => year.year);

  const confirm = () => void command.run(async () => {
    for (const year of pending) await sendScarichi(access.token, "PUT", `/years/${year}/clearance`, { cleared: true, note: `Emissione autorizzata: ${WHY}` });
    await each(drafts, "Avvisi confermati", (notice) => sendScarichi(access.token, "POST", `/notices/${notice.id}/finalize`, { reason: WHY }), (notice) => notice.name, setProgress);
  });
  const redo = (notice: ScarichiNotice, reason: string) => void command.run(async () => {
    await sendScarichi(access.token, "POST", `/notices/${notice.id}/cancel`, { reason });
    await sendScarichi(access.token, "POST", "/notices", { tax_code: notice.tax_code, years: notice.positions.map((row) => row.year), layout: "cumulative" });
  });

  return <div className="space-y-4">
    <h2 className="text-lg font-semibold">Conferma degli avvisi</h2>
    <p className="text-sm text-slate-600">Confermando, ogni bozza diventa un avviso definitivo con il suo numero. L&apos;invio è il passaggio successivo.</p>
    {pending.length > 0 && <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={allowed} onChange={(event) => setAllowed(event.target.checked)} />
      <span>L&apos;ufficio autorizza l&apos;emissione degli avvisi per {pending.join(", ")}.</span>
    </label>}
    {!access.canApprove && <p className="text-sm text-amber-800">Per confermare serve il permesso di approvazione sugli scarichi.</p>}
    <ErrorNote error={command.error} />
    <ProgressNote progress={progress} />
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn-secondary" onClick={nav.back}>Indietro</button>
      <button type="button" className="btn-primary" disabled={command.busy || drafts.length === 0 || !access.canApprove || (pending.length > 0 && !allowed)} onClick={confirm}>Conferma {drafts.length} avvisi</button>
      <button type="button" className="btn-primary" disabled={command.busy || finals.length === 0} onClick={nav.next}>Avanti: l&apos;invio</button>
    </div>
    {finals.length > 0 && <>
      <h3 className="font-semibold">Avvisi confermati ({finals.length})</h3>
      <NoticeRows access={access} notices={finals} action={(notice) => access.canApprove && <ReasonButton label="Annulla e rifai la bozza" busy={command.busy} prompt="Perché si annulla" onConfirm={(reason) => redo(notice, reason)} />} />
    </>}
  </div>;
}
