"use client";

import { useCallback, useState, type ReactNode } from "react";

import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type { ScarichiYear } from "@/types/ruolo-scarichi";
import { DataManagement } from "./data-management";
import { RipartoDashboard } from "./dashboard";
import { NoticesPanel } from "./notices-panel";
import { ErrorNote, useResource, type Access } from "./shared";
import { NoticeWizard } from "./wizard";

const TABS = { prepara: "Prepara gli avvisi", riparto: "Riparto", avvisi: "Avvisi", dati: "Gestione dati" };
type Tab = keyof typeof TABS;

export function ScarichiAccess() {
  const session = useSessionBootstrap();
  if (session.status !== "ready" || !session.token) return <p role="status">Verifica accesso...</p>;
  const granted = session.grantedSectionKeys;
  if (!granted.includes("ruolo.scarichi.view")) return <p role="alert">Accesso non autorizzato.</p>;
  return <ScarichiWorkspace access={{ token: session.token, canManage: granted.includes("ruolo.scarichi.manage"), canApprove: granted.includes("ruolo.scarichi.approve"), canUseUtenze: usesUtenze(session.currentUser) }} />;
}

/** The holder of a taxpayer's notices is chosen in Utenze. */
function usesUtenze(user: { role: string; enabled_modules: string[] } | null): boolean {
  return user?.role === "super_admin" || Boolean(user?.enabled_modules.includes("utenze"));
}

type ViewProps = { access: Access; years?: ScarichiYear[]; revision: number; onChange: () => void };

/** What each tab shows; the first two need the years already loaded. */
const VIEWS: Record<Tab, (props: ViewProps) => ReactNode> = {
  prepara: ({ years, ...props }) => years && <NoticeWizard years={years} {...props} />,
  riparto: ({ years, ...props }) => years && <RipartoDashboard years={years} {...props} />,
  avvisi: ({ access, revision, onChange }) => <NoticesPanel access={access} revision={revision} onChange={onChange} />,
  dati: (props) => <DataManagement {...props} />,
};

function ScarichiWorkspace({ access }: { access: Access }) {
  const [tab, setTab] = useState<Tab>("prepara");
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const years = useResource<{ items: ScarichiYear[] }>(access.token, "/years", revision);
  const tabs = (Object.keys(TABS) as Tab[]).filter((key) => key !== "dati" || access.canApprove);
  return <div className="space-y-6">
    <div role="tablist" aria-label="Sezioni scarichi" className="flex flex-wrap gap-2">
      {tabs.map((key) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`${tab === key ? "btn-primary" : "btn-secondary"}${key === "dati" ? " sm:ml-auto" : ""}`} onClick={() => setTab(key)}>{TABS[key]}</button>)}
    </div>
    <p className="text-sm text-slate-600">GAIA calcola e prepara i documenti. Protocollo, invio e valutazione delle somme dovute restano agli uffici.</p>
    <ErrorNote error={years.error} />
    {VIEWS[tab]({ access, years: years.data?.items, revision, onChange: refresh })}
  </div>;
}
