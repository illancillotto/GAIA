"use client";

import { useCallback, useState, type ReactNode } from "react";

import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type { ScarichiYear } from "@/types/ruolo-scarichi";
import { RipartoDashboard } from "./dashboard";
import { NoticesPanel } from "./notices-panel";
import { PositionsPanel } from "./positions-panel";
import { ErrorNote, useResource, type Access } from "./shared";
import { YearDetail } from "./year-detail";
import { NoticeWizard } from "./wizard";
import { YearsPanel } from "./years-panel";

const TABS = { prepara: "Prepara gli avvisi", riparto: "Riparto", annualita: "Annualità", posizioni: "Posizioni pluriennali", avvisi: "Avvisi" };
type Tab = keyof typeof TABS;

export function ScarichiAccess() {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) return <p role="status">Verifica accesso...</p>;
  const granted = session.grantedSectionKeys;
  if (!granted.includes("ruolo.scarichi.view")) return <p role="alert">Accesso non autorizzato.</p>;
  return <ScarichiWorkspace access={{ token: session.token, canManage: granted.includes("ruolo.scarichi.manage"), canApprove: granted.includes("ruolo.scarichi.approve") }} />;
}

type ViewProps = { access: Access; years?: ScarichiYear[]; selected: number | null; onSelect: (year: number) => void; revision: number; onChange: () => void };

/** What each tab shows; the first two need the years already loaded. */
const VIEWS: Record<Tab, (props: ViewProps) => ReactNode> = {
  prepara: ({ access, years, revision, onChange }) => years && <NoticeWizard access={access} years={years} revision={revision} onChange={onChange} />,
  riparto: ({ access, years, revision, onChange }) => years && <RipartoDashboard access={access} years={years} revision={revision} onChange={onChange} />,
  annualita: (props) => <YearsTab {...props} />,
  posizioni: ({ access, revision, onChange }) => <PositionsPanel access={access} revision={revision} onChange={onChange} />,
  avvisi: ({ access, revision, onChange }) => <NoticesPanel access={access} revision={revision} onChange={onChange} />,
};

function ScarichiWorkspace({ access }: { access: Access }) {
  const [tab, setTab] = useState<Tab>("prepara");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const years = useResource<{ items: ScarichiYear[] }>(access.token, "/years", revision);
  return <div className="space-y-6">
    <div role="tablist" aria-label="Sezioni scarichi" className="flex flex-wrap gap-2">
      {(Object.keys(TABS) as Tab[]).map((key) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "btn-primary" : "btn-secondary"} onClick={() => setTab(key)}>{TABS[key]}</button>)}
    </div>
    <p className="text-sm text-slate-600">GAIA calcola e prepara i documenti. Protocollo, invio e valutazione delle somme dovute restano agli uffici.</p>
    <ErrorNote error={years.error} />
    {VIEWS[tab]({ access, years: years.data?.items, selected, onSelect: setSelected, revision, onChange: refresh })}
  </div>;
}

function YearsTab({ access, years, selected, onSelect, revision, onChange }: ViewProps) {
  return <>
    {years && <YearsPanel access={access} years={years} selected={selected} onSelect={onSelect} onChange={onChange} />}
    {selected !== null && <YearDetail key={selected} access={access} year={selected} revision={revision} onChange={onChange} />}
  </>;
}
