"use client";

import { useCallback, useState } from "react";

import { useSessionBootstrap } from "@/lib/use-session-bootstrap";
import type { ScarichiYear } from "@/types/ruolo-scarichi";
import { DataManagement } from "./data-management";
import { Practices, type PracticeNav } from "./practices";
import { ErrorNote, useResource, type Access } from "./shared";
import { NoticeWizard } from "./wizard";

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

type View = { name: "pratiche" } | { name: "prepara"; drafts: boolean } | { name: "dati"; year?: number };
const HOME: View = { name: "pratiche" };

/** It opens on the practices; preparing new notices and the data of the years are pages to come back from. */
function ScarichiWorkspace({ access }: { access: Access }) {
  const [view, setView] = useState<View>(HOME);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const nav: PracticeNav = {
    prepare: () => setView({ name: "prepara", drafts: false }), drafts: () => setView({ name: "prepara", drafts: true }),
    data: () => setView({ name: "dati" }), fix: (year) => setView({ name: "dati", year }),
  };
  return <CurrentView access={access} revision={revision} onChange={refresh} view={view} nav={nav} onDone={() => setView(HOME)} />;
}

type ViewProps = { access: Access; revision: number; onChange: () => void; view: View; onDone: () => void };

function CurrentView({ nav, ...props }: ViewProps & { nav: PracticeNav }) {
  if (props.view.name === "pratiche") return <Practices access={props.access} revision={props.revision} onChange={props.onChange} nav={nav} />;
  return <div className="space-y-4">
    <button type="button" className="btn-secondary" onClick={props.onDone}>← Torna alle pratiche</button>
    <p className="text-sm text-slate-600">GAIA calcola e prepara i documenti. Protocollo, invio e valutazione delle somme dovute restano agli uffici.</p>
    <YearsPage {...props} />
  </div>;
}

/** The two pages that need the years already loaded. */
function YearsPage({ view, onDone, ...props }: ViewProps) {
  const { data, error } = useResource<{ items: ScarichiYear[] }>(props.access.token, "/years", props.revision);
  return <>
    <ErrorNote error={error} />
    {!data && !error && <p role="status" className="text-sm text-slate-600">Carico le annualità…</p>}
    {data && view.name === "prepara" && <NoticeWizard {...props} years={data.items} drafts={view.drafts} onDone={onDone} />}
    {data && view.name === "dati" && <DataManagement {...props} years={data.items} focus={view.year} />}
  </>;
}
