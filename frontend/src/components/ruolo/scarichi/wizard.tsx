"use client";

import { useState } from "react";

import type { ScarichiNotice, ScarichiYear } from "@/types/ruolo-scarichi";
import { ErrorNote, useResource, type Access } from "./shared";
import { ConfirmStep, DraftsStep } from "./wizard-notices";
import { SendStep } from "./wizard-send";
import { TextsStep } from "./wizard-texts";

const STEPS = ["Anni", "Testo", "Bozze", "Conferma", "Invio"];

/** Where the work is: drafts to check first, then the sending, else from the beginning. */
function startStep(notices: ScarichiNotice[]): number {
  if (notices.some((notice) => notice.status === "draft")) return STEPS.indexOf("Bozze");
  return notices.some((notice) => notice.status === "final") ? STEPS.indexOf("Invio") : 0;
}

/** The current step: null until the notices have loaded, then the operator decides. */
function useSteps(loaded: boolean, campaign: ScarichiNotice[]) {
  const [step, setStep] = useState<number | null>(null);
  const [reached, setReached] = useState(0);
  const go = (next: number) => { setStep(next); setReached((value) => Math.max(value, next)); };
  if (step === null && loaded) go(startStep(campaign));
  // The sending lasts for days: once there are final notices every step stays open.
  const unlocked = campaign.some((notice) => notice.status === "final") ? STEPS.length - 1 : reached;
  return { step, unlocked, setStep, go, back: () => setStep((value) => Number(value) - 1) };
}

/** «Prepara gli avvisi»: five steps in order, each one open only once the previous is done.
 * It opens on the step where there is work to do, chosen once when the notices have loaded.
 * The amounts come from the approved riparti; only the Comunicazioni texts can change. */
export function NoticeWizard({ access, years, revision, onChange }: { access: Access; years: ScarichiYear[]; revision: number; onChange: () => void }) {
  const usable = years.filter((year) => year.approved_run_id && !year.closed).map((year) => year.year).sort();
  const [chosen, setChosen] = useState<number[]>(usable);
  const notices = useResource<{ items: ScarichiNotice[] }>(access.token, "/notices", revision);
  const campaign = (notices.data?.items ?? []).filter((notice) => notice.status !== "cancelled" && notice.positions.some((row) => chosen.includes(row.year)));
  const latest = years.find((year) => year.year === chosen[chosen.length - 1]);
  const { step, unlocked, setStep, go, back } = useSteps(Boolean(notices.data || notices.error), campaign);
  if (step === null) return <p role="status" className="text-sm text-slate-600">Carico gli avvisi…</p>;

  return <section aria-label="Prepara gli avvisi" className="space-y-5 rounded-[28px] border border-[#d8dfd3] bg-white p-5 shadow-panel">
    <ol aria-label="Passaggi" className="flex flex-wrap gap-2">
      {STEPS.map((label, index) => <li key={label}>
        <button type="button" aria-current={index === step ? "step" : undefined} disabled={index > unlocked} onClick={() => setStep(index)} className={index === step ? "btn-primary" : "btn-secondary"}>
          {index + 1}. {label}
        </button>
      </li>)}
    </ol>
    <ErrorNote error={notices.error} />
    {step === 0 && <YearsStep years={years} chosen={chosen} onChoose={setChosen} onNext={() => go(1)} />}
    {step === 1 && latest && <TextsStep key={chosen.join("-")} access={access} years={chosen} source={latest} onSaved={onChange} nav={{ back, next: () => go(2) }} />}
    {step === 2 && <DraftsStep access={access} years={chosen} notices={campaign} revision={revision} onChange={onChange} nav={{ back, next: () => go(3) }} />}
    {step === 3 && <ConfirmStep access={access} years={years.filter((year) => chosen.includes(year.year))} notices={campaign} onChange={onChange} nav={{ back, next: () => go(4) }} />}
    {step === 4 && <SendStep access={access} notices={campaign} revision={revision} onChange={onChange} back={back} />}
  </section>;
}

function YearsStep({ years, chosen, onChoose, onNext }: { years: ScarichiYear[]; chosen: number[]; onChoose: (years: number[]) => void; onNext: () => void }) {
  const toggle = (year: number) => onChoose(chosen.includes(year) ? chosen.filter((value) => value !== year) : [...chosen, year].sort());
  return <div className="space-y-4">
    <h2 className="text-lg font-semibold">Quali anni chiedere</h2>
    <p className="text-sm text-slate-600">Ogni contribuente riceve un solo avviso con tutti gli anni che deve. Gli importi vengono dal riparto approvato e qui non si cambiano.</p>
    <ul className="grid gap-2 md:grid-cols-3">
      {[...years].sort((a, b) => a.year - b.year).map((year) => {
        const run = year.runs.find((row) => row.id === year.approved_run_id);
        return <li key={year.year}><label className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-sm">
          <input type="checkbox" disabled={!run || year.closed} checked={chosen.includes(year.year)} onChange={() => toggle(year.year)} />
          <span><strong>{year.year}</strong><small className="block">{run ? `Riparto approvato v${run.version} · ${year.payers} contribuenti` : "Riparto non approvato: non si può scegliere"}</small></span>
        </label></li>;
      })}
    </ul>
    <button type="button" className="btn-primary" disabled={chosen.length === 0} onClick={onNext}>Avanti: il testo</button>
  </div>;
}
