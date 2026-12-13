"use client";

import { useCallback, useReducer, useState, type Dispatch } from "react";

import { ModuleWorkspaceHero, ModuleWorkspaceNoticeCard } from "@/components/layout/module-workspace-hero";
import { DocumentIcon } from "@/components/ui/icons";
import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type { DraftOut } from "@/types/ruolo-crea-avviso";

import { DraftsPanel } from "./drafts-panel";
import { ParcelsStep } from "./parcels-step";
import type { Access } from "./shared";
import { initialState, STEPS, toDraftIn, wizardReducer, type Step, type WizardAction, type WizardState } from "./state";
import { SubjectStep } from "./subject-step";
import { ConfirmedPanel, SummaryStep } from "./summary-step";
import { usePreview, useYearStatus } from "./use-wizard-data";
import { YearStep } from "./year-step";

export function CreaAvvisoAccess() {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) return <p role="status">Verifica accesso...</p>;
  const granted = session.grantedSectionKeys;
  if (!granted.includes("ruolo.tributi.view")) return <p role="alert">Accesso non autorizzato.</p>;
  return <CreaAvvisoWorkspace access={{
    token: session.token,
    canManage: granted.includes("ruolo.tributi.manage_status"),
    canAdmin: granted.includes("ruolo.tributi.admin"),
  }} />;
}

function enabledSteps(state: WizardState, yearReady: boolean, summaryReady: boolean): Record<Step, boolean> {
  const hasSubject = state.subject !== null;
  return { contribuente: true, anno: hasSubject, particelle: hasSubject && yearReady, riepilogo: hasSubject && yearReady && summaryReady };
}

/** The requested step, or the last reachable one before it. */
export function visibleStep(requested: Step, enabled: Record<Step, boolean>): Step {
  const index = STEPS.findIndex(({ key }) => key === requested);
  const reachable = STEPS.slice(0, index + 1).filter(({ key }) => enabled[key]);
  return reachable[reachable.length - 1].key;
}

function Hero({ canManage }: { canManage: boolean }) {
  return <ModuleWorkspaceHero
    compact
    badge={<><DocumentIcon className="h-3.5 w-3.5" />Ruolo consortile</>}
    title="Crea un nuovo avviso."
    description="Contribuente, anno, particelle e calcolo degli importi: la bozza resta fuori dal ruolo fino alla conferma, che numera, stampa e registra l'avviso."
    actions={canManage ? undefined : <ModuleWorkspaceNoticeCard compact tone="warning" title="Sola consultazione" description="Puoi verificare e calcolare, ma non salvare né emettere avvisi." />}
  />;
}

function StepTabs({ current, enabled, onStep }: { current: Step; enabled: Record<Step, boolean>; onStep: (step: Step) => void }) {
  return <div role="tablist" aria-label="Passaggi" className="flex flex-wrap gap-2">
    {STEPS.map(({ key, label }) => <button key={key} type="button" role="tab" aria-selected={current === key} disabled={!enabled[key]}
      className={current === key ? "btn-primary" : "btn-secondary"} onClick={() => onStep(key)}>{label}</button>)}
  </div>;
}

function CreaAvvisoWorkspace({ access }: { access: Access }) {
  const [state, dispatch] = useReducer(wizardReducer, undefined, () => initialState());
  const [ratesRevision, setRatesRevision] = useState(0);
  const [draftsRevision, setDraftsRevision] = useState(0);
  const refreshDrafts = useCallback(() => setDraftsRevision((value) => value + 1), []);
  const year = useYearStatus(access.token, state, ratesRevision);
  const preview = usePreview(access.token, state, year.ready);
  const summaryReady = preview.preview !== null && !preview.pending;
  const enabled = enabledSteps(state, year.ready, summaryReady);
  const step = visibleStep(state.step, enabled);
  const onDraft = (type: "saved" | "confirmed") => (draft: DraftOut) => { dispatch({ type, draft }); refreshDrafts(); };
  return <div className="space-y-6">
    <Hero canManage={access.canManage} />
    <div className="grid gap-6 xl:grid-cols-[1fr,22rem]">
      <div className="min-w-0 space-y-6">
        {state.confirmed
          ? <ConfirmedPanel access={access} draft={state.confirmed} onNew={() => dispatch({ type: "reset" })} />
          : <>
            <StepTabs current={step} enabled={enabled} onStep={(next) => dispatch({ type: "step", step: next })} />
            <StepBody step={step} access={access} state={state} dispatch={dispatch} year={year} preview={preview}
              onRatesSaved={() => setRatesRevision((value) => value + 1)} onSaved={onDraft("saved")} onConfirmed={onDraft("confirmed")} />
          </>}
      </div>
      <DraftsPanel access={access} revision={draftsRevision} currentId={state.draftId}
        onResume={(draft) => dispatch({ type: "restore", draft })}
        onDiscarded={(id) => { dispatch({ type: "discarded", id }); refreshDrafts(); }} />
    </div>
  </div>;
}

type StepBodyProps = {
  step: Step;
  access: Access;
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
  year: ReturnType<typeof useYearStatus>;
  preview: ReturnType<typeof usePreview>;
  onRatesSaved: () => void;
  onSaved: (draft: DraftOut) => void;
  onConfirmed: (draft: DraftOut) => void;
};

function StepBody({ step, access, state, dispatch, year, preview, onRatesSaved, onSaved, onConfirmed }: StepBodyProps) {
  if (step === "contribuente") return <SubjectStep access={access} selected={state.subject} onSelect={(subject) => dispatch({ type: "subject", subject })} />;
  if (step === "anno") {
    return <YearStep access={access} anno={state.anno} draftId={state.draftId} status={year}
      onYear={(anno) => dispatch({ type: "year", anno })} onRatesSaved={onRatesSaved} />;
  }
  if (step === "particelle") {
    return <ParcelsStep access={access} anno={state.anno} lines={state.lines} preview={preview}
      onAdd={(parcel) => dispatch({ type: "add", parcel })} onRemove={(id) => dispatch({ type: "remove", id })}
      onUpdate={(id, patch) => dispatch({ type: "update", id, patch })} />;
  }
  return <SummaryStep access={access} body={toDraftIn(state)!} draftId={state.draftId} preview={preview.preview!}
    onSaved={onSaved} onConfirmed={onConfirmed} />;
}
